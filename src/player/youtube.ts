/**
 * Player oficial do YouTube (IFrame Player API). É o único meio de reprodução do AVM:
 * o vídeo fica sempre visível (mín. 200×200 px), sem sobreposições e sem separar áudio do vídeo,
 * conforme as regras da plataforma. Este módulo só expõe estado real e comandos.
 */
import { useSyncExternalStore } from "react";

export type PlayerPhase = "idle" | "loading" | "playing" | "paused" | "buffering" | "ended" | "error";

export interface PlayerState {
  ready: boolean;
  videoId: string | null;
  phase: PlayerPhase;
  currentTime: number;
  duration: number;
  volume: number;
  error: string | null;
}

/** Mensagens para os códigos de erro documentados do IFrame Player. */
export function playerErrorMessage(code: number): string {
  switch (code) {
    case 2: return "Identificador de vídeo inválido.";
    case 5: return "O player do YouTube não conseguiu reproduzir este vídeo.";
    case 100: return "Vídeo removido ou privado.";
    case 101:
    case 150: return "O dono do vídeo não permite reprodução fora do YouTube.";
    case 152: return "Este vídeo não pode ser reproduzido incorporado.";
    case 153: return "O YouTube recusou o player por falta de identificação do aplicativo (Referer).";
    default: return `Erro do player do YouTube (${code}).`;
  }
}

declare global {
  interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void; }
}

let api: Promise<any> | null = null;
function loadApi(): Promise<any> {
  if (api) return api;
  api = new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => reject(new Error("Não foi possível carregar o player do YouTube (sem conexão?)."));
    document.head.appendChild(s);
  });
  return api;
}

let state: PlayerState = { ready: false, videoId: null, phase: "idle", currentTime: 0, duration: 0, volume: 70, error: null };
const subs = new Set<() => void>();
const set = (p: Partial<PlayerState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

type Listener = { onEnded?: () => void; onError?: (msg: string, code: number) => void; onPlaying?: () => void };
let listener: Listener = {};
let yt: any = null;
let poll = 0;

export const player = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },
  on(l: Listener) { listener = l; },

  /** Cria o player dentro de `el` (o elemento posicionado sobre a tela da TV ou no painel). */
  async mount(el: HTMLElement, initialVolume = 70) {
    const YT = await loadApi();
    const div = document.createElement("div");
    el.appendChild(div);
    yt = new YT.Player(div, {
      width: "100%",
      height: "100%",
      playerVars: { playsinline: 1, rel: 0, origin: window.location.origin, enablejsapi: 1, iv_load_policy: 3, fs: 0 },
      events: {
        onReady: () => { yt.setVolume(initialVolume); set({ ready: true, volume: initialVolume }); },
        onStateChange: (e: any) => {
          const map: Record<number, PlayerPhase> = { [-1]: "loading", 0: "ended", 1: "playing", 2: "paused", 3: "buffering", 5: "loading" };
          const phase = map[e.data] ?? state.phase;
          set({ phase, duration: yt.getDuration?.() || state.duration });
          if (phase === "playing") listener.onPlaying?.();
          if (phase === "ended") listener.onEnded?.();
        },
        onError: (e: any) => {
          const msg = playerErrorMessage(e.data);
          set({ phase: "error", error: msg });
          listener.onError?.(msg, e.data);
        },
      },
    });
    clearInterval(poll);
    poll = window.setInterval(() => {
      if (!yt?.getCurrentTime) return;
      const t = yt.getCurrentTime() || 0;
      if (Math.abs(t - state.currentTime) > 0.2) set({ currentTime: t, duration: yt.getDuration() || state.duration });
    }, 500);
  },

  load(videoId: string) {
    set({ videoId, phase: "loading", currentTime: 0, duration: 0, error: null });
    yt?.loadVideoById(videoId);
  },
  play() { yt?.playVideo(); },
  pause() { yt?.pauseVideo(); },
  toggle() { state.phase === "playing" ? player.pause() : player.play(); },
  seek(sec: number) { yt?.seekTo(sec, true); set({ currentTime: sec }); },
  setVolume(v: number) { yt?.setVolume(v); set({ volume: v }); },
  unmount() { clearInterval(poll); yt?.destroy(); yt = null; set({ ready: false }); },
};

export function usePlayer(): PlayerState {
  return useSyncExternalStore(player.subscribe, player.get);
}
