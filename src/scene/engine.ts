/**
 * Motor da cena: monta quarto + cidade + céu, roda o ciclo de iluminação pela hora real
 * e renderiza tudo pelo pipeline PS1. Não conhece nada de música além do estado público de reprodução.
 */
import * as THREE from "three";
import { PS1Pipeline } from "./ps1/pipeline";
import { globals } from "./ps1/shared";
import { buildRoom } from "./world/room";
import { buildCity, buildSky } from "./world/city";
import { applyLighting } from "./lighting";
import { dayWeights, hourOf, type DayWeights } from "./daycycle";

export interface PlaybackVisualState {
  playing: boolean;
  /** 0..1 progresso da faixa */
  progress: number;
}

export interface RoomRenderer {
  setPlayback(s: PlaybackVisualState): void;
  /** força uma hora (depuração/capturas); null volta à hora real */
  setHourOverride(h: number | null): void;
  renderOnce(): void;
  camera: THREE.PerspectiveCamera;
  dispose(): void;
}

export const CAMERA_HOME = { pos: new THREE.Vector3(-1.55, 1.62, 1.85), target: new THREE.Vector3(0.95, 0.62, -1.45) };

export function createRoomRenderer(host: HTMLElement, opts: { autoLoop?: boolean } = {}): RoomRenderer {
  const canvas = document.createElement("canvas");
  host.appendChild(canvas);
  const pipe = new PS1Pipeline(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 9000);

  const sky = buildSky();
  const city = buildCity();
  const room = buildRoom();
  scene.add(sky.mesh, city.group, room.group);

  let hourOverride: number | null = null;
  let playback: PlaybackVisualState = { playing: false, progress: 0 };
  let weights: DayWeights = dayWeights(hourOf(new Date()));
  let lastWeightsAt = 0;

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    pipe.resize(w, h);
    camera.aspect = w / h;
    // janelas estreitas: abre o campo de visão para não perder a vitrola e a TV
    camera.fov = camera.aspect < 1 ? 78 : camera.aspect < 1.4 ? 68 : 62;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const clock = new THREE.Clock();
  let raf = 0;
  const frame = () => {
    const t = clock.getElapsedTime();
    globals.uTime.value = t;
    // hora real: recalculada a cada 10 s (a transição completa dura dezenas de minutos)
    if (t - lastWeightsAt > 10 || hourOverride !== null) {
      weights = dayWeights(hourOverride ?? hourOf(new Date()));
      lastWeightsAt = t;
    }
    const pulse = playback.playing ? 0.5 + 0.5 * Math.sin(t * 2.1) : 0;
    applyLighting(weights, { sky: sky.uniforms, city, room }, pulse);
    city.update(t, weights.night + weights.dusk * 0.6);
    // câmera quase parada: respiração lenta (o snapping de vértices dá o "tremido" PS1)
    camera.position.copy(CAMERA_HOME.pos).add(new THREE.Vector3(Math.sin(t * 0.11) * 0.025, Math.sin(t * 0.17) * 0.015, 0));
    camera.lookAt(CAMERA_HOME.target.x + Math.sin(t * 0.07) * 0.04, CAMERA_HOME.target.y, CAMERA_HOME.target.z);
    pipe.render(scene, camera);
  };
  const loop = () => { frame(); raf = requestAnimationFrame(loop); };
  if (opts.autoLoop !== false) loop();

  // economiza GPU quando a janela está oculta/minimizada
  const onVis = () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && opts.autoLoop !== false) loop();
  };
  document.addEventListener("visibilitychange", onVis);

  return {
    camera,
    setPlayback(s) { playback = s; },
    setHourOverride(h) { hourOverride = h; lastWeightsAt = -1e9; },
    renderOnce() { lastWeightsAt = -1e9; frame(); },
    dispose() {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
      ro.disconnect();
      pipe.dispose();
      canvas.remove();
    },
  };
}
