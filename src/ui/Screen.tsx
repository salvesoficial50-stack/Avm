import { useEffect, useRef, useSyncExternalStore } from "react";
import { player, usePlayer } from "../player/youtube";
import { isDesktop, backend } from "../platform/backend";
import { sceneBridge } from "../scene/bridge";
import { useUi } from "../app/store";

/** Regras do YouTube: viewport do player com pelo menos 200×200 px, sem nada por cima. */
export const MIN_PLAYER_PX = 200;

/**
 * Tela do player oficial do YouTube. Quando a tela da CRT na cena é grande o bastante (≥ 200×200 px)
 * e nada da interface a cobre, o player fica exatamente sobre ela; senão, numa moldura própria no canto.
 */
export function Screen() {
  const host = useRef<HTMLDivElement>(null);
  const p = usePlayer();
  const ui = useUi();
  const tv = useSyncExternalStore(sceneBridge.subscribe, sceneBridge.get);
  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    backend.settingsGet<number>("player.volume").catch(() => null).then((v) => {
      if (!cancelled) player.mount(host.current!, typeof v === "number" ? v : 70).catch((e) => console.error(e));
    });
    return () => { cancelled = true; player.unmount(); };
  }, []);

  const css = getComputedStyle(document.documentElement);
  const navW = parseFloat(css.getPropertyValue("--nav-w")) || 56;
  const panelW = ui.panelOpen ? parseFloat(getComputedStyle(document.querySelector(".panel") ?? document.body).width) || 380 : 0;
  const playerH = parseFloat(css.getPropertyValue("--player-h")) || 76;
  const anchored = !!tv && tv.w >= MIN_PLAYER_PX && tv.h >= MIN_PLAYER_PX
    && tv.x > navW + panelW + 4 && tv.y > 0 && tv.y + tv.h < window.innerHeight - playerH && tv.x + tv.w < window.innerWidth;

  return (
    <div
      className={`screen ${anchored ? "anchored" : ""} ${p.videoId ? "on" : ""}`}
      style={anchored ? { left: tv!.x, top: tv!.y, width: tv!.w, height: tv!.h } : undefined}
      aria-label="Vídeo em reprodução"
    >
      <div className="screen-frame">
        <div className="screen-video" ref={host} />
        {!p.videoId && <div className="screen-idle">sem sinal</div>}
      </div>
    </div>
  );
}
