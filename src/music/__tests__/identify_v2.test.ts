import { describe, expect, it } from "vitest";
import { classify, detectContentType, parseTitle, type YouTubeVideoMeta } from "../classify";
import { propagateArtistGenres, tagGenres, toFeatures, youtubeAttributes } from "../identify";
import { genreSetSimilarity, affinity } from "../affinity";
import { genreSimilarity } from "../genres";
import { track } from "./fixtures";

const meta = (m: Partial<YouTubeVideoMeta>): YouTubeVideoMeta => ({
  id: "x", title: "", channelTitle: "", description: "", categoryId: "10", topicCategories: [], durationSec: 210, tags: [], ...m,
});
const feats = (m: YouTubeVideoMeta) => toFeatures({ ...m, liked: true, available: true, embeddable: true, attributes: youtubeAttributes(m) });

describe("títulos difíceis", () => {
  it("Música | Artista (rap geek)", () => {
    expect(parseTitle("Rap do Goku (Dragon Ball Z) | Basara", "Basara")).toMatchObject({ artist: "Basara", title: "Rap do Goku (Dragon Ball Z)" });
  });
  it("participação entre barras não quebra o artista", () => {
    const p = parseTitle("Trap do Zoro (One Piece) | Ft. Daarui | M4rkim", "M4rkim");
    expect(p.artist).toBe("M4rkim");
    expect(p.featured).toEqual(["Daarui"]);
  });
  it("Música - Artista quando o artista é o canal", () => {
    expect(parseTitle("Sem Ar - D'Black", "D'Black")).toMatchObject({ artist: "D'Black", title: "Sem Ar" });
  });
  it("cover: o artista é quem canta", () => {
    expect(parseTitle("Numb - Linkin Park (Cover by Jonathan Young)", "Jonathan Young").artist).toBe("Jonathan Young");
  });
  it("type beat: o artista citado não é o autor", () => {
    expect(parseTitle("[FREE] Travis Scott Type Beat - \"Night\"", "prodbyneon").artist).toBe("prodbyneon");
  });
  it("aspas japonesas", () => {
    expect(parseTitle("YOASOBI「アイドル」 Official Music Video", "Ayase / YOASOBI")).toMatchObject({ artist: "YOASOBI", title: "アイドル" });
  });
  it("dupla com \"e\" no nome não é dividida quando é o canal", () => {
    const f = feats(meta({ title: "Henrique e Juliano - Liberdade Provisória", channelTitle: "Henrique e Juliano" }));
    expect(f.artists.map((a) => a.value.name)).toEqual(["Henrique e Juliano"]);
  });
  it("sem nada indicando música, o canal não vira artista", () => {
    expect(youtubeAttributes(meta({ title: "minha playlist", channelTitle: "joao", categoryId: "22" })).some((a) => a.kind === "artist")).toBe(false);
  });
});

describe("tipo de conteúdo", () => {
  const t = (title: string, channelTitle = "Artista") => classify(meta({ title, channelTitle })).contentType;
  it("diferencia videoclipe, áudio, letra, ao vivo, remix, cover e trilha", () => {
    expect(t("Artista - Música (Official Music Video)")).toBe("music_video");
    expect(t("Artista - Música (Official Audio)")).toBe("official_audio");
    expect(t("Artista - Música (Lyrics)")).toBe("lyric_video");
    expect(t("Artista - Música (Ao Vivo)")).toBe("live");
    expect(t("Artista - Música (Fulano Remix)")).toBe("remix");
    expect(t("Música (Cover by Fulano)")).toBe("cover");
    expect(t("Filme OST - Tema")).toBe("soundtrack");
  });
  it("entrevista no canal do artista, com categoria Música, continua vídeo comum", () => {
    const c = classify(meta({ title: "Emicida - Entrevista exclusiva sobre AmarElo", channelTitle: "EmicidaVEVO", topicCategories: ["https://en.wikipedia.org/wiki/Hip_hop_music"] }));
    expect(c.contentType).toBe("interview");
    expect(c.cls).toBe("non_music");
  });
  it("podcast e gameplay", () => {
    expect(detectContentType(meta({ title: "Flow Podcast #300 - MC Hariel" }), false).type).toBe("podcast");
    expect(detectContentType(meta({ title: "Elden Ring - Gameplay Parte 1" }), false).type).toBe("gameplay");
  });
  it("faixa oficial com 'Live' continua sendo música ao vivo (não vídeo)", () => {
    const desc = "Provided to YouTube by X\n\nNumb (Live) · Linkin Park\n\nLive in Texas\n\nReleased on: 2003-11-18";
    const c = classify(meta({ title: "Numb (Live)", channelTitle: "Linkin Park - Topic", description: desc }));
    expect(c.cls).toBe("music_high");
    expect(c.contentType).toBe("live");
  });
  it("álbum completo e trecho não entram automaticamente", () => {
    expect(classify(meta({ title: "Banda - Álbum (Full Album)", durationSec: 2600 })).cls).not.toBe("music_high");
    expect(classify(meta({ title: "Trecho da nova música #shorts", durationSec: 30 })).cls).not.toBe("music_high");
  });
});

describe("estilos", () => {
  it("tags e hashtags só contam quando são estilos reconhecidos", () => {
    expect(tagGenres(meta({ tags: ["rap geek", "naruto", "melhor musica"], description: "#RapGeek #anime #inscreva" }))).toEqual(["nerdcore", "anime-music"]);
  });
  it("funk com sinais brasileiros vira funk brasileiro", () => {
    expect(tagGenres(meta({ title: "MC Fulano - Música (KondZilla)", tags: ["funk"] }))).toEqual(["funk-br"]);
    expect(tagGenres(meta({ title: "James Brown - Sex Machine", tags: ["funk"] }))).toEqual(["funk"]);
  });
  it("\"Rap do …\": rap com certeza, rap geek provável", () => {
    const g = feats(meta({ title: "Rap do Itachi (Naruto) | 7 Minutoz", channelTitle: "7 Minutoz" })).genres;
    const rap = g.find((x) => x.value === "rap")!, geek = g.find((x) => x.value === "nerdcore")!;
    expect(rap.confidence).toBeGreaterThan(geek.confidence);
    expect(geek.source).toBe("title_pattern");
  });
  it("estilos relacionados não são idênticos: rap ≠ trap ≠ boom bap, mas têm afinidade", () => {
    expect(genreSimilarity("trap", "boom-bap")).toBeGreaterThan(0);
    expect(genreSimilarity("trap", "boom-bap")).toBeLessThan(1);
    expect(genreSimilarity("nerdcore", "rap")).toBeGreaterThan(genreSimilarity("nerdcore", "trap"));
    expect(genreSimilarity("jazz", "trap")).toBe(0);
  });
  it("faixa com vários estilos tem afinidade com quem compartilha só parte deles", () => {
    const multi = track({ id: "m", artist: "a", genres: ["nerdcore", "trap"] });
    const onlyTrap = track({ id: "t", artist: "b", genres: ["trap"] });
    const onlyJazz = track({ id: "j", artist: "c", genres: ["jazz"] });
    expect(genreSetSimilarity(multi, onlyTrap)!).toBeGreaterThan(0.5);
    expect(genreSetSimilarity(multi, onlyJazz)).toBe(0);
    expect(affinity(multi, onlyTrap).score).toBeGreaterThan(affinity(multi, onlyJazz).score);
  });
});

describe("estilos do mesmo artista na biblioteca", () => {
  const conf = (g: string, c: number, source: "musicbrainz" | "youtube_topic" = "musicbrainz") => ({ value: g, source, confidence: c, validation: "validated" as const });
  const art = (key: string) => ({ value: { key, name: key, role: "primary" as const }, source: "musicbrainz" as const, confidence: 0.9, validation: "validated" as const });
  it("faixa sem estilo herda, com menos confiança, os estilos confirmados das outras faixas do artista", () => {
    const fs = [
      { id: "1", artists: [art("basara")], genres: [conf("nerdcore", 0.85), conf("rap", 0.8)], album: null, year: null },
      { id: "2", artists: [art("basara")], genres: [conf("nerdcore", 0.8)], album: null, year: null },
      { id: "3", artists: [art("basara")], genres: [], album: null, year: null },
    ];
    const out = propagateArtistGenres(fs);
    const g3 = out[2].genres;
    expect(g3.map((g) => g.value).sort()).toEqual(["nerdcore", "rap"]);
    expect(g3.every((g) => g.source === "library_artist" && g.validation === "inferred")).toBe(true);
    expect(g3.find((g) => g.value === "nerdcore")!.confidence).toBeLessThan(0.8);
    // estilo presente em todas as faixas confirmadas pesa mais que o presente em metade
    expect(g3.find((g) => g.value === "nerdcore")!.confidence).toBeGreaterThan(g3.find((g) => g.value === "rap")!.confidence);
    expect(out[0]).toBe(fs[0]); // faixas com estilo confiável não mudam
  });
  it("sem outras faixas confirmadas, o estilo continua desconhecido", () => {
    const out = propagateArtistGenres([{ id: "1", artists: [art("x")], genres: [conf("rap", 0.4, "youtube_topic")], album: null, year: null }]);
    expect(out[0].genres.map((g) => g.value)).toEqual(["rap"]);
  });
});
