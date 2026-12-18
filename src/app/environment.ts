/**
 * Estado do ambiente do quarto: modo (automático pelo relógio ou período fixo), horários de início
 * de cada período e interruptor da iluminação artificial. Persistido nas configurações locais.
 */
import { useSyncExternalStore } from "react";
import { backend, isDesktop } from "../platform/backend";
import { DEFAULT_SCHEDULE, hourOf, periodAt, validateSchedule, type Period, type Schedule } from "../scene/daycycle";

export interface EnvState {
  mode: "auto" | Period;
  schedule: Schedule;
  lights: boolean;
}

const KEY = { mode: "env.mode", schedule: "env.schedule", lights: "env.lights" } as const;

let state: EnvState = { mode: "auto", schedule: DEFAULT_SCHEDULE, lights: true };
const subs = new Set<() => void>();
const set = (p: Partial<EnvState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const save = (k: string, v: unknown) => { if (isDesktop()) backend.settingsSet(k, v).catch((e) => console.error("ambiente", e)); };

export const PERIOD_LABEL: Record<Period, string> = { day: "Dia", dusk: "Anoitecer", night: "Noite" };

export const environment = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },

  async init() {
    if (!isDesktop()) return;
    const [mode, schedule, lights] = await Promise.all([
      backend.settingsGet<EnvState["mode"]>(KEY.mode).catch(() => null),
      backend.settingsGet<Schedule>(KEY.schedule).catch(() => null),
      backend.settingsGet<boolean>(KEY.lights).catch(() => null),
    ]);
    set({
      mode: mode === "day" || mode === "dusk" || mode === "night" || mode === "auto" ? mode : "auto",
      schedule: schedule && !validateSchedule(schedule) ? schedule : DEFAULT_SCHEDULE,
      lights: typeof lights === "boolean" ? lights : true,
    });
  },
  setMode(mode: EnvState["mode"]) { set({ mode }); save(KEY.mode, mode); },
  toggleLights() { const lights = !state.lights; set({ lights }); save(KEY.lights, lights); },
  /** Devolve a mensagem de erro se os horários forem inválidos (e não salva). */
  setSchedule(schedule: Schedule): string | null {
    const err = validateSchedule(schedule);
    if (err) return err;
    set({ schedule }); save(KEY.schedule, schedule);
    return null;
  },
  resetSchedule() { set({ schedule: DEFAULT_SCHEDULE }); save(KEY.schedule, DEFAULT_SCHEDULE); },
  /** Período que está valendo agora (pelo relógio no automático). */
  currentPeriod(now = new Date()): Period {
    return state.mode === "auto" ? periodAt(hourOf(now), state.schedule) : state.mode;
  },
};

export function useEnvironment(): EnvState {
  return useSyncExternalStore(environment.subscribe, environment.get);
}
