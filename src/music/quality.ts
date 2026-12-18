/**
 * Relatório de qualidade da identificação sobre a biblioteca REAL do usuário.
 * Não precisa de rótulos externos: mede cobertura (artista, estilo, confirmação no MusicBrainz),
 * ambiguidade e, onde você já revisou manualmente, a concordância do classificador com você.
 */
import type { ContentType } from "./classify";
import type { MusicClass, TrackFeatures } from "./types";

export interface QualityInput {
  liked: boolean;
  available: boolean;
  cls: MusicClass;
  userOverride: "music" | "not_music" | null;
  recommendable: boolean;
  content: ContentType;
  features: TrackFeatures;
}

export interface QualityReport {
  liked: number;
  byClass: Record<MusicClass, number>;
  byType: Partial<Record<ContentType, number>>;
  /** base de recomendações (curtidas elegíveis) */
  library: number;
  withArtist: number;
  artistConfirmed: number; // artista vindo do MusicBrainz, faixa oficial ou você
  withGenre: number;
  genreConfirmed: number; // estilo com confiança ≥ 0,6
  multiGenre: number;
  genreSources: Record<string, number>; // origem do estilo mais confiável de cada faixa
  withoutGenre: number;
  ambiguous: number; // curtidas prováveis/não identificadas esperando revisão
  reviewed: number;
  /** revisões manuais em que a classificação automática concordava com você */
  agreement: { agree: number; disagree: number; examples: { auto: MusicClass; you: "music" | "not_music" }[] };
}

const STRONG_ARTIST = new Set(["musicbrainz", "youtube_autogen", "user"]);

export function libraryQuality(items: QualityInput[]): QualityReport {
  const liked = items.filter((i) => i.liked && i.available);
  const lib = liked.filter((i) => i.recommendable);
  const byClass: Record<MusicClass, number> = { music_high: 0, music_probable: 0, non_music: 0, unknown: 0 };
  const byType: Partial<Record<ContentType, number>> = {};
  for (const i of liked) { byClass[i.cls]++; byType[i.content] = (byType[i.content] ?? 0) + 1; }
  const genreSources: Record<string, number> = {};
  for (const i of lib) {
    const top = [...i.features.genres].sort((a, b) => b.confidence - a.confidence)[0];
    if (top) genreSources[top.source] = (genreSources[top.source] ?? 0) + 1;
  }
  const reviewed = liked.filter((i) => i.userOverride);
  const agrees = (i: QualityInput) => (i.userOverride === "music" ? i.cls === "music_high" || i.cls === "music_probable" : i.cls === "non_music");
  const disagree = reviewed.filter((i) => !agrees(i));
  return {
    liked: liked.length,
    byClass, byType,
    library: lib.length,
    withArtist: lib.filter((i) => i.features.artists.length).length,
    artistConfirmed: lib.filter((i) => i.features.artists.some((a) => STRONG_ARTIST.has(a.source))).length,
    withGenre: lib.filter((i) => i.features.genres.length).length,
    genreConfirmed: lib.filter((i) => i.features.genres.some((g) => g.confidence >= 0.6)).length,
    multiGenre: lib.filter((i) => i.features.genres.length >= 2).length,
    genreSources,
    withoutGenre: lib.filter((i) => !i.features.genres.length).length,
    ambiguous: liked.filter((i) => !i.userOverride && (i.cls === "music_probable" || i.cls === "unknown")).length,
    reviewed: reviewed.length,
    agreement: { agree: reviewed.length - disagree.length, disagree: disagree.length, examples: disagree.slice(0, 20).map((i) => ({ auto: i.cls, you: i.userOverride! })) },
  };
}
