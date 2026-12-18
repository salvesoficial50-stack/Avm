import { describe, expect, it } from "vitest";
import { scoreCandidates, selectNext } from "../queue";
import { affinity } from "../affinity";
import { seededRng } from "../random";
import type { PlayEvent, TrackFeatures } from "../types";
import { track } from "./fixtures";

const NOW = Date.UTC(2026, 11, 18, 12);
const lib: TrackFeatures[] = [
  track({ id: "lp1", artist: "linkin-park", genres: ["nu-metal", "rap-rock"], album: "lp::ht", year: 2000 }),
  track({ id: "lp2", artist: "linkin-park", genres: ["nu-metal"], album: "lp::ht", year: 2000 }),
  track({ id: "lp3", artist: "linkin-park", genres: ["alternative-rock"], album: "lp::mt", year: 2007 }),
  track({ id: "korn", artist: "korn", genres: ["nu-metal"], album: "korn::fl", year: 1998 }),
  track({ id: "slip", artist: "slipknot", genres: ["nu-metal", "metal"], album: "sk::iowa", year: 2001 }),
  track({ id: "kendrick", artist: "kendrick", genres: ["conscious-hip-hop"], album: "k::tpab", year: 2015 }),
  track({ id: "travis", artist: "travis", genres: ["trap"], album: "t::astro", year: 2018 }),
  track({ id: "miles", artist: "miles", genres: ["jazz"], album: "m::kob", year: 1959 }),
  track({ id: "daft", artist: "daft", genres: ["house"], album: "d::disc", year: 2001 }),
  track({ id: "xjapan", artist: "xjapan", genres: ["j-rock"], album: "xj::blue", year: 1989 }),
];
const byId = new Map(lib.map((t) => [t.id, t]));
const play = (trackId: string, minutesAgo: number, fromLikedLibrary = true): PlayEvent => ({
  trackId, startedAt: NOW - minutesAgo * 60000, listenedMs: 200000, skipped: false, fromLikedLibrary, origin: "auto_queue",
});

describe("a fila automática usa a afinidade de verdade", () => {
  it("a probabilidade de cada candidata cresce com a afinidade (sem histórico)", () => {
    const current = byId.get("lp1")!;
    const ranking = scoreCandidates({ current, previous: [], eligible: lib, history: [], now: NOW });
    for (let i = 1; i < ranking.length; i++) {
      const prev = ranking[i - 1], cur = ranking[i];
      expect(prev.probability).toBeGreaterThanOrEqual(cur.probability);
      expect(affinity(current, prev.track).score).toBeGreaterThanOrEqual(affinity(current, cur.track).score - 1e-12);
    }
  });

  it("em 20 000 sorteios, a frequência segue a ordem da afinidade", () => {
    const current = byId.get("lp1")!;
    const rng = seededRng(42);
    const counts = new Map<string, number>();
    for (let i = 0; i < 20000; i++) {
      const { chosen } = selectNext({ current, previous: [], eligible: lib, history: [], now: NOW, rng });
      counts.set(chosen!.id, (counts.get(chosen!.id) ?? 0) + 1);
    }
    const c = (id: string) => counts.get(id) ?? 0;
    expect(c("lp2")).toBeGreaterThan(c("lp3")); // mesmo artista+álbum+estilo > mesmo artista
    expect(c("lp3")).toBeGreaterThan(c("korn")); // artista > estilo
    expect(c("korn")).toBeGreaterThan(c("kendrick"));
    expect(c("slip")).toBeGreaterThan(c("miles"));
    expect(c("lp1")).toBe(0); // nunca repete a atual imediatamente
  });

  it("trocar a faixa atual muda a escolha (a avaliação é refeita pelo contexto)", () => {
    const top = (id: string) => scoreCandidates({ current: byId.get(id)!, previous: [], eligible: lib, history: [], now: NOW })[0].track.id;
    expect(top("lp1")).toBe("lp2");
    expect(top("travis")).not.toMatch(/^lp/);
    expect(["kendrick"]).toContain(top("travis"));
  });

  it("supera uma fila aleatória: afinidade média das escolhas é maior que a média do acervo", () => {
    const rng = seededRng(7);
    let chosenSum = 0, poolSum = 0, n = 0;
    for (const cur of lib) for (let k = 0; k < 300; k++) {
      const { chosen } = selectNext({ current: cur, previous: [], eligible: lib, history: [], now: NOW, rng });
      chosenSum += affinity(cur, chosen!).score;
      poolSum += lib.filter((t) => t.id !== cur.id).reduce((s, t) => s + affinity(cur, t).score, 0) / (lib.length - 1);
      n++;
    }
    expect(chosenSum / n).toBeGreaterThan(1.5 * (poolSum / n));
  });
});

describe("histórico e variedade", () => {
  it("uma faixa tocada há pouco perde probabilidade e recupera com o tempo", () => {
    const current = byId.get("lp1")!;
    const p = (history: PlayEvent[]) =>
      scoreCandidates({ current, previous: [], eligible: lib, history, now: NOW }).find((c) => c.track.id === "lp2")!.probability;
    const fresh = p([]);
    const justNow = p([play("lp2", 3)]);
    const hoursAgo = p([play("lp2", 600)]);
    expect(justNow).toBeLessThan(fresh / 3);
    expect(hoursAgo).toBeGreaterThan(justNow);
  });

  it("artista repetido nas últimas reproduções é penalizado (diversidade)", () => {
    const current = byId.get("lp1")!;
    const withoutHist = scoreCandidates({ current, previous: [], eligible: lib, history: [], now: NOW });
    const hist = [play("lp1", 4), play("lp3", 8), play("lp2", 300)];
    const withHist = scoreCandidates({ current, previous: [], eligible: lib, history: hist, now: NOW });
    const share = (r: typeof withHist) => r.filter((c) => c.track.artists[0]?.value.key === "linkin-park").reduce((s, c) => s + c.probability, 0);
    expect(share(withHist)).toBeLessThan(share(withoutHist));
  });

  it("numa sessão longa simulada, o histórico reduz repetições", () => {
    const simulate = (useHistory: boolean) => {
      const rng = seededRng(99);
      let current = byId.get("lp1")!;
      const hist: PlayEvent[] = [];
      let t = NOW, sameArtistInARow = 0, repeatsWithin5 = 0;
      const seq: string[] = [];
      for (let i = 0; i < 400; i++) {
        hist.unshift({ trackId: current.id, startedAt: t, listenedMs: 200000, skipped: false, fromLikedLibrary: true, origin: "auto_queue" });
        t += 4 * 60000;
        const { chosen } = selectNext({ current, previous: [], eligible: lib, history: useHistory ? hist : [], now: t, rng });
        if (chosen!.artists[0].value.key === current.artists[0].value.key) sameArtistInARow++;
        if (seq.slice(-5).includes(chosen!.id)) repeatsWithin5++;
        seq.push(chosen!.id);
        current = chosen!;
      }
      return { sameArtistInARow, repeatsWithin5, distinct: new Set(seq).size };
    };
    const withH = simulate(true), noH = simulate(false);
    expect(withH.repeatsWithin5).toBeLessThan(noH.repeatsWithin5 / 2);
    expect(withH.sameArtistInARow).toBeLessThan(noH.sameArtistInARow);
    expect(withH.distinct).toBe(lib.length); // todo o acervo continua aparecendo
  });

  it("nenhuma música elegível tem probabilidade zero, nem a recém-tocada", () => {
    const current = byId.get("lp1")!;
    const hist = lib.map((t, i) => play(t.id, i + 1));
    for (const c of scoreCandidates({ current, previous: [], eligible: lib, history: hist, now: NOW })) {
      expect(c.probability).toBeGreaterThan(0);
    }
  });

  it("reproduções de músicas não curtidas (pesquisa) não alteram a fila", () => {
    const current = byId.get("lp1")!;
    const base = scoreCandidates({ current, previous: [], eligible: lib, history: [], now: NOW });
    const searched = scoreCandidates({ current, previous: [], eligible: lib, history: [play("lp2", 1, false), play("lp3", 2, false)], now: NOW });
    expect(searched.map((c) => [c.track.id, c.probability])).toEqual(base.map((c) => [c.track.id, c.probability]));
  });

  it("só sorteia entre as faixas elegíveis recebidas", () => {
    const eligible = lib.filter((t) => t.id !== "lp2");
    const rng = seededRng(1);
    for (let i = 0; i < 2000; i++) {
      const { chosen } = selectNext({ current: byId.get("lp1")!, previous: [], eligible, history: [], now: NOW, rng });
      expect(chosen!.id).not.toBe("lp2");
    }
  });
});
