// Ferramenta de desenvolvimento: renderiza a cena em horários fixos para capturas e testes visuais.
import { createRoomRenderer } from "../src/scene/engine";
const q = new URLSearchParams(location.search);
const host = document.getElementById("host")!;
host.style.width = `${q.get("w") ?? 1280}px`;
host.style.height = `${q.get("h") ?? 720}px`;
const r = createRoomRenderer(host, { autoLoop: false });
(window as any).shot = (hour: number) => {
  r.setHourOverride(hour);
  r.renderOnce();
  return (host.querySelector("canvas") as HTMLCanvasElement).toDataURL("image/png");
};
(window as any).ready = true;
