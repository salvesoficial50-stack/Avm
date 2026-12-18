/**
 * Atalhos de teclado (valem na interface normal e no Modo Quarto).
 * Ficam desligados enquanto se digita num campo. Não usam teclas globais do sistema.
 *
 *  Esc            sai do Modo Quarto
 *  F11 ou Q       entra/sai do Modo Quarto
 *  Espaço         pausa/continua
 *  → / ←          próxima / anterior
 *  ↑ / ↓          volume +5 / −5
 *  L              liga/desliga a luz artificial
 *  1 / 2 / 3 / 0  Dia / Anoitecer / Noite / automático
 */
import { player } from "../player/youtube";
import { playback } from "./playback";
import { room } from "./room";
import { environment } from "./environment";
import { backend, isDesktop } from "../platform/backend";

export const HOTKEYS: { keys: string; action: string }[] = [
  { keys: "Esc", action: "Sair do Modo Quarto" },
  { keys: "F11 ou Q", action: "Entrar/sair do Modo Quarto" },
  { keys: "Espaço", action: "Pausar/continuar" },
  { keys: "→ / ←", action: "Próxima / anterior" },
  { keys: "↑ / ↓", action: "Volume" },
  { keys: "L", action: "Luz do quarto" },
  { keys: "1 / 2 / 3", action: "Dia / Anoitecer / Noite" },
  { keys: "0", action: "Ambiente automático" },
];

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

let volSaveTimer = 0;
function nudgeVolume(d: number) {
  const v = Math.max(0, Math.min(100, player.get().volume + d));
  player.setVolume(v);
  clearTimeout(volSaveTimer);
  volSaveTimer = window.setTimeout(() => { if (isDesktop()) backend.settingsSet("player.volume", v).catch(() => {}); }, 400);
}

export function handleKey(e: KeyboardEvent): boolean {
  if (e.ctrlKey || e.altKey || e.metaKey) return false;
  if (typing(e.target)) return false;
  const p = player.get();
  switch (e.key) {
    case "Escape": if (room.get().active) { room.exit(); return true; } return false;
    case "F11": room.toggle(); return true;
    case "q": case "Q": room.toggle(); return true;
    case " ":
      if (!p.ready) return false;
      if (playback.get().current) player.toggle(); else playback.next(false);
      return true;
    case "ArrowRight": if (!p.ready) return false; playback.next(true); return true;
    case "ArrowLeft": if (!playback.get().current) return false; playback.prev(); return true;
    case "ArrowUp": if (!p.ready) return false; nudgeVolume(5); return true;
    case "ArrowDown": if (!p.ready) return false; nudgeVolume(-5); return true;
    case "l": case "L": environment.toggleLights(); return true;
    case "1": environment.setMode("day"); return true;
    case "2": environment.setMode("dusk"); return true;
    case "3": environment.setMode("night"); return true;
    case "0": environment.setMode("auto"); return true;
  }
  return false;
}

export function installHotkeys(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.repeat && !e.key.startsWith("Arrow")) return;
    if (handleKey(e)) e.preventDefault();
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
