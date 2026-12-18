/**
 * Comparação v1 (classificador congelado da versão anterior) × v2 (atual) sobre o conjunto de exemplo.
 * Com AVM_EVAL_REPORT=caminho.json grava os números para o relatório.
 */
import { describe, expect, it } from "vitest";
import { EVAL_SET } from "./dataset";
import { evaluate, type Classifier } from "./evaluate";
import * as v1c from "./baseline/classify";
import * as v1i from "./baseline/identify";
import { classify } from "../classify";
import { toFeatures, youtubeAttributes } from "../identify";

const v1: Classifier = (meta) => {
  const c = v1c.classify(meta);
  const f = v1i.toFeatures({ ...meta, liked: true, available: true, embeddable: true, attributes: v1i.youtubeAttributes(meta) });
  return { cls: c.cls, contentType: null, artist: f.artists.find((a) => a.value.role === "primary")?.value.name ?? null, genres: f.genres.map((g) => g.value) };
};
const v2: Classifier = (meta) => {
  const c = classify(meta);
  const f = toFeatures({ ...meta, liked: true, available: true, embeddable: true, attributes: youtubeAttributes(meta) });
  return { cls: c.cls, contentType: c.contentType, artist: f.artists.find((a) => a.value.role === "primary")?.value.name ?? null, genres: f.genres.map((g) => g.value) };
};

describe("avaliação comparativa (dados de exemplo, só metadados do YouTube, sem MusicBrainz)", () => {
  const a = evaluate(EVAL_SET, v1);
  const b = evaluate(EVAL_SET, v2);
  // relatório opcional (Node): AVM_EVAL_REPORT=/caminho.json npx vitest run src/music/eval
  const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
  if (env.AVM_EVAL_REPORT) void import(/* @vite-ignore */ String("node:fs")).then((fs: { writeFileSync: (p: string, d: string) => void }) => fs.writeFileSync(env.AVM_EVAL_REPORT!, JSON.stringify({ v1: a, v2: b }, null, 2)));

  it("v2 nunca aceita automaticamente algo que não é faixa", () => {
    expect(b.falseAuto).toEqual([]);
  });
  it("v2 não rejeita nenhuma faixa como não musical", () => {
    expect(b.tracksRejected).toEqual([]);
  });
  it("v2 é melhor ou igual à v1 em todas as métricas principais", () => {
    expect(b.autoPrecision).toBeGreaterThanOrEqual(a.autoPrecision);
    expect(b.trackRecall).toBeGreaterThanOrEqual(a.trackRecall);
    expect(b.videoRecall).toBeGreaterThanOrEqual(a.videoRecall);
    expect(b.artistAccuracy).toBeGreaterThan(a.artistAccuracy);
    expect(b.genreCoverage).toBeGreaterThan(a.genreCoverage);
    expect(b.genreHit).toBeGreaterThan(a.genreHit);
    expect(b.genreWrong.length).toBeLessThanOrEqual(a.genreWrong.length);
  });
});
