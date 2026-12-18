import { describe, expect, it } from "vitest";
import { buildQuickPicks } from "../quickpicks";
import type { PlayEvent } from "../types";
import { track } from "./fixtures";

const NOW = Date.UTC(2026, 11, 18, 15);
const lib = [
  track({ id: "a1", artist: "a", genres: ["rap"], year: 2010 }),
  track({ id: "a2", artist: "a", genres: ["rap"], year: 2011 }),
  track({ id: "a3", artist: "a", genres: ["trap"], year: 2012 }),
  track({ id: "b1", artist: "b", genres: ["rap"], year: 2012 }),
  track({ id: "c1", artist: "c", genres: ["jazz"], year: 1960 }),
];
const p = (trackId: string, daysAgo: number, fromLikedLibrary = true): PlayEvent => ({
  trackId, startedAt: NOW - daysAgo * 86_400_000, listenedMs: 180_000, skipped: false, fromLikedLibrary, origin: "library",
});

describe("Escolhas Rápidas", () => {
  it("sem uso ainda, não inventa listas", () => {
    expect(buildQuickPicks(lib, [], NOW)).toEqual([]);
  });
  it("mais ouvidas reflete o uso real", () => {
    const plays = [p("a1", 0), p("a1", 1), p("a1", 2), p("b1", 0), p("c1", 0)];
    const most = buildQuickPicks(lib, plays, NOW).find((q) => q.id === "most-played")!;
    expect(most.trackIds[0]).toBe("a1");
  });
  it("músicas tocadas pela pesquisa (não curtidas) não entram", () => {
    const plays = [p("a1", 0), p("zz-search", 0, false), p("zz-search", 0, false)];
    for (const q of buildQuickPicks(lib, plays, NOW)) expect(q.trackIds).not.toContain("zz-search");
  });
  it("só usa faixas elegíveis", () => {
    const plays = [p("a1", 0), p("ghost", 0)];
    const ids = new Set(lib.map((t) => t.id));
    for (const q of buildQuickPicks(lib, plays, NOW)) for (const id of q.trackIds) expect(ids.has(id)).toBe(true);
  });
  it("evolui: reprodução recente pesa mais que antiga", () => {
    const plays = [p("c1", 120), p("c1", 121), p("c1", 122), p("b1", 0), p("b1", 1)];
    expect(buildQuickPicks(lib, plays, NOW).find((q) => q.id === "most-played")!.trackIds[0]).toBe("b1");
  });
  it("artista mais frequente gera seleção própria", () => {
    const plays = [p("a1", 0), p("a2", 0), p("a3", 1), p("b1", 0)];
    expect(buildQuickPicks(lib, plays, NOW).some((q) => q.id === "artist:a")).toBe(true);
  });
});
