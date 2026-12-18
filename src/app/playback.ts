/**
 * Controle da reprodução: faixa atual, fila manual, próxima automática (via motor de afinidade),
 * histórico e registro das reproduções. Liga o player do YouTube ao motor musical, sem lógica visual.
 */
import { useSyncExternalStore } from "react";
import { backend, type PlayRow } from "../platform/backend";
import { player } from "../player/youtube";
import { library } from "./library";
import { selectNext, scoreCandidates, type Candidate } from "../music/queue";
import type { PlayEvent, TrackFeatures } from "../music/types";

export type Origin = PlayRow["origin"];

export interface QueueItem {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl: string | null;
  origin: Origin;
}

interface PlaybackState {
  current: QueueItem | null;
  /** a faixa atual é uma curtida elegível (alimenta perfil e fila) */
  currentIsLibrary: boolean;
  manual: QueueItem[];
  upNext: QueueItem | null;
  upNextWhy: Candidate | null;
  back: QueueItem[];
  notice: string | null;
  history: PlayEvent[];
}

let state: PlaybackState = { current: null, currentIsLibrary: false, manual: [], upNext: null, upNextWhy: null, back: [], notice: null, history: [] };
const subs = new Set<() => void>();
const set = (p: Partial<PlaybackState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

/** Contexto de continuidade: últimas faixas curtidas tocadas (mais recente primeiro). */
let likedContext: string[] = [];
let playId: number | null = null;
let listenedMs = 0;
let lastTick = 0;
let rng: () => number = Math.random;

function itemFromLibrary(videoId: string, origin: Origin): QueueItem | null {
  const it = library.get().byId.get(videoId);
  if (!it) return null;
  return { videoId, title: it.display.title, artist: it.display.artist, thumbnailUrl: it.row.thumbnailUrl, origin };
}

function featuresOf(id: string): TrackFeatures | null {
  const it = library.get().byId.get(id);
  return it && it.recommendable ? it.features : null;
}

/** Decide a próxima faixa automática: SEMPRE entre curtidas elegíveis, avaliando afinidade com o contexto. */
function computeUpNext() {
  if (state.manual.length) return set({ upNext: state.manual[0], upNextWhy: null });
  const lib = library.get();
  if (!lib.eligible.length) return set({ upNext: null, upNextWhy: null });
  const ctxIds = likedContext.filter((id) => featuresOf(id));
  const current = ctxIds.length ? featuresOf(ctxIds[0]) : null;
  const previous = ctxIds.slice(1, 3).map(featuresOf).filter(Boolean) as TrackFeatures[];
  const input = { current, previous, eligible: lib.eligible, history: state.history, now: Date.now() };
  const { chosen } = selectNext({ ...input, rng });
  if (!chosen) return set({ upNext: null, upNextWhy: null });
  const why = scoreCandidates(input).find((c) => c.track.id === chosen.id) ?? null;
  set({ upNext: itemFromLibrary(chosen.id, "auto_queue"), upNextWhy: why });
}

async function finishCurrent(skipped: boolean) {
  if (playId === null || !state.current) return;
  const id = playId;
  playId = null;
  const ms = Math.round(listenedMs);
  const ev = state.history[0];
  if (ev) { ev.listenedMs = ms; ev.skipped = skipped; }
  try { await backend.playFinish(id, ms, skipped); } catch { /* sem bloquear a reprodução */ }
}

async function start(item: QueueItem) {
  const fromLiked = !!featuresOf(item.videoId) && !!library.get().byId.get(item.videoId)?.row.liked;
  if (state.current) set({ back: [state.current, ...state.back].slice(0, 50) });
  listenedMs = 0;
  lastTick = performance.now();
  set({ current: item, currentIsLibrary: fromLiked, notice: null });
  if (fromLiked) likedContext = [item.videoId, ...likedContext.filter((x) => x !== item.videoId)].slice(0, 10);
  player.load(item.videoId);
  const startedAt = Date.now();
  // O backend decide se a reprodução conta como biblioteca (só curtidas): pesquisa nunca contamina o perfil.
  try {
    playId = await backend.playStart({ videoId: item.videoId, title: item.title, channelTitle: item.artist, startedAt, listenedMs: 0, skipped: false, fromLiked, origin: item.origin });
  } catch { playId = null; }
  set({ history: [{ trackId: item.videoId, startedAt, listenedMs: 0, skipped: false, fromLikedLibrary: fromLiked, origin: item.origin }, ...state.history].slice(0, 1000) });
  computeUpNext();
  persist();
}

function persist() {
  backend.queueSave({ current: state.current, manual: state.manual, likedContext, volume: player.get().volume }).catch(() => {});
}

export const playback = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },

  async init() {
    const rows = await backend.playsRecent(1000);
    const history: PlayEvent[] = rows.map((r) => ({ trackId: r.videoId, startedAt: r.startedAt, listenedMs: r.listenedMs, skipped: r.skipped, fromLikedLibrary: r.fromLiked, origin: r.origin }));
    const saved = await backend.queueLoad<{ current: QueueItem | null; manual: QueueItem[]; likedContext: string[] }>();
    likedContext = saved?.likedContext ?? history.filter((h) => h.fromLikedLibrary).slice(0, 10).map((h) => h.trackId);
    set({ history, manual: saved?.manual ?? [], current: null });
    computeUpNext();
    player.on({
      onEnded: () => { void playback.next(false); },
      onError: (msg) => {
        set({ notice: `${msg} Pulando…` });
        setTimeout(() => { if (player.get().phase === "error") void playback.next(true); }, 2500);
      },
    });
    setInterval(() => {
      const now = performance.now();
      if (player.get().phase === "playing") listenedMs += now - lastTick;
      lastTick = now;
    }, 1000);
    return saved?.current ?? null;
  },

  /** Recalcula a próxima quando a biblioteca muda (nova sincronização, revisão). */
  refresh() { computeUpNext(); },
  setRng(r: () => number) { rng = r; },

  async playVideo(videoId: string, origin: Origin, fallback?: Omit<QueueItem, "videoId" | "origin">) {
    await finishCurrent(true);
    const item = itemFromLibrary(videoId, origin) ?? { videoId, origin, title: fallback?.title ?? videoId, artist: fallback?.artist ?? "", thumbnailUrl: fallback?.thumbnailUrl ?? null };
    await start(item);
  },

  async next(skipped = true) {
    const dur = player.get().duration;
    const reallySkipped = skipped && !(dur > 0 && player.get().currentTime > dur * 0.9);
    await finishCurrent(reallySkipped);
    if (!state.upNext) computeUpNext();
    const n = state.manual.length ? state.manual[0] : state.upNext;
    if (!n) { set({ notice: "Nenhuma música curtida elegível ainda. Sincronize sua conta." }); return; }
    if (state.manual.length) set({ manual: state.manual.slice(1) });
    await start(n);
  },

  async prev() {
    if (player.get().currentTime > 5 || !state.back.length) { player.seek(0); return; }
    const [p, ...rest] = state.back;
    await finishCurrent(true);
    set({ back: rest });
    const cur = state.current;
    await start({ ...p, origin: p.origin });
    if (cur) set({ back: rest });
  },

  enqueue(item: QueueItem) { set({ manual: [...state.manual, item] }); computeUpNext(); persist(); },
  removeFromQueue(i: number) { set({ manual: state.manual.filter((_, k) => k !== i) }); computeUpNext(); persist(); },
  reroll() { computeUpNext(); },
};

export function usePlayback(): PlaybackState {
  return useSyncExternalStore(playback.subscribe, playback.get);
}
