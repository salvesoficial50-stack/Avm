/**
 * Escolhas Rápidas: seleções montadas a partir do seu uso real no AVM, apenas com músicas curtidas elegíveis.
 * Reproduções de músicas não curtidas (pesquisa) são ignoradas aqui.
 */
import { affinity } from "./affinity";
import { genreLabel } from "./genres";
import type { PlayEvent, TrackFeatures } from "./types";

/** Meia-vida (dias) do peso de uma reprodução: o gosto recente conta mais. */
export const PLAY_HALF_LIFE_DAYS = 30;
/** Uma reprodução só conta se ouviu pelo menos isso (ms) e não foi pulada cedo. */
export const MIN_COUNTED_MS = 30_000;

export interface QuickPick {
  id: string;
  title: string;
  reason: string;
  trackIds: string[];
}

export interface UsageProfile {
  trackScore: Map<string, number>;
  playCount: Map<string, number>;
  artistScore: Map<string, { name: string; score: number }>;
  albumScore: Map<string, number>;
  genreScore: Map<string, number>;
  hourScore: Map<string, number[]>; // trackId -> 24 buckets
  repeatScore: Map<string, number>; // tocadas de novo em dias diferentes
}

export function buildProfile(plays: PlayEvent[], tracks: Map<string, TrackFeatures>, now: number): UsageProfile {
  const p: UsageProfile = { trackScore: new Map(), playCount: new Map(), artistScore: new Map(), albumScore: new Map(), genreScore: new Map(), hourScore: new Map(), repeatScore: new Map() };
  const days = new Map<string, Set<string>>();
  for (const e of plays) {
    if (!e.fromLikedLibrary) continue; // pesquisa não contamina o perfil
    const t = tracks.get(e.trackId);
    if (!t) continue;
    if (e.listenedMs < MIN_COUNTED_MS) continue;
    const w = Math.pow(0.5, (now - e.startedAt) / 86_400_000 / PLAY_HALF_LIFE_DAYS) * (e.skipped ? 0.3 : 1);
    p.trackScore.set(t.id, (p.trackScore.get(t.id) ?? 0) + w);
    p.playCount.set(t.id, (p.playCount.get(t.id) ?? 0) + 1);
    for (const a of t.artists) if (a.value.role === "primary") {
      const cur = p.artistScore.get(a.value.key) ?? { name: a.value.name, score: 0 };
      cur.score += w; p.artistScore.set(a.value.key, cur);
    }
    if (t.album) p.albumScore.set(t.album.value, (p.albumScore.get(t.album.value) ?? 0) + w);
    for (const g of t.genres) p.genreScore.set(g.value, (p.genreScore.get(g.value) ?? 0) + w * g.confidence);
    const hrs = p.hourScore.get(t.id) ?? new Array(24).fill(0);
    hrs[new Date(e.startedAt).getHours()] += w; p.hourScore.set(t.id, hrs);
    const day = new Date(e.startedAt).toDateString();
    if (!days.has(t.id)) days.set(t.id, new Set());
    days.get(t.id)!.add(day);
  }
  for (const [id, d] of days) if (d.size >= 2) p.repeatScore.set(id, d.size * (p.trackScore.get(id) ?? 0));
  return p;
}

const top = <K>(m: Map<K, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

export function buildQuickPicks(eligible: TrackFeatures[], plays: PlayEvent[], now: number, size = 25): QuickPick[] {
  const tracks = new Map(eligible.map((t) => [t.id, t]));
  const p = buildProfile(plays, tracks, now);
  const picks: QuickPick[] = [];
  if (!p.trackScore.size) return picks; // sem uso ainda: nada de listas genéricas

  const most = top(p.trackScore, size).map(([id]) => id);
  picks.push({ id: "most-played", title: "Mais ouvidas", reason: "As faixas que você mais tocou no AVM (o recente pesa mais).", trackIds: most });

  const repeat = top(p.repeatScore, size).map(([id]) => id);
  if (repeat.length >= 3) picks.push({ id: "on-repeat", title: "De volta ao repeat", reason: "Músicas que você volta a ouvir em dias diferentes.", trackIds: repeat });

  const hour = new Date(now).getHours();
  const hourly = [...p.hourScore.entries()]
    .map(([id, h]) => [id, h[hour] + 0.5 * (h[(hour + 23) % 24] + h[(hour + 1) % 24])] as [string, number])
    .filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, size).map(([id]) => id);
  if (hourly.length >= 3) picks.push({ id: "this-hour", title: "Para este horário", reason: `O que você costuma ouvir por volta das ${hour}h.`, trackIds: hourly });

  for (const [key, { name }] of [...p.artistScore.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 3)) {
    const ids = eligible.filter((t) => t.artists.some((a) => a.value.key === key)).sort((a, b) => (p.trackScore.get(b.id) ?? 0) - (p.trackScore.get(a.id) ?? 0)).slice(0, size).map((t) => t.id);
    picks.push({ id: `artist:${key}`, title: name, reason: "Um dos artistas que você mais ouve.", trackIds: ids });
  }

  for (const [g] of top(p.genreScore, 2)) {
    const ids = eligible.filter((t) => t.genres.some((x) => x.value === g && x.confidence >= 0.5))
      .sort((a, b) => (p.trackScore.get(b.id) ?? 0) - (p.trackScore.get(a.id) ?? 0)).slice(0, size).map((t) => t.id);
    if (ids.length >= 3) picks.push({ id: `genre:${g}`, title: genreLabel(g), reason: "Um dos estilos que você mais ouve.", trackIds: ids });
  }

  const seeds = most.slice(0, 10).map((id) => tracks.get(id)!).filter(Boolean);
  const seen = new Set(most.slice(0, 10));
  const similar = eligible.filter((t) => !seen.has(t.id))
    .map((t) => [t.id, seeds.reduce((m, s) => Math.max(m, affinity(s, t).score), 0)] as [string, number])
    .filter(([, s]) => s > 0.3).sort((a, b) => b[1] - a[1]).slice(0, size).map(([id]) => id);
  if (similar.length >= 3) picks.push({ id: "similar-favorites", title: "Parecidas com suas favoritas", reason: "Curtidas com alta afinidade com o que você mais ouve.", trackIds: similar });

  return picks;
}
