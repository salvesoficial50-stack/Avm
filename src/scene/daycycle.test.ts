import { describe, expect, it } from "vitest";
import { dayWeights } from "./daycycle";

describe("ciclo do dia", () => {
  it("meio-dia é dia, meia-noite é noite, pôr do sol é anoitecer", () => {
    expect(dayWeights(12).day).toBeCloseTo(1);
    expect(dayWeights(0).night).toBeCloseTo(1);
    const s = dayWeights(18);
    expect(s.dusk).toBeGreaterThan(0.9);
  });
  it("os pesos sempre somam 1 e variam suavemente (sem saltos)", () => {
    let prev = dayWeights(0);
    for (let m = 1; m <= 24 * 60; m++) {
      const w = dayWeights(m / 60);
      expect(w.day + w.dusk + w.night).toBeCloseTo(1, 6);
      expect(Math.abs(w.day - prev.day)).toBeLessThan(0.05);
      expect(Math.abs(w.night - prev.night)).toBeLessThan(0.05);
      prev = w;
    }
  });
  it("os três estados acontecem ao longo do dia", () => {
    const hrs = Array.from({ length: 96 }, (_, i) => dayWeights(i / 4));
    expect(hrs.some((w) => w.day > 0.99)).toBe(true);
    expect(hrs.some((w) => w.dusk > 0.99)).toBe(true);
    expect(hrs.some((w) => w.night > 0.99)).toBe(true);
  });
});
