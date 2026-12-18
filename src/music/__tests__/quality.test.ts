import { describe, expect, it } from "vitest";
import { libraryQuality, type QualityInput } from "../quality";
import { track } from "./fixtures";

const item = (p: Partial<QualityInput>): QualityInput => ({
  liked: true, available: true, cls: "music_high", userOverride: null, recommendable: true, content: "music", features: track({ id: "x", artist: "a", genres: ["rap"] }), ...p,
});

describe("relatório de qualidade da biblioteca", () => {
  it("conta cobertura de artista e estilo só na base de recomendações", () => {
    const r = libraryQuality([
      item({}),
      item({ features: track({ id: "y", artist: "b", genres: [] }) }),
      item({ cls: "non_music", recommendable: false, content: "interview" }),
      item({ cls: "unknown", recommendable: false }),
    ]);
    expect(r.liked).toBe(4);
    expect(r.library).toBe(2);
    expect(r.withGenre).toBe(1);
    expect(r.withoutGenre).toBe(1);
    expect(r.ambiguous).toBe(1);
    expect(r.byType.interview).toBe(1);
  });
  it("mede a concordância do classificador com as suas revisões", () => {
    const r = libraryQuality([
      item({ userOverride: "music", cls: "music_probable" }), // concorda
      item({ userOverride: "music", cls: "non_music" }), // discorda
      item({ userOverride: "not_music", cls: "non_music", recommendable: false }), // concorda
    ]);
    expect(r.reviewed).toBe(3);
    expect(r.agreement).toMatchObject({ agree: 2, disagree: 1 });
    expect(r.agreement.examples).toEqual([{ auto: "non_music", you: "music" }]);
  });
});
