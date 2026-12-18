/**
 * Avaliação comparativa de classificadores sobre um conjunto rotulado.
 * Métricas pensadas para o que importa no AVM: nada que não seja uma faixa musical pode entrar
 * automaticamente nas recomendações; músicas devem ser reconhecidas com artista e estilo corretos.
 */
import type { YouTubeVideoMeta } from "../classify";
import { genreSimilarity, resolveGenre } from "../genres";
import { normalizeKey } from "../normalize";
import type { EvalCase } from "./dataset";

export interface Prediction {
  cls: "music_high" | "music_probable" | "non_music" | "unknown";
  contentType: string | null; // null = o classificador não informa
  artist: string | null;
  genres: string[];
}

export type Classifier = (meta: YouTubeVideoMeta) => Prediction;

export interface Metrics {
  cases: number;
  /** faixas corretamente aceitas automaticamente (music_high) / total de faixas */
  trackRecall: number;
  /** das aceitas automaticamente, quantas eram de fato faixas */
  autoPrecision: number;
  /** itens que NÃO são faixas e entraram automaticamente (o erro mais grave) */
  falseAuto: string[];
  /** vídeos comuns marcados como "não musical" / total de vídeos comuns */
  videoRecall: number;
  /** faixas deixadas para revisão (provável/não identificado) */
  ambiguous: number;
  /** faixas classificadas como não musicais (erro) */
  tracksRejected: string[];
  typeAccuracy: number | null;
  artistAccuracy: number;
  artistErrors: string[];
  /** faixas com pelo menos um estilo */
  genreCoverage: number;
  /** faixas em que algum estilo previsto é o verdadeiro ou pai/filho dele */
  genreHit: number;
  /** faixas com estilo previsto sem relação nenhuma com o verdadeiro */
  genreWrong: string[];
  /** faixas sem nenhum estilo identificado */
  genreMissing: number;
}

const label = (c: EvalCase) => `${c.meta.title} [${c.meta.channelTitle}]`;
const pct = (a: number, b: number) => (b ? a / b : 0);

export function evaluate(set: EvalCase[], f: Classifier): Metrics {
  const preds = set.map((c) => ({ c, p: f(c.meta) }));
  const tracks = preds.filter((x) => x.c.track);
  const videos = preds.filter((x) => !x.c.track && !x.c.notATrack && x.c.type !== "unknown");
  const auto = preds.filter((x) => x.p.cls === "music_high");
  const typed = preds.filter((x) => x.p.contentType !== null);
  const withArtist = tracks.filter((x) => x.c.artist);
  const artistOk = withArtist.filter((x) => x.p.artist && normalizeKey(x.p.artist) === normalizeKey(x.c.artist!));
  const withGenres = tracks.filter((x) => x.c.genres?.length);
  const ids = (gs: string[]) => gs.map((g) => resolveGenre(g) ?? g);
  const sim = (p: string[], truth: string[]) => Math.max(0, ...ids(p).flatMap((a) => truth.map((b) => genreSimilarity(a, b))));
  return {
    cases: set.length,
    trackRecall: pct(tracks.filter((x) => x.p.cls === "music_high").length, tracks.length),
    autoPrecision: pct(auto.filter((x) => x.c.track).length, auto.length),
    falseAuto: auto.filter((x) => !x.c.track).map((x) => label(x.c)),
    videoRecall: pct(videos.filter((x) => x.p.cls === "non_music").length, videos.length),
    ambiguous: tracks.filter((x) => x.p.cls === "music_probable" || x.p.cls === "unknown").length,
    tracksRejected: tracks.filter((x) => x.p.cls === "non_music").map((x) => label(x.c)),
    typeAccuracy: typed.length ? pct(typed.filter((x) => typeMatches(x.p.contentType!, x.c)).length, set.length) : null,
    artistAccuracy: pct(artistOk.length, withArtist.length),
    artistErrors: withArtist.filter((x) => !artistOk.includes(x)).map((x) => `${label(x.c)} → ${x.p.artist ?? "—"} (esperado ${x.c.artist})`),
    genreCoverage: pct(withGenres.filter((x) => x.p.genres.length).length, withGenres.length),
    genreHit: pct(withGenres.filter((x) => sim(x.p.genres, x.c.genres!) >= 0.6).length, withGenres.length),
    genreWrong: withGenres.filter((x) => x.p.genres.length && sim(x.p.genres, x.c.genres!) === 0).map((x) => `${label(x.c)} → ${x.p.genres.join(", ")}`),
    genreMissing: withGenres.filter((x) => !x.p.genres.length).length,
  };
}

/** Tipos equivalentes: "music" genérico aceita qualquer tipo musical específico correto; "unknown" aceita "video" para lixo sem sinais. */
function typeMatches(pred: string, c: EvalCase): boolean {
  if (pred === c.type) return true;
  if (c.type === "music" && ["music_video", "official_audio", "lyric_video", "album_track"].includes(pred)) return true;
  if (c.type === "unknown" && pred === "video") return true;
  return false;
}
