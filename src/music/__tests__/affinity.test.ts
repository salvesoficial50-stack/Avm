import { describe, expect, it } from "vitest";
import { affinity } from "../affinity";
import { track } from "./fixtures";

// Faixa de referência com as quatro dimensões conhecidas.
const A = track({ id: "a", artist: "linkin-park", genres: ["nu-metal"], album: "lp::hybrid-theory", year: 2000 });
// Candidatas que coincidem em EXATAMENTE uma dimensão e divergem totalmente nas outras (todas conhecidas).
const onlyArtist = track({ id: "oa", artist: "linkin-park", genres: ["jazz"], album: "x::1", year: 1960 });
const onlyGenre = track({ id: "og", artist: "korn", genres: ["nu-metal"], album: "x::2", year: 1960 });
const onlyAlbum = track({ id: "ob", artist: "korn", genres: ["jazz"], album: "lp::hybrid-theory", year: 1960 });
const onlyDate = track({ id: "od", artist: "korn", genres: ["jazz"], album: "x::3", year: 2000 });
const nothing = track({ id: "on", artist: "korn", genres: ["jazz"], album: "x::4", year: 1960 });

describe("hierarquia dos pesos (comportamento, não configuração)", () => {
  const s = (t: ReturnType<typeof track>) => affinity(A, t).score;

  it("artista pesa mais que estilo, que pesa mais que álbum, que pesa mais que data", () => {
    expect(s(onlyArtist)).toBeGreaterThan(s(onlyGenre));
    expect(s(onlyGenre)).toBeGreaterThan(s(onlyAlbum));
    expect(s(onlyAlbum)).toBeGreaterThan(s(onlyDate));
    expect(s(onlyDate)).toBeGreaterThan(s(nothing));
  });

  it("as contribuições isoladas seguem a proporção 4:3:2:1", () => {
    const base = s(nothing); // data a 40 anos ainda contribui um resíduo mínimo
    const art = s(onlyArtist) - base, gen = s(onlyGenre) - base, alb = s(onlyAlbum) - base, dat = s(onlyDate) - base;
    expect(art / dat).toBeCloseTo(4, 1);
    expect(gen / dat).toBeCloseTo(3, 1);
    expect(alb / dat).toBeCloseTo(2, 1);
  });

  it("perder o artista custa mais que perder o estilo, que custa mais que perder o álbum, que custa mais que perder a data", () => {
    const allBut = (dim: "artist" | "genre" | "album" | "date") =>
      s(track({
        id: dim,
        artist: dim === "artist" ? "korn" : "linkin-park",
        genres: [dim === "genre" ? "jazz" : "nu-metal"],
        album: dim === "album" ? "x::9" : "lp::hybrid-theory",
        year: dim === "date" ? 1960 : 2000,
      }));
    expect(allBut("artist")).toBeLessThan(allBut("genre"));
    expect(allBut("genre")).toBeLessThan(allBut("album"));
    expect(allBut("album")).toBeLessThan(allBut("date"));
    expect(allBut("date")).toBeLessThan(s(track({ id: "same", artist: "linkin-park", genres: ["nu-metal"], album: "lp::hybrid-theory", year: 2000 })));
  });

  it("afinidade é simétrica e fica entre 0 e 1", () => {
    for (const t of [onlyArtist, onlyGenre, onlyAlbum, onlyDate, nothing]) {
      const ab = affinity(A, t).score, ba = affinity(t, A).score;
      expect(ab).toBeCloseTo(ba, 10);
      expect(ab).toBeGreaterThanOrEqual(0);
      expect(ab).toBeLessThanOrEqual(1);
    }
    expect(affinity(A, A).score).toBeCloseTo(1, 10);
  });
});

describe("múltiplos estilos por faixa", () => {
  const base = { artist: "x", album: null, year: null } as const;
  const sim = (g1: string[], g2: string[]) => affinity(track({ id: "1", ...base, artist: "p", genres: g1 }), track({ id: "2", ...base, artist: "q", genres: g2 })).sims.genre!;

  it("conjuntos iguais = 1, independentemente da ordem", () => {
    expect(sim(["rap", "alternative-rock"], ["alternative-rock", "rap"])).toBeCloseTo(1);
  });
  it("sobreposição parcial fica entre 0 e 1", () => {
    const v = sim(["rap", "alternative-rock"], ["alternative-rock"]);
    expect(v).toBeGreaterThan(0.4);
    expect(v).toBeLessThan(1);
  });
  it("estilo extra irrelevante reduz, mas não zera a coincidência", () => {
    expect(sim(["trap", "jazz"], ["trap"])).toBeLessThan(sim(["trap"], ["trap"]));
    expect(sim(["trap", "jazz"], ["trap"])).toBeGreaterThan(0);
  });
  it("estilos próximos têm afinidade parcial; famílias diferentes não", () => {
    const rapGeekRap = sim(["nerdcore"], ["rap"]);
    const trapRap = sim(["trap"], ["rap"]);
    const nuAltRock = sim(["nu-metal"], ["alternative-rock"]);
    expect(rapGeekRap).toBeGreaterThan(trapRap); // pai/filho > irmãos
    expect(trapRap).toBeGreaterThan(0);
    expect(nuAltRock).toBeGreaterThan(0);
    expect(sim(["trap"], ["jazz"])).toBe(0);
    expect(sim(["j-rock"], ["trap"])).toBe(0);
  });
});

describe("dados ausentes", () => {
  it("ausência não é tratada como divergência", () => {
    const ref = track({ id: "r", artist: "a1", genres: ["rap"], album: "a1::x", year: 2015 });
    const missingGenre = track({ id: "m", artist: "a1", genres: null, album: "a1::x", year: 2015 });
    const wrongGenre = track({ id: "w", artist: "a1", genres: ["jazz"], album: "a1::x", year: 2015 });
    expect(affinity(ref, missingGenre).sims.genre).toBeNull();
    expect(affinity(ref, missingGenre).score).toBeGreaterThan(affinity(ref, wrongGenre).score);
  });

  it("poucos dados não inflam a afinidade além de uma coincidência completa", () => {
    const ref = track({ id: "r", artist: "a1", genres: ["rap"], album: "a1::x", year: 2015 });
    const full = track({ id: "f", artist: "a1", genres: ["rap"], album: "a1::x", year: 2015 });
    const onlyArtistKnown = track({ id: "o", artist: "a1" });
    expect(affinity(ref, onlyArtistKnown).score).toBeLessThan(affinity(ref, full).score);
    // e com mais dimensões coincidentes conhecidas, a afinidade só cresce
    const artistGenre = track({ id: "ag", artist: "a1", genres: ["rap"] });
    expect(affinity(ref, artistGenre).score).toBeGreaterThan(affinity(ref, onlyArtistKnown).score);
  });

  it("dados ausentes não invertem a hierarquia", () => {
    const ref = track({ id: "r", artist: "a1", genres: ["rap"], album: "a1::x", year: 2015 });
    const artistOnly = track({ id: "1", artist: "a1" });
    const genreOnly = track({ id: "2", genres: ["rap"] });
    const yearOnly = track({ id: "3", year: 2015 });
    expect(affinity(ref, artistOnly).score).toBeGreaterThan(affinity(ref, genreOnly).score);
    expect(affinity(ref, genreOnly).score).toBeGreaterThan(affinity(ref, yearOnly).score);
  });

  it("sem nenhuma dimensão em comum conhecida, afinidade = 0", () => {
    expect(affinity(track({ id: "1", artist: "a" }), track({ id: "2", year: 2000 })).score).toBe(0);
  });
});

describe("proximidade temporal contínua", () => {
  const ref = track({ id: "r", year: 2010 });
  const at = (y: number) => affinity(ref, track({ id: String(y), year: y })).sims.date!;
  it("decai suavemente com a distância, sem degrau binário", () => {
    expect(at(2010)).toBe(1);
    expect(at(2011)).toBeLessThan(1);
    expect(at(2011)).toBeGreaterThan(at(2013));
    expect(at(2013)).toBeGreaterThan(at(2020));
    expect(at(2020)).toBeGreaterThan(0);
    expect(at(2009)).toBeCloseTo(at(2011));
  });
});

describe("participações (feat.)", () => {
  it("artista convidado conta parcialmente", () => {
    const ref = track({ id: "r", artist: "eminem" });
    const feat = track({ id: "f", artist: "rihanna", feat: ["eminem"] });
    const same = track({ id: "s", artist: "eminem" });
    const v = affinity(ref, feat).sims.artist!;
    expect(v).toBeGreaterThan(0);
    expect(v).toBeLessThan(affinity(ref, same).sims.artist!);
  });
});
