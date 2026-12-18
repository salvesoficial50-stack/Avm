import { useEffect, useRef } from "react";
import { createRoomRenderer } from "./engine";
import { player } from "../player/youtube";
import { playback } from "../app/playback";

/** Hospeda a cena 3D e repassa a ela o estado REAL do player (tocando/pausado, progresso). */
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
    const u1 = player.subscribe(sync);
    const u2 = playback.subscribe(sync);
    sync();
    return () => { u1(); u2(); r.dispose(); };
  }, []);
  return <div className="stage" ref={host} />;
}
