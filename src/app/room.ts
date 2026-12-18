/**
 * Modo Quarto (imersivo): a janela entra em tela cheia real, sem bordas nem barra de título, no monitor
 * escolhido, e a interface some. É só uma apresentação diferente da MESMA aplicação: a cena 3D, o player
 * do YouTube e a sessão de reprodução não são recriados.
 *
 * No Windows, a tela cheia do Tauri é "borderless fullscreen" no monitor da janela (não é maximizar).
 */
import { useSyncExternalStore } from "react";
import { availableMonitors, currentMonitor, getCurrentWindow, type Monitor } from "@tauri-apps/api/window";
import { backend, isDesktop } from "../platform/backend";

export interface MonitorInfo { key: string; label: string; primary: boolean; }
interface RoomState {
  active: boolean;
  busy: boolean;
  /** monitor preferido (chave estável) ou null = o monitor onde a janela estiver */
  monitor: string | null;
  startImmersive: boolean;
  error: string | null;
}

const KEY = { monitor: "room.monitor", start: "room.startImmersive" } as const;

let state: RoomState = { active: false, busy: false, monitor: null, startImmersive: false, error: null };
const subs = new Set<() => void>();
const set = (p: Partial<RoomState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

/** Chave estável do monitor: nome + resolução + posição (o nome sozinho se repete em monitores iguais). */
export const monitorKey = (m: Monitor) => `${m.name ?? "monitor"}@${m.size.width}x${m.size.height}+${m.position.x},${m.position.y}`;

async function listMonitors(): Promise<{ list: Monitor[]; primaryKey: string | null }> {
  const list = await availableMonitors();
  const primary = list.find((m) => m.position.x === 0 && m.position.y === 0) ?? null;
  return { list, primaryKey: primary ? monitorKey(primary) : null };
}

export const room = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },

  async init() {
    if (!isDesktop()) return;
    const [monitor, start] = await Promise.all([
      backend.settingsGet<string>(KEY.monitor).catch(() => null),
      backend.settingsGet<boolean>(KEY.start).catch(() => null),
    ]);
    set({ monitor: typeof monitor === "string" ? monitor : null, startImmersive: start === true });
    // ao fechar no Modo Quarto, sai da tela cheia antes: o tamanho/posição salvos são os da janela normal
    const win = getCurrentWindow();
    await win.onCloseRequested(async () => { if (state.active) await win.setFullscreen(false).catch(() => {}); });
    if (state.startImmersive) await room.enter();
  },

  async monitors(): Promise<MonitorInfo[]> {
    if (!isDesktop()) return [];
    const { list, primaryKey } = await listMonitors();
    return list.map((m, i) => {
      const k = monitorKey(m);
      return { key: k, primary: k === primaryKey, label: `Monitor ${i + 1}${k === primaryKey ? " (principal)" : ""} · ${m.size.width}×${m.size.height}${m.name ? ` · ${m.name}` : ""}` };
    });
  },

  async enter() {
    if (state.active || state.busy) return;
    set({ busy: true, error: null });
    // a interface some na hora; a tela cheia vem logo depois (o player e a cena continuam os mesmos)
    set({ active: true });
    if (!isDesktop()) return set({ busy: false });
    try {
      const win = getCurrentWindow();
      if (await win.isMaximized()) await win.unmaximize();
      let target: Monitor | null = null;
      if (state.monitor) target = (await listMonitors()).list.find((m) => monitorKey(m) === state.monitor) ?? null;
      if (target) await win.setFullscreenOnMonitor(target.position);
      else await win.setFullscreen(true);
      await win.setFocus();
    } catch (e) {
      console.error("modo quarto", e);
      set({ error: "Não foi possível entrar em tela cheia. O Modo Quarto continua dentro da janela." });
    } finally {
      set({ busy: false });
    }
  },

  async exit() {
    if (!state.active || state.busy) return;
    set({ busy: true });
    try {
      if (isDesktop()) await getCurrentWindow().setFullscreen(false);
    } catch (e) {
      console.error("sair do modo quarto", e);
    } finally {
      set({ active: false, busy: false });
    }
  },

  toggle() { return state.active ? room.exit() : room.enter(); },

  setMonitor(key: string | null) { set({ monitor: key }); if (isDesktop()) backend.settingsSet(KEY.monitor, key).catch(() => {}); },
  setStartImmersive(v: boolean) { set({ startImmersive: v }); if (isDesktop()) backend.settingsSet(KEY.start, v).catch(() => {}); },
  /** Monitor onde a janela está agora (para mostrar na tela de configurações). */
  async currentKey(): Promise<string | null> {
    if (!isDesktop()) return null;
    const m = await currentMonitor();
    return m ? monitorKey(m) : null;
  },
};

export function useRoom(): RoomState {
  return useSyncExternalStore(room.subscribe, room.get);
}
