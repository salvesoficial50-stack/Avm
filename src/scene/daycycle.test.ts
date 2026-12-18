import { describe, expect, it } from "vitest";
import { approachWeights, dayWeights, DEFAULT_SCHEDULE, formatHHMM, ONE_HOT, parseHHMM, periodAt, validateSchedule, type Schedule } from "./daycycle";

const sum = (w: { day: number; dusk: number; night: number }) => w.day + w.dusk + w.night;

function sweep(s: Schedule, maxStep = 0.06) {
  let prev = dayWeights(0, s);
  for (let m = 1; m <= 24 * 60; m++) {
    const w = dayWeights(m / 60, s);
    expect(sum(w)).toBeCloseTo(1, 6);
    // sem saltos: no máximo 6% de mudança por minuto
    expect(Math.abs(w.day - prev.day)).toBeLessThan(maxStep);
    expect(Math.abs(w.dusk - prev.dusk)).toBeLessThan(maxStep);
    expect(Math.abs(w.night - prev.night)).toBeLessThan(maxStep);
    prev = w;
  }
}

describe("ciclo ambiental com horários configuráveis", () => {
  it("padrão 07:00 / 17:30 / 19:00: cada estado está completo no seu horário", () => {
    expect(dayWeights(7).day).toBeCloseTo(1);
    expect(dayWeights(12).day).toBeCloseTo(1);
    expect(dayWeights(17.5).dusk).toBeCloseTo(1);
    expect(dayWeights(19).night).toBeCloseTo(1);
    expect(dayWeights(0).night).toBeCloseTo(1);
    expect(dayWeights(3).night).toBeCloseTo(1);
  });
  it("transição antes do início: 17:15 já mistura dia e anoitecer", () => {
    const w = dayWeights(17.25);
    expect(w.day).toBeGreaterThan(0.05);
    expect(w.dusk).toBeGreaterThan(0.05);
  });
  it("os pesos sempre somam 1 e variam sem saltos (padrão)", () => sweep(DEFAULT_SCHEDULE));
  it("horários que atravessam a meia-noite", () => {
    const s = { day: 9, dusk: 22.5, night: 1 }; // anoitecer 22:30–01:00
    expect(validateSchedule(s)).toBeNull();
    expect(periodAt(23.5, s)).toBe("dusk");
    expect(periodAt(0.5, s)).toBe("dusk");
    expect(periodAt(2, s)).toBe("night");
    expect(dayWeights(0.5, s).dusk).toBeGreaterThan(0.5);
    expect(dayWeights(1, s).night).toBeCloseTo(1);
    sweep(s);
  });
  it("noite começando depois da meia-noite e dia de madrugada", () => {
    const s = { day: 23, dusk: 3, night: 4 }; // horários "invertidos" mas em ordem cíclica
    expect(validateSchedule(s)).toBeNull();
    expect(periodAt(0, s)).toBe("day");
    sweep(s);
  });
  it("períodos curtos ganham rampas curtas, sem saltos", () => {
    const s = { day: 7, dusk: 18, night: 18.25 };
    expect(validateSchedule(s)).toBeNull();
    expect(dayWeights(18.25, s).night).toBeCloseTo(1);
    sweep(s, 0.25); // rampa de ~7 min: contínua, mais rápida
    expect(dayWeights(18.2, s).night).toBeGreaterThan(0.2);
    expect(dayWeights(18.2, s).night).toBeLessThan(0.99);
  });
  it("rejeita ordem errada, horários iguais e períodos curtos demais", () => {
    expect(validateSchedule({ day: 7, dusk: 19, night: 17.5 })).toMatch(/ordem/);
    expect(validateSchedule({ day: 7, dusk: 7, night: 19 })).not.toBeNull();
    expect(validateSchedule({ day: 7, dusk: 18, night: 18.1 })).toMatch(/15 minutos/);
    expect(validateSchedule({ day: 25, dusk: 18, night: 19 })).not.toBeNull();
    // configuração inválida cai para o padrão em vez de quebrar a cena
    expect(dayWeights(12, { day: 7, dusk: 19, night: 17.5 })).toEqual(dayWeights(12));
  });
  it("amanhecer passa por um toque de anoitecer, sem nunca passar de 1", () => {
    const w = dayWeights(6.75);
    expect(w.dusk).toBeGreaterThan(0.2);
    expect(sum(w)).toBeCloseTo(1, 6);
  });
  it("modo manual: aproximação suave até o estado escolhido", () => {
    let w = dayWeights(12);
    const seen: number[] = [];
    for (let i = 0; i < 300; i++) { w = approachWeights(w, ONE_HOT.night, 1 / 60); seen.push(w.night); expect(sum(w)).toBeCloseTo(1, 6); }
    expect(seen[0]).toBeLessThan(0.05); // nada de salto no primeiro quadro
    expect(w.night).toBeGreaterThan(0.95); // ~5 s depois está praticamente na noite
  });
  it("conversão HH:MM", () => {
    expect(parseHHMM("17:30")).toBe(17.5);
    expect(parseHHMM("7:05")).toBeCloseTo(7 + 5 / 60);
    expect(parseHHMM("24:00")).toBeNull();
    expect(parseHHMM("abc")).toBeNull();
    expect(formatHHMM(17.5)).toBe("17:30");
    expect(formatHHMM(7)).toBe("07:00");
  });
});
