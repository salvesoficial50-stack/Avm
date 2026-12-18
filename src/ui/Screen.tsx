import { useEffect, useRef } from "react";
import { player, usePlayer } from "../player/youtube";
import { isDesktop, backend } from "../platform/backend";

/**
 * Tela do player do YouTube. Fica sempre visível, sem nada por cima e com pelo menos 200×200 px
 * (regras do YouTube). Enquanto a TV CRT da cena não existir, fica numa moldura própria no canto.
 */
export function Screen() {
  const host = useRef<HTMLDivElement>(null);
  const p = usePlayer();
  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    backend.settingsGet<number>("player.volume").catch(() => null).then((v) => {
      if (!cancelled) player.mount(host.current!, typeof v === "number" ? v : 70).catch((e) => console.error(e));
    });
    return () => { cancelled = true; player.unmount(); };
  }, []);
  return (
    <div className={`screen ${p.videoId ? "on" : ""}`} aria-label="Vídeo em reprodução">
      <div className="screen-frame">
        <div className="screen-video" ref={host} />
        {!p.videoId && <div className="screen-idle">sem sinal</div>}
      </div>
    </div>
  );
}
