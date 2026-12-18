// Ferramenta de desenvolvimento: renderiza a cena em horários e estados fixos para capturas e testes visuais.
import { createRoomRenderer } from "../src/scene/engine";
import { CAMERA_HOME } from "../src/scene/engine";
import { sceneBridge } from "../src/scene/bridge";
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
// ambiente e área livre (para testar enquadramento e luz)
(window as any).env = (mode: "auto" | "day" | "dusk" | "night", lights: boolean) => r.setEnvironment({ mode, lights, schedule: { day: 7, dusk: 17.5, night: 19 } });
(window as any).free = (x: number, y: number, w: number, h: number) => r.setFreeArea({ x, y, w, h });
/** Captura com o contorno do quadrilátero onde o player do YouTube será encaixado (verde = cabe; vermelho = não). */
(window as any).shotQuad = (hour: number, frames = 30) => {
  r.setHourOverride(hour);
  r.setPlayback({ playing: true, progress: 0.3, mode: "playing", thumbnailUrl: null });
  for (let i = 0; i < frames; i++) r.renderOnce();
  const src = host.querySelector("canvas") as HTMLCanvasElement;
  const c = document.createElement("canvas");
  c.width = host.clientWidth; c.height = host.clientHeight;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0, src.width * (parseFloat(src.style.width) / src.width), src.height * (parseFloat(src.style.height) / src.height));
  const s = sceneBridge.get();
  if (s) {
    g.strokeStyle = s.fits ? "#00ff66" : "#ff2222"; g.lineWidth = 2;
    g.beginPath(); s.quad.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); g.stroke();
    g.strokeStyle = "#ffff00"; g.setLineDash([6, 4]); g.strokeRect(s.free.x, s.free.y, s.free.w, s.free.h);
    g.setLineDash([]); g.fillStyle = "#fff"; g.font = "14px monospace";
    const side = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y).toFixed(0);
    g.fillText(`tela ${side(s.quad[0], s.quad[1])}x${side(s.quad[0], s.quad[3])} fits=${s.fits}`, 10, c.height - 12);
  }
  return c.toDataURL("image/png");
};
(window as any).ready = true;
