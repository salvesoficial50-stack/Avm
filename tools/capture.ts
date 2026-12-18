// Ferramenta de desenvolvimento: renderiza a cena em horários e estados fixos para capturas e testes visuais.
import { createRoomRenderer } from "../src/scene/engine";
import { CAMERA_HOME } from "../src/scene/engine";
const q = new URLSearchParams(location.search);
const host = document.getElementById("host")!;
host.style.width = `${q.get("w") ?? 1280}px`;
host.style.height = `${q.get("h") ?? 720}px`;
const r = createRoomRenderer(host, { autoLoop: false });
(window as any).shot = (hour: number, playing = false, progress = 0, frames = 1, rain: number | null = null) => {
  r.setHourOverride(hour);
  r.setRainOverride(rain);
  r.setPlayback({ playing, progress, mode: playing ? "playing" : progress > 0 ? "paused" : "off", thumbnailUrl: null });
  for (let i = 0; i < frames; i++) r.renderOnce();
  return (host.querySelector("canvas") as HTMLCanvasElement).toDataURL("image/png");
};
(window as any).closeup = (what: "turntable" | "tv") => {
  const t = what === "turntable" ? { p: [0.15, 1.05, -0.2], l: [0.6, 0.65, -1.0] } : { p: [-0.6, 0.95, -0.85], l: [-0.72, 0.8, -1.74] };
  CAMERA_HOME.pos.set(t.p[0], t.p[1], t.p[2]);
  CAMERA_HOME.target.set(t.l[0], t.l[1], t.l[2]);
};
(window as any).ready = true;
