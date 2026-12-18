/** Estado global mínimo da interface (sem lógica de recomendação aqui). */
import { useSyncExternalStore } from "react";

export type View = "now" | "queue" | "library" | "review" | "search" | "quick" | "history" | "ambient" | "settings";

export interface UiState {
  view: View;
  panelOpen: boolean;
}

let state: UiState = { view: "now", panelOpen: false };
const subs = new Set<() => void>();

export const ui = {
  get: () => state,
  set(patch: Partial<UiState>) {
    state = { ...state, ...patch };
    subs.forEach((f) => f());
  },
  open(view: View) {
    ui.set(view === "now" ? { view, panelOpen: false } : state.view === view && state.panelOpen ? { panelOpen: false, view: "now" } : { view, panelOpen: true });
  },
  subscribe(f: () => void) {
    subs.add(f);
    return () => subs.delete(f);
  },
};

export function useUi(): UiState {
  return useSyncExternalStore(ui.subscribe, ui.get);
}
