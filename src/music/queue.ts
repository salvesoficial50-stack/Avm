/**
 * Seleção da próxima música da fila automática.
 *
 * 1. Identifica a faixa atual.
 * 2. Compara com todas as faixas elegíveis (só curtidas classificadas como música).
 * 3. Calcula a afinidade (affinity.ts — único dono dos pesos).
 * 4. Aplica o histórico recente (recência, diversidade de artista e de álbum).
 * 5. Sorteio ponderado (softmax) — nenhuma faixa elegível tem probabilidade zero.
 */
import { affinity, type AffinityBreakdown } from "./affinity";
import type { Rng } from "./random";
import type { PlayEvent, TrackFeatures } from "./types";

export const QUEUE_TUNING = Object.freeze({
  /** peso da faixa atual vs. média das anteriores (continuidade) */
  currentShare: 0.75,
  previousContext: 2,
  /** recência: multiplicador = 1 - (1 - minRecency) × exp(-minutos / recencyTauMin) */
  recencyTauMin: 240,
  minRecency: 0.05,
  /** diversidade: janela das últimas N reproduções e fator por repetição */
  diversityWindow: 6,
  artistRepeatFactor: 0.55,
  albumRepeatFactor: 0.7,
  /** pequeno bônus para faixas nunca tocadas no AVM */
  explorationBonus: 0.04,
  /** piso para que nenhuma faixa fique com probabilidade zero */
  floor: 0.01,
  temperature: 0.07,
});

export interface Candidate {
  track: TrackFeatures;
  affinity: AffinityBreakdown;
  context: number; // afinidade com o contexto (atual + anteriores)
  recency: number;
  diversity: number;
  exploration: number;
  score: number;
  probability: number;
}

export interface SelectInput {
  current: TrackFeatures | null;
  previous: TrackFeatures[]; // mais recente primeiro, sem a atual
  eligible: TrackFeatures[];
  history: PlayEvent[]; // mais recente primeiro
  now: number;
  rng: Rng;
}

export interface SelectResult {
  chosen: TrackFeatures | null;
  ranking: Candidate[]; // ordenado por probabilidade
}

const primaryArtists = (t: TrackFeatures) =>
  new Set(t.artists.filter((a) => a.value.role === "primary" && a.validation !== "rejected").map((a) => a.value.key));

export function scoreCandidates(input: Omit<SelectInput, "rng">): Candidate[] {
  const T = QUEUE_TUNING;
  const { current, previous, history, now } = input;
  const liked = history.filter((h) => h.fromLikedLibrary);
  const lastPlayed = new Map<string, number>();
  const playCount = new Map<string, number>();
  for (const h of liked) {
    if (!lastPlayed.has(h.trackId)) lastPlayed.set(h.trackId, h.startedAt);
    playCount.set(h.trackId, (playCount.get(h.trackId) ?? 0) + 1);
  }
  const byId = new Map(input.eligible.map((t) => [t.id, t]));
  if (current) byId.set(current.id, current);
  for (const p of previous) byId.set(p.id, p);
  const window = liked.slice(0, T.diversityWindow).map((h) => byId.get(h.trackId)).filter(Boolean) as TrackFeatures[];
  const ctx = previous.slice(0, T.previousContext);

  const out: Candidate[] = [];
  for (const c of input.eligible) {
    if (current && c.id === current.id) continue;
    const aff = current ? affinity(current, c) : { score: 0, raw: 0, coverage: 0, knownWeight: 0, sims: { artist: null, genre: null, album: null, date: null } };
    let context = aff.score;
    if (current && ctx.length) {
      const prevMean = ctx.reduce((s, p) => s + affinity(p, c).score, 0) / ctx.length;
      context = T.currentShare * aff.score + (1 - T.currentShare) * prevMean;
    }
    const lp = lastPlayed.get(c.id);
    const recency = lp === undefined ? 1 : 1 - (1 - T.minRecency) * Math.exp(-Math.max(0, now - lp) / 60000 / T.recencyTauMin);
    const ca = primaryArtists(c);
    let artistRepeats = 0, albumRepeats = 0;
    for (const w of window) {
      if ([...primaryArtists(w)].some((k) => ca.has(k))) artistRepeats++;
      if (c.album && w.album && c.album.value === w.album.value) albumRepeats++;
    }
    const diversity = T.artistRepeatFactor ** artistRepeats * T.albumRepeatFactor ** albumRepeats;
    const exploration = playCount.has(c.id) ? 0 : T.explorationBonus;
    const score = (context + exploration + T.floor) * recency * diversity;
    out.push({ track: c, affinity: aff, context, recency, diversity, exploration, score, probability: 0 });
  }
  // softmax com temperatura
  const max = Math.max(...out.map((c) => c.score), 0);
  let z = 0;
  for (const c of out) { c.probability = Math.exp((c.score - max) / T.temperature); z += c.probability; }
  for (const c of out) c.probability /= z || 1;
  out.sort((a, b) => b.probability - a.probability);
  return out;
}

export function selectNext(input: SelectInput): SelectResult {
  const ranking = scoreCandidates(input);
  if (!ranking.length) return { chosen: null, ranking };
  let r = input.rng();
  for (const c of ranking) {
    r -= c.probability;
    if (r <= 0) return { chosen: c.track, ranking };
  }
  return { chosen: ranking[ranking.length - 1].track, ranking };
}
