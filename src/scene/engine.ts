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
import { buildTurntable } from "./world/turntable";
import { buildTv, type TvMode } from "./world/tv";
import { sceneBridge } from "./bridge";
import { buildCityFx } from "./world/cityfx";

export interface PlaybackVisualState {
  playing: boolean;
  /** 0..1 progresso da faixa */
  progress: number;
  mode: TvMode;
  thumbnailUrl: string | null;
}

export interface RoomRenderer {
  setPlayback(s: PlaybackVisualState): void;
  /** força uma hora (depuração/capturas); null volta à hora real */
  setHourOverride(h: number | null): void;
  setRainOverride(r: number | null): void;
  renderOnce(): void;
  camera: THREE.PerspectiveCamera;
  dispose(): void;
}

export const CAMERA_HOME = { pos: new THREE.Vector3(-1.05, 1.4, 1.1), target: new THREE.Vector3(0.35, 0.7, -1.65) };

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
  const turntable = buildTurntable();
  room.anchors.turntable.add(turntable.group);
  const tv = buildTv();
  room.anchors.tv.add(tv.group);
  const tvLight = new THREE.Vector3();
  const fx = buildCityFx(city.buildings, city.nearTowers);
  scene.add(fx.group);
  // chuva: em parte das noites (sorteio estável por data), garoa ao anoitecer
  const rainyTonight = () => { const d = new Date(); const k = Math.sin(d.getFullYear() * 1.3 + d.getMonth() * 7.1 + d.getDate() * 3.7) * 43758.5453; return k - Math.floor(k) < 0.6; };

  let hourOverride: number | null = null;
  let rainOverride: number | null = null;
  let playback: PlaybackVisualState = { playing: false, progress: 0, mode: "off", thumbnailUrl: null };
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

  const timer = new THREE.Timer();
  let raf = 0;
  const proj = new THREE.Vector3();
  const frame = () => {
    timer.update();
    const t = timer.getElapsed();
    const dt = Math.min(0.1, timer.getDelta());
    globals.uTime.value = t;
    // hora real: recalculada a cada 10 s (a transição completa dura dezenas de minutos)
    if (t - lastWeightsAt > 10 || hourOverride !== null) {
      weights = dayWeights(hourOverride ?? hourOf(new Date()));
      lastWeightsAt = t;
    }
    const pulse = playback.playing ? 0.5 + 0.5 * Math.sin(t * 2.1) : 0;
    applyLighting(weights, { sky: sky.uniforms, city, room }, pulse);
    city.update(t, weights.night + weights.dusk * 0.6);
    const rain = (rainOverride ?? (rainyTonight() ? 1 : 0)) * (weights.night + weights.dusk * 0.5);
    fx.update(t, dt, weights.night + weights.dusk * 0.7, rain);
    for (const m of room.rainMaterials) m.uniforms.uOpacity.value = rain * 0.55;
    // câmera quase parada: respiração lenta (o snapping de vértices dá o "tremido" PS1)
    camera.position.copy(CAMERA_HOME.pos).add(new THREE.Vector3(Math.sin(t * 0.11) * 0.025, Math.sin(t * 0.17) * 0.015, 0));
    camera.lookAt(CAMERA_HOME.target.x + Math.sin(t * 0.07) * 0.04, CAMERA_HOME.target.y, CAMERA_HOME.target.z);
    turntable.update(dt, playback.playing, playback.progress);
    tv.update(t, playback.mode);
    // brilho da TV ilumina o quarto (slot 4 das luzes pontuais)
    const corners = tv.screenCorners();
    tvLight.copy(corners[0]).add(corners[2]).multiplyScalar(0.5);
    globals.uPointPos.value[4].copy(tvLight).add(new THREE.Vector3(0.15, 0.05, 0.35));
    globals.uPointColor.value[4].setRGB(0.55, 0.65, 0.9).multiplyScalar(tv.glow.value * 0.55);
    globals.uPointRange.value[4] = 2.2;
    pipe.render(scene, camera);
    // retângulo da tela da TV em pixels CSS, para o player oficial poder ficar sobre ela
    camera.updateMatrixWorld();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of corners) {
      proj.copy(c).project(camera);
      const x = (proj.x * 0.5 + 0.5) * host.clientWidth, y = (-proj.y * 0.5 + 0.5) * host.clientHeight;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    sceneBridge.set(proj.z < 1 ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY } : null);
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
    setPlayback(s) { playback = s; tv.setThumbnail(s.thumbnailUrl); },
    setHourOverride(h) { hourOverride = h; lastWeightsAt = -1e9; },
    setRainOverride(v) { rainOverride = v; },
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
