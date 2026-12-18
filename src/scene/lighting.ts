/**
 * Estados de iluminação (Dia, Início do anoitecer, Noite) e mistura entre eles.
 * A mudança afeta céu, neblina, sol, cidade (janelas, letreiros, ruas) e interior (luminária, LEDs, luz da cidade).
 */
import * as THREE from "three";
import { globals } from "./ps1/shared";
import type { DayWeights } from "./daycycle";

interface Preset {
  skyTop: number; skyHorizon: number; fog: number; fogNear: number; fogFar: number;
  sunDir: [number, number, number]; sunColor: number; sunIntensity: number;
  skyAmbient: number; groundAmbient: number; interiorAmbient: number;
  cityLit: number; windowGlow: number; neon: number; streets: number; dayReflect: number;
  lamp: number; led: number; cityFill: number; glassOpacity: number; moon: number;
}

export const PRESETS: Record<keyof DayWeights, Preset> = {
  day: {
    skyTop: 0x5d86b0, skyHorizon: 0xb9c6cf, fog: 0xa7b4bd, fogNear: 60, fogFar: 3800,
    sunDir: [0.45, 0.62, -0.64], sunColor: 0xfff1dc, sunIntensity: 0.95,
    skyAmbient: 0x7d8896, groundAmbient: 0x3a3634, interiorAmbient: 0x30343c,
    cityLit: 0.06, windowGlow: 0.3, neon: 0.55, streets: 0.1, dayReflect: 0x8fa3b4,
    lamp: 0, led: 0.5, cityFill: 0.25, glassOpacity: 0.1, moon: 0,
  },
  dusk: {
    skyTop: 0x241c4f, skyHorizon: 0xe0637a, fog: 0x6a4a78, fogNear: 50, fogFar: 2400,
    sunDir: [0.8, 0.12, -0.58], sunColor: 0xff9a5a, sunIntensity: 0.75,
    skyAmbient: 0x5a5470, groundAmbient: 0x2a2026, interiorAmbient: 0x2a2632,
    cityLit: 0.38, windowGlow: 0.9, neon: 1.1, streets: 0.7, dayReflect: 0x806878,
    lamp: 0.7, led: 0.8, cityFill: 0.45, glassOpacity: 0.12, moon: 0.2,
  },
  night: {
    skyTop: 0x080816, skyHorizon: 0x3b1846, fog: 0x1f1530, fogNear: 30, fogFar: 1800,
    sunDir: [-0.3, 0.5, -0.8], sunColor: 0x1a2236, sunIntensity: 0.35,
    skyAmbient: 0x1b2433, groundAmbient: 0x0b0a10, interiorAmbient: 0x1d1d28,
    cityLit: 0.6, windowGlow: 1, neon: 1.5, streets: 1, dayReflect: 0x1c2430,
    lamp: 1, led: 1, cityFill: 0.7, glassOpacity: 0.16, moon: 1,
  },
};

const tmp = new THREE.Color();
const mixColor = (w: DayWeights, key: keyof Preset, out: THREE.Color) => {
  out.setRGB(0, 0, 0);
  for (const k of ["day", "dusk", "night"] as const) {
    tmp.setHex(PRESETS[k][key] as number);
    out.r += tmp.r * w[k]; out.g += tmp.g * w[k]; out.b += tmp.b * w[k];
  }
  return out;
};
const mixNum = (w: DayWeights, key: keyof Preset) => (["day", "dusk", "night"] as const).reduce((s, k) => s + (PRESETS[k][key] as number) * w[k], 0);

export interface LightTargets {
  sky: { uTop: { value: THREE.Color }; uHorizon: { value: THREE.Color }; uSunDisc: { value: THREE.Color }; uMoon: { value: number } };
  city: { uniforms: { uLit: { value: number }; uWindowGlow: { value: number }; uDayReflect: { value: THREE.Color } }; neonScale: { value: number }; streetScale: { value: number } };
  room: {
    lights: { lamp: THREE.Vector3; benchGlow: THREE.Vector3; cityFill: THREE.Vector3; cityFill2: THREE.Vector3; neon: THREE.Vector3; strip: THREE.Vector3 };
    glassMaterials: THREE.ShaderMaterial[];
    neonEmissive: { value: number };
    lampEmissive: { value: number };
    ledEmissive: { value: number };
  };
}

const sunDir = new THREE.Vector3();

/**
 * Aplica a mistura dos três estados. `pulse` (0..1) é a reação discreta à música (só quando tocando).
 * `lights` (0..1) é o interruptor da iluminação ARTIFICIAL do quarto (luminária, neon interno, fita de LED,
 * brilho da bancada). Céu, sol, cidade e a luz que entra pela janela seguem só o horário.
 */
export function applyLighting(w: DayWeights, t: LightTargets, pulse = 0, lights = 1) {
  mixColor(w, "skyTop", t.sky.uTop.value);
  mixColor(w, "skyHorizon", t.sky.uHorizon.value);
  mixColor(w, "sunColor", t.sky.uSunDisc.value).multiplyScalar(w.day + w.dusk * 1.2);
  t.sky.uMoon.value = mixNum(w, "moon");
  mixColor(w, "fog", globals.uFogColor.value);
  globals.uFogNear.value = mixNum(w, "fogNear");
  globals.uFogFar.value = mixNum(w, "fogFar");
  sunDir.set(0, 0, 0);
  for (const k of ["day", "dusk", "night"] as const) sunDir.addScaledVector(new THREE.Vector3(...PRESETS[k].sunDir), w[k]);
  globals.uSunDir.value.copy(sunDir.normalize());
  mixColor(w, "sunColor", globals.uSunColor.value).multiplyScalar(mixNum(w, "sunIntensity"));
  mixColor(w, "skyAmbient", globals.uSkyAmbient.value);
  mixColor(w, "groundAmbient", globals.uGroundAmbient.value);
  // parte do ambiente interno é luz rebatida das lâmpadas: some quando elas apagam (mais perceptível à noite)
  mixColor(w, "interiorAmbient", globals.uInteriorAmbient.value).multiplyScalar(1 - 0.55 * (1 - lights) * (w.night + w.dusk * 0.7));
  globals.uNight.value = w.night + w.dusk * 0.5;

  t.city.uniforms.uLit.value = mixNum(w, "cityLit");
  t.city.uniforms.uWindowGlow.value = mixNum(w, "windowGlow");
  mixColor(w, "dayReflect", t.city.uniforms.uDayReflect.value);
  t.city.neonScale.value = mixNum(w, "neon");
  t.city.streetScale.value = mixNum(w, "streets");

  // luminária: ligada pelo interruptor, independente do horário (de dia rende menos por causa do sol)
  const lamp = lights * (0.55 + 0.45 * mixNum(w, "lamp"));
  t.room.lampEmissive.value = 0.12 + lamp * 1.0;
  t.room.ledEmissive.value = 0.06 + lights * mixNum(w, "led");
  for (const g of t.room.glassMaterials) g.uniforms.uOpacity.value = mixNum(w, "glassOpacity");
  const fill = mixNum(w, "cityFill");

  // luzes pontuais do quarto (posição, cor, alcance)
  const P = globals.uPointPos.value, C = globals.uPointColor.value, R = globals.uPointRange.value;
  const set = (i: number, p: THREE.Vector3, hex: number, k: number, range: number) => { P[i].copy(p); C[i].setHex(hex).multiplyScalar(k); R[i] = range; };
  set(0, t.room.lights.lamp, 0xffa04a, lamp * 1.6, 4.6); // luminária âmbar: principal luz da noite
  set(1, t.room.lights.benchGlow, 0xff5a3a, 0.12 * t.room.ledEmissive.value + pulse * 0.1, 1.4); // equipamentos
  set(2, t.room.lights.cityFill, 0x6f9fd0, fill * 0.55, 4.2); // luz fria da cidade entrando pela janela
  set(3, t.room.lights.cityFill2, 0xd04090, fill * 0.55 * (w.night + w.dusk), 3.8); // reflexo dos letreiros
  const neonK = lights * (0.45 + 0.55 * (w.night + w.dusk));
  t.room.neonEmissive.value = 0.07 + neonK; // tubos apagados ainda aparecem, escuros
  for (let i = 4; i < C.length; i++) C[i].setRGB(0, 0, 0);
  set(5, t.room.lights.neon, 0xff2e88, 0.75 * neonK, 2.6); // neon rosa interno
  set(6, t.room.lights.strip, 0x1ee8ff, 0.35 * neonK, 2.2); // fita de LED ciano
}
