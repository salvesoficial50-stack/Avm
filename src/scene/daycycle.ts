/**
 * Ciclo de iluminação: Dia, Início do anoitecer e Noite, a partir da hora local real.
 * Função pura (testável): hora → pesos dos três estados, sempre somando 1, com transições suaves.
 */
export interface DayWeights { day: number; dusk: number; night: number; }

export interface DaySchedule {
  sunrise: number; // horas decimais
  sunset: number;
  /** duração (h) de cada rampa de transição */
  ramp: number;
}

/** Valores padrão adequados ao Brasil; podem ser ajustados nas configurações. */
export const DEFAULT_SCHEDULE: DaySchedule = { sunrise: 6.0, sunset: 18.25, ramp: 0.75 };

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Linha do tempo (com rampas suaves):
 *  madrugada: noite → amanhecer usa o estado "anoitecer" como transição → dia
 *  tarde: dia → anoitecer (centrado no pôr do sol) → noite
 */
export function dayWeights(hour: number, s: DaySchedule = DEFAULT_SCHEDULE): DayWeights {
  const h = ((hour % 24) + 24) % 24;
  const r = s.ramp;
  // tarde/noite
  const toDusk = smooth(s.sunset - 1.5 - r, s.sunset - 1.5, h); // dia → anoitecer
  const toNight = smooth(s.sunset + 0.5, s.sunset + 0.5 + r, h); // anoitecer → noite
  // manhã
  const fromNight = smooth(s.sunrise - r, s.sunrise, h); // noite → luz do amanhecer
  const toDay = smooth(s.sunrise + 0.25, s.sunrise + 0.25 + r, h); // amanhecer → dia
  let day: number, dusk: number, night: number;
  if (h < 12) {
    night = 1 - fromNight;
    dusk = fromNight * (1 - toDay);
    day = fromNight * toDay;
  } else {
    day = 1 - toDusk;
    dusk = toDusk * (1 - toNight);
    night = toDusk * toNight;
  }
  return { day, dusk, night };
}

export function hourOf(d: Date): number {
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}
