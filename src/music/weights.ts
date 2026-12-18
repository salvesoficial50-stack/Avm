/**
 * Pesos de afinidade do AVM — ÚNICO lugar onde eles existem.
 *
 * Hierarquia fixa: artista > estilo > álbum > data de lançamento.
 * Qualquer outra parte do app deve importar daqui; nunca repetir números.
 */
export const AFFINITY_WEIGHTS = Object.freeze({
  artist: 4,
  genre: 3,
  album: 2,
  date: 1,
});

export type Dimension = keyof typeof AFFINITY_WEIGHTS;

export const DIMENSIONS: readonly Dimension[] = Object.freeze(["artist", "genre", "album", "date"] as Dimension[]);

export const TOTAL_WEIGHT = DIMENSIONS.reduce((s, d) => s + AFFINITY_WEIGHTS[d], 0);

/** Participação percentual de cada dimensão (artista 40%, estilo 30%, álbum 20%, data 10%). */
export function weightShare(d: Dimension): number {
  return AFFINITY_WEIGHTS[d] / TOTAL_WEIGHT;
}

/** Escala de tempo (anos) da proximidade de lançamento: sim = exp(-|Δanos| / DATE_DECAY_YEARS). */
export const DATE_DECAY_YEARS = 5;

/**
 * Fator de cobertura para dados incompletos: afinidade final = bruta × (COVERAGE_FLOOR + (1 - COVERAGE_FLOOR) × pesoConhecido / TOTAL).
 * Impede que uma faixa com uma única dimensão conhecida empate com outra que coincide em todas.
 */
export const COVERAGE_FLOOR = 0.5;
