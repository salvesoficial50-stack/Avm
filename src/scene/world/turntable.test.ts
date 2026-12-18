import { describe, expect, it } from "vitest";
import { armAngleForRadius } from "./turntable";

const CENTER = { x: -0.065, z: 0 }, PIVOT = { x: 0.155, z: -0.11 }, ARM = 0.222;
const stylus = (th: number) => ({ x: PIVOT.x - ARM * Math.sin(th), z: PIVOT.z + ARM * Math.cos(th) });

describe("geometria do braço da vitrola", () => {
  it("a agulha cai sobre o sulco pedido, do externo ao interno", () => {
    for (const r of [0.142, 0.12, 0.09, 0.062]) {
      const s = stylus(armAngleForRadius(r));
      expect(Math.hypot(s.x - CENTER.x, s.z - CENTER.z)).toBeCloseTo(r, 2);
    }
  });
  it("o braço gira continuamente para dentro conforme a faixa avança", () => {
    const a = [0.142, 0.12, 0.1, 0.08, 0.062].map(armAngleForRadius);
    for (let i = 1; i < a.length; i++) expect(a[i]).toBeGreaterThan(a[i - 1]);
  });
});
