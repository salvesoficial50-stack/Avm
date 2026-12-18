import { describe, expect, it } from "vitest";
import { applyMatrix3d, baseSize, quadFits, rectToQuadMatrix3d, solveFraming, YT_MIN_PX, type Pt } from "./framing";

const quad = (x: number, y: number, w: number, h: number, skew = 0): Pt[] => [
  { x, y }, { x: x + w, y: y + skew }, { x: x + w, y: y + h - skew }, { x, y: y + h },
];

describe("encaixe do player na tela da TV", () => {
  it("a homografia leva os 4 cantos do player exatamente aos 4 cantos da tela em perspectiva", () => {
    const q: Pt[] = [{ x: 410, y: 220 }, { x: 690, y: 236 }, { x: 684, y: 452 }, { x: 404, y: 445 }];
    const { w, h } = baseSize(q);
    const m = rectToQuadMatrix3d(w, h, q)!;
    const corners = [[0, 0], [w, 0], [w, h], [0, h]];
    corners.forEach(([x, y], i) => {
      const p = applyMatrix3d(m, x, y);
      expect(p.x).toBeCloseTo(q[i].x, 6);
      expect(p.y).toBeCloseTo(q[i].y, 6);
    });
    // o centro do player cai dentro da tela (perspectiva, não só escala)
    const c = applyMatrix3d(m, w / 2, h / 2);
    expect(c.x).toBeGreaterThan(404); expect(c.x).toBeLessThan(690);
  });
  it("tamanho-base nunca fica abaixo do mínimo do YouTube", () => {
    expect(baseSize(quad(0, 0, 120, 90))).toEqual({ w: YT_MIN_PX, h: YT_MIN_PX });
    const b = baseSize(quad(0, 0, 300, 240));
    expect(b.w).toBeCloseTo(300); expect(b.h).toBeCloseTo(240);
  });
  it("só encaixa quando o menor lado tem folga sobre 200 px e a tela está toda na área livre", () => {
    const free = { x: 56, y: 0, w: 1224, h: 684 };
    expect(quadFits(quad(400, 200, 300, 230), free)).toBe(true);
    expect(quadFits(quad(400, 200, 300, 199), free)).toBe(false); // abaixo do mínimo
    expect(quadFits(quad(20, 200, 300, 230), free)).toBe(false); // embaixo da navegação
    expect(quadFits(quad(400, 500, 300, 230), free)).toBe(false); // embaixo da barra do player
    expect(quadFits(quad(400, 200, 300, 230, 40), free)).toBe(false); // lado direito encurtado pela perspectiva
  });
  it("enquadramento: escolhe a menor aproximação que cabe e nunca aproxima à toa", () => {
    const free = { x: 0, y: 0, w: 1280, h: 720 };
    // tela cresce linearmente com s: 100 px em s=0, 400 px em s=1
    const at = (s: number) => { const h = 100 + 300 * s; return quad(640 - h * 0.66, 360 - h / 2, h * 1.33, h); };
    const r = solveFraming(at, free);
    expect(r.fits).toBe(true);
    expect(100 + 300 * r.s).toBeGreaterThanOrEqual(212);
    expect(100 + 300 * r.s).toBeLessThan(216);
    // já grande o bastante: fica no quarto inteiro
    expect(solveFraming(() => quad(500, 200, 300, 230), free)).toEqual({ s: 0, fits: true });
    // nunca cabe: avisa
    expect(solveFraming(() => quad(500, 200, 100, 80), free).fits).toBe(false);
  });
});
