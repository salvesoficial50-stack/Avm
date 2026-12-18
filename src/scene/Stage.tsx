import { useEffect, useRef } from "react";
import { createRoomRenderer } from "./engine";
import { player } from "../player/youtube";

/** Hospeda a cena 3D e repassa a ela o estado REAL do player (tocando/pausado, progresso). */
export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = createRoomRenderer(host.current!);
    const sync = () => {
      const s = player.get();
      r.setPlayback({ playing: s.phase === "playing", progress: s.duration ? s.currentTime / s.duration : 0 });
    };
    const unsub = player.subscribe(sync);
    sync();
    return () => { unsub(); r.dispose(); };
  }, []);
  return <div className="stage" ref={host} />;
}
