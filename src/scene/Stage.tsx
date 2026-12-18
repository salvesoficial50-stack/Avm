import { useEffect, useRef } from "react";
import { createRoomRenderer } from "./engine";
import { player } from "../player/youtube";
import { playback } from "../app/playback";
import { environment } from "../app/environment";
import { ui } from "../app/store";
import { room } from "../app/room";
import type { Rect } from "./framing";

/** Área da janela que nenhuma interface cobre (onde a TV e o player podem ficar). */
export function measureFreeArea(): Rect {
  const W = window.innerWidth, H = window.innerHeight;
  if (room.get().active) return { x: 0, y: 0, w: W, h: H };
  let x = 0, y = 0, bottom = H;
  const bar = document.querySelector(".player")?.getBoundingClientRect();
  if (bar && bar.height) bottom = Math.min(bottom, bar.top);
  const nav = document.querySelector(".nav")?.getBoundingClientRect();
  if (nav && nav.width) x = Math.max(x, nav.right);
  const panel = document.querySelector(".panel")?.getBoundingClientRect();
  if (panel && panel.width) {
    // painel de altura cheia empurra para a direita; painel no topo (janelas estreitas) empurra para baixo
    if (panel.bottom >= bottom - 2) x = Math.max(x, panel.right);
    else y = Math.max(y, panel.bottom);
  }
  return { x, y, w: Math.max(1, W - x), h: Math.max(1, bottom - y) };
}

/** Hospeda a cena 3D (uma só, nunca recriada) e repassa a ela o estado REAL do player e do ambiente. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = createRoomRenderer(host.current!);
    const sync = () => {
      const s = player.get();
      const cur = playback.get().current;
      const mode = !s.videoId ? "off" : s.phase === "playing" ? "playing" : s.phase === "error" ? "error" : s.phase === "paused" || s.phase === "ended" ? "paused" : "loading";
      r.setPlayback({
        playing: s.phase === "playing",
        progress: s.duration ? s.currentTime / s.duration : 0,
        mode,
        thumbnailUrl: s.videoId ? (cur?.thumbnailUrl ?? `https://i.ytimg.com/vi/${s.videoId}/mqdefault.jpg`) : null,
      });
    };
    const syncEnv = () => r.setEnvironment(environment.get());
    // área livre: medida logo após cada mudança de interface e, por segurança, a cada 300 ms
    let raf = 0;
    const measure = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => r.setFreeArea(measureFreeArea())); };
    const unsubs = [player.subscribe(sync), playback.subscribe(sync), environment.subscribe(syncEnv), ui.subscribe(measure), room.subscribe(measure)];
    window.addEventListener("resize", measure);
    const iv = window.setInterval(measure, 300);
    sync(); syncEnv(); measure();
    return () => { unsubs.forEach((u) => u()); window.removeEventListener("resize", measure); clearInterval(iv); cancelAnimationFrame(raf); r.dispose(); };
  }, []);
  return <div className="stage" ref={host} />;
}
