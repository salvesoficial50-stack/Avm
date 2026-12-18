/**
 * Ciclo ambiental: Dia, Início do anoitecer e Noite.
 *
 * Os três horários de início são configuráveis (padrão 07:00 / 17:30 / 19:00) e formam um ciclo
 * de 24 h: dia → anoitecer → noite → dia. Qualquer período pode atravessar a meia-noite.
 * Cada estado está completo no seu horário de início; a transição acontece na rampa que termina nele.
 *
 * Funções puras (testáveis): hora + horários → pesos dos três estados, sempre somando 1.
 */
export interface DayWeights { day: number; dusk: number; night: number; }
export type Period = keyof DayWeights;

/** Horários de início de cada período, em horas decimais (17.5 = 17:30). */
export interface Schedule { day: number; dusk: number; night: number; }

export const DEFAULT_SCHEDULE: Schedule = { day: 7, dusk: 17.5, night: 19 };

/** Duração máxima de uma transição (h). Fica menor quando um período é curto. */
export const MAX_RAMP_H = 0.75;
/** Duração mínima de cada período (h) para a configuração ser aceita. */
export const MIN_PERIOD_H = 0.25;

/** Distância para frente no relógio de 24 h, de a até b, em [0, 24). */
export const fwd = (a: number, b: number) => (((b - a) % 24) + 24) % 24;

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Ordem do ciclo: cada período e o seguinte. */
const NEXT: Record<Period, Period> = { day: "dusk", dusk: "night", night: "day" };

/** Comprimento de cada período (h). */
export function periodLengths(s: Schedule): Record<Period, number> {
  return { day: fwd(s.day, s.dusk), dusk: fwd(s.dusk, s.night), night: fwd(s.night, s.day) };
}

/** null quando válido; senão, a explicação para o usuário. */
export function validateSchedule(s: Schedule): string | null {
  for (const k of ["day", "dusk", "night"] as const) {
    if (!Number.isFinite(s[k]) || s[k] < 0 || s[k] >= 24) return "Horário inválido.";
  }
  const L = periodLengths(s);
  // a soma dá 24 h só se a ordem dia → anoitecer → noite for respeitada no relógio
  if (Math.abs(L.day + L.dusk + L.night - 24) > 1e-6) return "A ordem precisa ser: dia, depois anoitecer, depois noite.";
  if (Math.min(L.day, L.dusk, L.night) < MIN_PERIOD_H) return "Cada período precisa durar pelo menos 15 minutos.";
  return null;
}

/** Duração da rampa que termina no início de `to` (limitada pelos dois períodos vizinhos). */
function rampInto(to: Period, L: Record<Period, number>): number {
  const from = (Object.keys(NEXT) as Period[]).find((p) => NEXT[p] === to)!;
  return Math.min(MAX_RAMP_H, 0.45 * L[from], 0.45 * L[to]);
}

/** Período em vigor numa hora (sem considerar a rampa). */
export function periodAt(hour: number, s: Schedule = DEFAULT_SCHEDULE): Period {
  const h = ((hour % 24) + 24) % 24;
  const L = periodLengths(s);
  for (const p of ["day", "dusk", "night"] as const) if (fwd(s[p], h) < L[p]) return p;
  return "night";
}

export function dayWeights(hour: number, s: Schedule = DEFAULT_SCHEDULE): DayWeights {
  const sched = validateSchedule(s) ? DEFAULT_SCHEDULE : s;
  const h = ((hour % 24) + 24) % 24;
  const L = periodLengths(sched);
  const cur = periodAt(h, sched);
  const next = NEXT[cur];
  const r = rampInto(next, L);
  const untilNext = fwd(h, sched[next]);
  const a = untilNext < r ? smooth(1 - untilNext / r) : 0;
  const w: DayWeights = { day: 0, dusk: 0, night: 0 };
  // amanhecer: um toque dos tons do anoitecer no meio da passagem noite → dia
  const tint = cur === "night" && next === "day" ? 0.5 * Math.sin(Math.PI * a) : 0;
  w[cur] += (1 - a) * (1 - tint);
  w[next] += a * (1 - tint);
  w.dusk += tint;
  return w;
}

export const ONE_HOT: Record<Period, DayWeights> = {
  day: { day: 1, dusk: 0, night: 0 },
  dusk: { day: 0, dusk: 1, night: 0 },
  night: { day: 0, dusk: 0, night: 1 },
};

/** Aproxima `cur` de `target` (suavização exponencial, constante de tempo `tau` s). */
export function approachWeights(cur: DayWeights, target: DayWeights, dt: number, tau = 1.4): DayWeights {
  const k = 1 - Math.exp(-Math.max(0, dt) / tau);
  const out = {
    day: cur.day + (target.day - cur.day) * k,
    dusk: cur.dusk + (target.dusk - cur.dusk) * k,
    night: cur.night + (target.night - cur.night) * k,
  };
  const sum = out.day + out.dusk + out.night || 1;
  return { day: out.day / sum, dusk: out.dusk / sum, night: out.night / sum };
}

export function hourOf(d: Date): number {
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

/** "17:30" ⇄ 17.5 */
export function parseHHMM(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = +m[1], min = +m[2];
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}
export function formatHHMM(h: number): string {
  const total = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
