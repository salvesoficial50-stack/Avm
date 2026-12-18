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
import { approachWeights, dayWeights, DEFAULT_SCHEDULE, hourOf, ONE_HOT, type DayWeights, type Period, type Schedule } from "./daycycle";
import { solveFraming, type Pt, type Rect } from "./framing";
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

/** Ambiente: horários, modo (automático ou um período fixo) e interruptor da luz artificial. */
export interface EnvironmentState {
  mode: "auto" | Period;
  schedule: Schedule;
  lights: boolean;
}

export interface RoomRenderer {
  setPlayback(s: PlaybackVisualState): void;
  setEnvironment(e: EnvironmentState): void;
  /** Área da janela (px CSS, relativa à cena) que nenhuma interface cobre; null = tudo. */
  setFreeArea(r: Rect | null): void;
  /** força uma hora (depuração/capturas); null volta à hora real */
  setHourOverride(h: number | null): void;
  setRainOverride(r: number | null): void;
  renderOnce(): void;
  camera: THREE.PerspectiveCamera;
  dispose(): void;
}

export const CAMERA_HOME = { pos: new THREE.Vector3(-1.05, 1.4, 1.1), target: new THREE.Vector3(0.35, 0.7, -1.65) };
/** Escala da TV (uma CRT grande, ~27"): a tela precisa render o mínimo de 200 px do player sem aproximar demais. */
export const TV_SCALE = 1.55;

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
  tv.group.scale.setScalar(TV_SCALE);
  room.anchors.tv.add(tv.group);
  const tvLight = new THREE.Vector3();
  const fx = buildCityFx(city.buildings, city.nearTowers);
  scene.add(fx.group);
  // chuva: em parte das noites (sorteio estável por data), garoa ao anoitecer
  const rainyTonight = () => { const d = new Date(); const k = Math.sin(d.getFullYear() * 1.3 + d.getMonth() * 7.1 + d.getDate() * 3.7) * 43758.5453; return k - Math.floor(k) < 0.6; };

  let hourOverride: number | null = null;
  let rainOverride: number | null = null;
  let playback: PlaybackVisualState = { playing: false, progress: 0, mode: "off", thumbnailUrl: null };
  let env: EnvironmentState = { mode: "auto", schedule: DEFAULT_SCHEDULE, lights: true };
  let targetWeights: DayWeights = dayWeights(hourOf(new Date()), env.schedule);
  let weights: DayWeights = targetWeights;
  let lights = 1;
  let lastWeightsAt = 0;
  let snapEnv = true; // primeira aplicação sem transição

  // ---------- enquadramento: do quarto inteiro até perto da TV, só o necessário ----------
  room.group.updateMatrixWorld(true);
  const sc = tv.screenCorners();
  const screenCenter = sc[0].clone().add(sc[2]).multiplyScalar(0.5);
  const screenRight = sc[1].clone().sub(sc[0]).normalize();
  const screenUp = sc[0].clone().sub(sc[3]).normalize();
  const screenNormal = screenRight.clone().cross(screenUp).normalize();
  const CLOSE = {
    pos: screenCenter.clone().addScaledVector(screenNormal, 0.78).addScaledVector(screenRight, 0.3).addScaledVector(screenUp, 0.12),
    target: screenCenter.clone().addScaledVector(screenRight, 0.24).addScaledVector(screenUp, -0.03),
  };
  let free: Rect | null = null;
  let framingS = 0; // alvo calculado
  let camS = 0; // valor atual (anima até o alvo)
  let fits = true;
  let cssW = 1, cssH = 1;
  const ease = (s: number) => s * s * (3 - 2 * s);
  const poseAt = (s: number, out: { pos: THREE.Vector3; target: THREE.Vector3 }) => {
    const e = ease(s);
    out.pos.lerpVectors(CAMERA_HOME.pos, CLOSE.pos, e);
    out.target.lerpVectors(CAMERA_HOME.target, CLOSE.target, e);
    return out;
  };
  const freeRect = (): Rect => free ?? { x: 0, y: 0, w: host.clientWidth, h: host.clientHeight };
  /** Centro óptico deslocado para o meio da área livre (a cena "se afasta" do painel aberto). */
  const applyProjection = (cam: THREE.PerspectiveCamera) => {
    cam.updateProjectionMatrix();
    const f = freeRect();
    const dx = f.x + f.w / 2 - cssW / 2, dy = f.y + f.h / 2 - cssH / 2;
    const e = cam.projectionMatrix.elements;
    e[8] = -2 * dx / cssW;
    e[9] = 2 * dy / cssH;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  };
  const probe = new THREE.PerspectiveCamera();
  const pose = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  const projectCorners = (cam: THREE.Camera, corners: THREE.Vector3[]): Pt[] | null => {
    const out: Pt[] = [];
    for (const c of corners) {
      const v = c.clone().project(cam);
      if (v.z >= 1 || v.z <= -1) return null;
      out.push({ x: (v.x * 0.5 + 0.5) * cssW, y: (-v.y * 0.5 + 0.5) * cssH });
    }
    return out;
  };
  const solve = () => {
    probe.copy(camera);
    const corners = tv.screenCorners();
    const r = solveFraming((s) => {
      poseAt(s, pose);
      probe.position.copy(pose.pos);
      probe.lookAt(pose.target);
      probe.updateMatrixWorld();
      applyProjection(probe);
      return projectCorners(probe, corners);
    }, freeRect());
    framingS = r.s;
    fits = r.fits;
  };

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    pipe.resize(w, h);
    const dpr = window.devicePixelRatio || 1;
    cssW = (pipe.width * pipe.scale) / dpr;
    cssH = (pipe.height * pipe.scale) / dpr;
    camera.aspect = cssW / cssH;
    // janelas estreitas: abre o campo de visão para não perder a vitrola e a TV
    camera.fov = camera.aspect < 1 ? 78 : camera.aspect < 1.4 ? 68 : 62;
    applyProjection(camera);
    solve();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  camS = framingS;

  const timer = new THREE.Timer();
  let raf = 0;
  const frame = () => {
    timer.update();
    const t = timer.getElapsed();
    const dt = Math.min(0.1, timer.getDelta());
    globals.uTime.value = t;
    // hora real: recalculada a cada 10 s (as rampas duram dezenas de minutos); modo manual fixa o período
    if (t - lastWeightsAt > 10 || hourOverride !== null) {
      targetWeights = hourOverride !== null ? dayWeights(hourOverride, env.schedule)
        : env.mode === "auto" ? dayWeights(hourOf(new Date()), env.schedule) : ONE_HOT[env.mode];
      lastWeightsAt = t;
    }
    if (snapEnv || hourOverride !== null) { weights = targetWeights; lights = env.lights ? 1 : 0; snapEnv = false; }
    else {
      weights = approachWeights(weights, targetWeights, dt);
      lights += ((env.lights ? 1 : 0) - lights) * (1 - Math.exp(-dt / 0.35));
    }
    const pulse = playback.playing ? 0.5 + 0.5 * Math.sin(t * 2.1) : 0;
    applyLighting(weights, { sky: sky.uniforms, city, room }, pulse, lights);
    city.update(t, weights.night + weights.dusk * 0.6);
    const rain = (rainOverride ?? (rainyTonight() ? 1 : 0)) * (weights.night + weights.dusk * 0.5);
    fx.update(t, dt, weights.night + weights.dusk * 0.7, rain);
    for (const m of room.rainMaterials) m.uniforms.uOpacity.value = rain * 0.55;
    // enquadramento anima até o alvo; câmera quase parada com respiração lenta (menor perto da TV)
    camS += (framingS - camS) * (1 - Math.exp(-dt / 0.45));
    if (Math.abs(framingS - camS) < 1e-4) camS = framingS;
    poseAt(camS, pose);
    const sway = 1 - 0.85 * ease(camS);
    camera.position.copy(pose.pos).add(new THREE.Vector3(Math.sin(t * 0.11) * 0.025 * sway, Math.sin(t * 0.17) * 0.015 * sway, 0));
    camera.lookAt(pose.target.x + Math.sin(t * 0.07) * 0.04 * sway, pose.target.y, pose.target.z);
    turntable.update(dt, playback.playing, playback.progress);
    tv.update(t, playback.mode);
    // brilho da TV ilumina o quarto (slot 4 das luzes pontuais)
    const corners = tv.screenCorners();
    tvLight.copy(corners[0]).add(corners[2]).multiplyScalar(0.5);
    globals.uPointPos.value[4].copy(tvLight).add(new THREE.Vector3(0.15, 0.05, 0.35));
    globals.uPointColor.value[4].setRGB(0.55, 0.65, 0.9).multiplyScalar(tv.glow.value * 0.55);
    globals.uPointRange.value[4] = 2.2;
    pipe.render(scene, camera);
    // quadrilátero da tela da TV em pixels CSS, para o player oficial ficar exatamente sobre ela
    camera.updateMatrixWorld();
    const q = projectCorners(camera, corners);
    sceneBridge.set(q ? { quad: q, fits, settling: Math.abs(framingS - camS) > 0.002, free: freeRect() } : null);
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
    setEnvironment(e) {
      env = e;
      lastWeightsAt = -1e9; // recalcula já (a transição continua suave)
    },
    setFreeArea(r) {
      const same = r && free && Math.abs(r.x - free.x) < 0.5 && Math.abs(r.y - free.y) < 0.5 && Math.abs(r.w - free.w) < 0.5 && Math.abs(r.h - free.h) < 0.5;
      if (same || (!r && !free)) return;
      free = r;
      applyProjection(camera);
      solve();
    },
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
