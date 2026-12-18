/**
 * Afinidade musical entre duas faixas curtidas.
 *
 * afinidade = cobertura × Σ(peso_d × sim_d) / Σ(peso_d das dimensões conhecidas)
 *
 * - Uma dimensão é "conhecida" apenas quando AMBAS as faixas têm o dado. Dimensões desconhecidas
 *   saem do numerador e do denominador: ausência não vira divergência.
 * - cobertura = COVERAGE_FLOOR + (1 - COVERAGE_FLOOR) × pesoConhecido / TOTAL_WEIGHT, para que poucos
 *   dados não inflem a afinidade (uma faixa só com artista igual não empata com uma que coincide em tudo).
 * - Sem nenhuma dimensão conhecida, a afinidade é 0 (sem evidência, sem afinidade).
 */
import { AFFINITY_WEIGHTS, COVERAGE_FLOOR, DATE_DECAY_YEARS, DIMENSIONS, TOTAL_WEIGHT, type Dimension } from "./weights";
import { genreSimilarity } from "./genres";
import type { Attribute, TrackFeatures } from "./types";

export interface AffinityBreakdown {
  score: number; // 0..1
  raw: number; // antes da cobertura
  coverage: number;
  knownWeight: number;
  /** similaridade por dimensão; null = desconhecida */
  sims: Record<Dimension, number | null>;
}

const usable = <T>(a: Attribute<T>) => a.validation !== "rejected" && a.confidence > 0;

export function artistSimilarity(a: TrackFeatures, b: TrackFeatures): number | null {
  const A = a.artists.filter(usable);
  const B = b.artists.filter(usable);
  if (!A.length || !B.length) return null;
  let best = 0;
  for (const x of A) for (const y of B) {
    if (x.value.key !== y.value.key) continue;
    const s = x.value.role === "primary" && y.value.role === "primary" ? 1 : 0.5;
    best = Math.max(best, s * Math.min(1, Math.max(x.confidence, y.confidence)));
  }
  return best;
}

/**
 * Similaridade entre conjuntos de estilos: para cada estilo de A, o melhor par em B (via taxonomia),
 * média ponderada pela confiança; simetrizada pela média das duas direções.
 */
export function genreSetSimilarity(a: TrackFeatures, b: TrackFeatures): number | null {
  const A = a.genres.filter(usable);
  const B = b.genres.filter(usable);
  if (!A.length || !B.length) return null;
  const dir = (X: typeof A, Y: typeof B) => {
    let num = 0, den = 0;
    for (const x of X) {
      let best = 0;
      for (const y of Y) best = Math.max(best, genreSimilarity(x.value, y.value) * y.confidence);
      num += x.confidence * best;
      den += x.confidence;
    }
    return den ? num / den : 0;
  };
  return (dir(A, B) + dir(B, A)) / 2;
}

export function albumSimilarity(a: TrackFeatures, b: TrackFeatures): number | null {
  if (!a.album || !b.album || !usable(a.album) || !usable(b.album)) return null;
  return a.album.value === b.album.value ? 1 : 0;
}

export function dateSimilarity(a: TrackFeatures, b: TrackFeatures): number | null {
  if (!a.year || !b.year || !usable(a.year) || !usable(b.year)) return null;
  return Math.exp(-Math.abs(a.year.value - b.year.value) / DATE_DECAY_YEARS);
}

const SIM: Record<Dimension, (a: TrackFeatures, b: TrackFeatures) => number | null> = {
  artist: artistSimilarity,
  genre: genreSetSimilarity,
  album: albumSimilarity,
  date: dateSimilarity,
};

export function affinity(a: TrackFeatures, b: TrackFeatures): AffinityBreakdown {
  const sims = {} as Record<Dimension, number | null>;
  let num = 0, known = 0;
  for (const d of DIMENSIONS) {
    const s = SIM[d](a, b);
    sims[d] = s;
    if (s === null) continue;
    num += AFFINITY_WEIGHTS[d] * s;
    known += AFFINITY_WEIGHTS[d];
  }
  const raw = known ? num / known : 0;
  const coverage = known ? COVERAGE_FLOOR + (1 - COVERAGE_FLOOR) * (known / TOTAL_WEIGHT) : 0;
  return { score: raw * coverage, raw, coverage, knownWeight: known, sims };
}
