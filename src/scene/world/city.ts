/**
 * Cidade vertical vista de um andar muito alto. Quatro planos de profundidade:
 *  1. torres vizinhas (25–260 m), algumas mais altas que o nosso prédio, com letreiros verticais;
 *  2. massa urbana (260–1400 m);
 *  3. horizonte (1400–5000 m), dissolvido na neblina;
 *  4. céu (domo com gradiente, sol e lua).
 * Ruas lá embaixo com tráfego em movimento e luzes de aviação piscando no topo das torres.
 * Tudo procedural, com a mesma linguagem PS1 do interior.
 */
import * as THREE from "three";
import { ps1Material } from "../ps1/material";
import { globals, PS1_VERTEX_COMMON } from "../ps1/shared";
import { neonSignTexture } from "./textures";

/** O piso do quarto está a ~230 m de altura. */
export const STREET_Y = -230;

const cityUniforms = {
  uLit: { value: 0.1 }, // fração de janelas acesas
  uWindowGlow: { value: 0 }, // intensidade das janelas acesas
  uDayReflect: { value: new THREE.Color(0.55, 0.65, 0.75) },
};

const cityVertex = /* glsl */ `
${PS1_VERTEX_COMMON}
attribute vec3 aTint;
attribute float aSeed;
attribute float aStyle;
varying vec3 vLight;
varying float vFog;
varying vec3 vWp;
varying vec3 vN;
varying vec3 vTint;
varying float vSeed;
varying float vStyle;
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 wp = m * vec4(position, 1.0);
  vec3 n = normalize(mat3(m) * normal);
  vec4 vp = viewMatrix * wp;
  gl_Position = ps1Snap(projectionMatrix * vp);
  vLight = ps1Light(wp.xyz, n, 0.0);
  vFog = ps1Fog(-vp.z);
  vWp = wp.xyz; vN = n; vTint = aTint; vSeed = aSeed; vStyle = aStyle;
}`;

const cityFragment = /* glsl */ `
uniform vec3 uFogColor;
uniform float uLit;
uniform float uWindowGlow;
uniform vec3 uDayReflect;
uniform float uTime;
varying vec3 vLight;
varying float vFog;
varying vec3 vWp;
varying vec3 vN;
varying vec3 vTint;
varying float vSeed;
varying float vStyle;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 wall = vTint * vLight;
  vec3 c = wall;
  if (abs(vN.y) < 0.5) {
    float u = (abs(vN.x) > 0.5 ? vWp.z : vWp.x);
    vec2 cellSize = vStyle < 0.33 ? vec2(3.0, 3.6) : (vStyle < 0.66 ? vec2(1.6, 3.6) : vec2(6.0, 3.6));
    vec2 uv = vec2(u, vWp.y) / cellSize;
    vec2 cell = floor(uv);
    vec2 f = fract(uv);
    float isWin = vStyle < 0.66
      ? step(0.18, f.x) * step(f.x, 0.82) * step(0.28, f.y) * step(f.y, 0.86)
      : step(0.05, f.x) * step(f.x, 0.95) * step(0.35, f.y) * step(f.y, 0.8); // faixas contínuas
    float h = hash(cell + vSeed * 17.0);
    float lit = step(h, uLit) * isWin;
    vec3 warm = mix(vec3(1.0, 0.78, 0.45), vec3(0.75, 0.9, 1.0), step(0.6, hash(cell * 1.7 + vSeed)));
    vec3 dayGlass = uDayReflect * (0.55 + 0.25 * hash(cell + 3.1)) * vLight;
    c = mix(wall, dayGlass, isWin * 0.85);
    c = mix(c, warm * (0.6 + 0.4 * h), lit * uWindowGlow);
  }
  c = mix(c, uFogColor, vFog);
  gl_FragColor = vec4(c, 1.0);
}`;

function cityMaterial() {
  return new THREE.ShaderMaterial({ uniforms: { ...globals, ...cityUniforms }, vertexShader: cityVertex, fragmentShader: cityFragment });
}

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export interface Building { x: number; z: number; w: number; d: number; h: number }

export interface CityHandles {
  group: THREE.Group;
  buildings: Building[];
  nearTowers: Building[];
  uniforms: typeof cityUniforms;
  neonScale: { value: number };
  streetScale: { value: number };
  update(t: number, night: number): void;
}

export function buildCity(): CityHandles {
  const group = new THREE.Group();
  const r = rng(424242);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);

  type B = { x: number; z: number; w: number; d: number; h: number };
  const buildings: B[] = [];
  const nearTowers: B[] = [];
  const free = (x: number, z: number, w: number, d: number) =>
    buildings.every((b) => Math.abs(b.x - x) > (b.w + w) / 2 + 6 || Math.abs(b.z - z) > (b.d + d) / 2 + 6);

  // grade de quadras: ruas a cada 60 m
  const BLOCK = 60;
  const place = (minR: number, maxR: number, count: number, hMin: number, hMax: number, out?: B[]) => {
    let tries = 0, made = 0;
    while (made < count && tries++ < count * 30) {
      const ang = r() * Math.PI * 2;
      const rad = minR + Math.sqrt(r()) * (maxR - minR);
      let x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
      x = Math.round(x / BLOCK) * BLOCK + (r() - 0.5) * 20;
      z = Math.round(z / BLOCK) * BLOCK + (r() - 0.5) * 20;
      if (Math.hypot(x, z) < minR) continue;
      const w = 18 + r() * 26, d = 18 + r() * 26;
      if (!free(x, z, w, d)) continue;
      const h = hMin + Math.pow(r(), 1.6) * (hMax - hMin);
      const b = { x, z, w, d, h };
      buildings.push(b);
      out?.push(b);
      made++;
    }
  };
  // o nosso próprio prédio ocupa a origem (não colocar nada ali)
  buildings.push({ x: 0, z: 0, w: 30, d: 30, h: 240 });
  place(70, 320, 22, 110, 330, nearTowers);
  place(260, 1400, 420, 40, 300);
  place(1400, 5000, 520, 60, 420);
  buildings.shift();

  const mesh = new THREE.InstancedMesh(geo, cityMaterial(), buildings.length);
  const tint = new Float32Array(buildings.length * 3), seed = new Float32Array(buildings.length), style = new Float32Array(buildings.length);
  const mtx = new THREE.Matrix4();
  buildings.forEach((b, i) => {
    mtx.compose(new THREE.Vector3(b.x, STREET_Y, b.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3(b.w, b.h, b.d));
    mesh.setMatrixAt(i, mtx);
    const g = 0.22 + r() * 0.2;
    tint.set([g * (0.9 + r() * 0.1), g * (0.92 + r() * 0.1), g * (1 + r() * 0.15)], i * 3);
    seed[i] = r() * 100;
    style[i] = r();
  });
  geo.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  geo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
  geo.setAttribute("aStyle", new THREE.InstancedBufferAttribute(style, 1));
  mesh.frustumCulled = false;
  group.add(mesh);

  // telhados: caixas d'água/antenas nas torres vizinhas
  const roofMat = ps1Material({ color: 0x3a3c44, interior: false });
  for (const b of nearTowers) {
    const n = 1 + ((r() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const s = 3 + r() * 6;
      const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.8, s), roofMat);
      m.position.set(b.x + (r() - 0.5) * b.w * 0.6, STREET_Y + b.h + s * 0.4, b.z + (r() - 0.5) * b.d * 0.6);
      group.add(m);
    }
    if (r() < 0.6) {
      const ant = new THREE.Mesh(new THREE.BoxGeometry(0.6, 18 + r() * 25, 0.6), roofMat);
      ant.position.set(b.x, STREET_Y + b.h + 12, b.z);
      group.add(ant);
    }
  }

  // ---------- letreiros neon ----------
  const neonScale = { value: 0 };
  const colors = ["#ff2e88", "#1ee8ff", "#ff3b3b", "#c040ff", "#ffd23d", "#2bff9a", "#ff6a1f", "#4f7bff"];
  const signs: { mat: THREE.ShaderMaterial; own: { value: number }; phase: number; flicker: boolean }[] = [];
  // várias placas por torre vizinha + placas na massa urbana até ~900 m
  const mid = buildings.filter((b) => { const d = Math.hypot(b.x, b.z); return d > 260 && d < 900 && b.h > 70; });
  const signTargets = [...nearTowers.flatMap((b) => [b, b, b]), ...mid.slice(0, 140)];
  signTargets.forEach((b, i) => {
    const vertical = r() < 0.6;
    const col = colors[i % colors.length];
    const tex = neonSignTexture(300 + i, vertical, col);
    const own = { value: 0 };
    const mat = ps1Material({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveScale: own, interior: false, color: 0x333333 });
    const big = Math.hypot(b.x, b.z) > 260 ? 1.6 : 1;
    const sw = (vertical ? 7 + r() * 5 : 24 + r() * 20) * big, sh = vertical ? sw * 4 : sw / 4;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat);
    // face voltada para o nosso prédio
    const toUs = new THREE.Vector2(-b.x, -b.z);
    const faceX = Math.abs(toUs.x) > Math.abs(toUs.y);
    const y = STREET_Y + Math.max(sh / 2 + 10, Math.min(b.h - sh / 2 - 4, 40 + r() * (b.h - 40)));
    if (faceX) { p.position.set(b.x + Math.sign(toUs.x) * (b.w / 2 + 0.6), y, b.z + (r() - 0.5) * b.d * 0.5); p.rotation.y = Math.sign(toUs.x) * Math.PI / 2; }
    else { p.position.set(b.x + (r() - 0.5) * b.w * 0.5, y, b.z + Math.sign(toUs.y) * (b.d / 2 + 0.6)); p.rotation.y = toUs.y > 0 ? 0 : Math.PI; }
    group.add(p);
    signs.push({ mat, own, phase: r() * 10, flicker: r() < 0.2 });
  });
  // telões nas fachadas mais distantes (manchas de cor no horizonte)
  for (let i = 0; i < 260; i++) {
    const b = buildings[(r() * buildings.length) | 0];
    if (Math.hypot(b.x, b.z) < 260) continue;
    const col = new THREE.Color(colors[(r() * colors.length) | 0]);
    const mat = ps1Material({ color: 0x000000, emissive: col, emissiveScale: neonScale, interior: false });
    const s = 10 + r() * 20;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s * (0.4 + r())), mat);
    const ang = Math.atan2(-b.z, -b.x);
    p.position.set(b.x + Math.cos(ang) * (b.w / 2 + 1), STREET_Y + b.h * (0.4 + r() * 0.5), b.z + Math.sin(ang) * (b.d / 2 + 1));
    p.lookAt(0, p.position.y, 0);
    group.add(p);
  }

  // ---------- ruas e tráfego ----------
  const streetScale = { value: 0 };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000, 1, 1), ps1Material({ color: 0x1a1b20, interior: false }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = STREET_Y;
  group.add(ground);
  const streetMat = ps1Material({ color: 0x000000, emissive: 0xffb860, emissiveScale: streetScale, interior: false });
  const streets = new THREE.Group();
  for (let k = -16; k <= 16; k++) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2000), streetMat);
    a.rotation.x = -Math.PI / 2; a.position.set(k * BLOCK + BLOCK / 2, STREET_Y + 0.3, 0);
    const b = a.clone(); b.rotation.z = Math.PI / 2; b.position.set(0, STREET_Y + 0.3, k * BLOCK + BLOCK / 2);
    streets.add(a, b);
  }
  group.add(streets);

  // carros: pontos que andam pelas ruas (faróis brancos e lanternas vermelhas)
  const CARS = 700;
  const carPos = new Float32Array(CARS * 3), carCol = new Float32Array(CARS * 3);
  const cars = Array.from({ length: CARS }, () => ({ axis: r() < 0.5 ? 0 : 1, lane: (((r() * 32) | 0) - 16) * BLOCK + BLOCK / 2 + (r() < 0.5 ? -0.7 : 0.7), t: r() * 2000 - 1000, v: (r() < 0.5 ? -1 : 1) * (8 + r() * 10) }));
  cars.forEach((c, i) => { const red = c.v < 0; carCol.set(red ? [1, 0.15, 0.1] : [1, 0.95, 0.8], i * 3); });
  const carGeo = new THREE.BufferGeometry();
  carGeo.setAttribute("position", new THREE.BufferAttribute(carPos, 3));
  carGeo.setAttribute("color", new THREE.BufferAttribute(carCol, 3));
  const carMat = new THREE.PointsMaterial({ size: 1.6, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  const carPoints = new THREE.Points(carGeo, carMat);
  carPoints.frustumCulled = false;
  group.add(carPoints);

  // luzes de aviação no topo das torres
  const beaconGeo = new THREE.BufferGeometry();
  const tall = buildings.filter((b) => b.h > 200);
  beaconGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(tall.flatMap((b) => [b.x, STREET_Y + b.h + 2, b.z])), 3));
  const beaconMat = new THREE.PointsMaterial({ size: 2, color: 0xff2020, sizeAttenuation: false, transparent: true, depthWrite: false });
  group.add(new THREE.Points(beaconGeo, beaconMat));

  return {
    group,
    buildings,
    nearTowers,
    uniforms: cityUniforms,
    neonScale,
    streetScale,
    update(t: number, night: number) {
      for (const c of cars) {
        c.t += c.v * (1 / 60);
        if (c.t > 1000) c.t -= 2000; else if (c.t < -1000) c.t += 2000;
      }
      cars.forEach((c, i) => carPos.set(c.axis === 0 ? [c.lane, STREET_Y + 1, c.t] : [c.t, STREET_Y + 1, c.lane], i * 3));
      carGeo.attributes.position.needsUpdate = true;
      carMat.opacity = 0.25 + night * 0.75;
      beaconMat.opacity = (Math.sin(t * 2.2) > 0.6 ? 1 : 0.1) * (0.3 + night * 0.7);
      for (const s of signs) {
        let k = 1;
        if (s.flicker) k = Math.sin(t * 13 + s.phase) > -0.2 || Math.sin(t * 0.7 + s.phase) > 0 ? 1 : 0.15;
        (s.mat.uniforms.uColor.value as THREE.Color).setScalar(0.25 + (1 - night) * 0.3);
        s.own.value = neonScale.value * k;
      }
    },
  };
}

/** Domo do céu com gradiente, sol e lua. */
export function buildSky() {
  const uniforms = {
    uTop: { value: new THREE.Color(0.3, 0.5, 0.75) },
    uHorizon: { value: new THREE.Color(0.75, 0.82, 0.88) },
    uSunDirS: globals.uSunDir,
    uSunDisc: { value: new THREE.Color(1, 0.95, 0.8) },
    uMoon: { value: 0 },
    uSnapRes: globals.uSnapRes,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSunDirS; uniform vec3 uSunDisc; uniform float uMoon;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 1.6 + 0.1, 0.0, 1.0);
        vec3 c = mix(uHorizon, uTop, pow(h, 0.7));
        float s = dot(d, normalize(uSunDirS));
        c += uSunDisc * smoothstep(0.9975, 0.999, s);
        c += uSunDisc * 0.25 * pow(max(s, 0.0), 24.0);
        vec3 moonDir = normalize(vec3(-0.5, 0.35, -0.8));
        c += vec3(0.85, 0.9, 1.0) * uMoon * smoothstep(0.9985, 0.9992, dot(d, moonDir));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(5500, 24, 12), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}
