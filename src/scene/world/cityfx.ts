/**
 * Camada cyberpunk da cidade: contornos de neon nos prédios, hologramas gigantes animados,
 * veículos voadores, holofotes varrendo o céu e chuva. Tudo ligado ao ciclo do dia
 * (mais forte ao anoitecer e à noite) e renderizado pelo mesmo pipeline PS1.
 */
import * as THREE from "three";
import { ps1Material } from "../ps1/material";
import { globals } from "../ps1/shared";
import { STREET_Y, type Building } from "./city";

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const NEON = [0xff2e88, 0x1ee8ff, 0xc040ff, 0xff3b3b, 0x2bff9a, 0xffd23d];

/** Holograma: plano aditivo com padrão animado (anel, colunas de glifos, varredura, interferência). */
function hologramMaterial(color: THREE.Color, kind: number, intensity: { value: number }) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: globals.uTime, uColor: { value: color }, uKind: { value: kind }, uI: intensity, uFogColor: globals.uFogColor },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform vec2 uSnapRes; varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; uniform float uKind; uniform float uI;
      varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv;
        float a = 0.0;
        if (uKind < 0.5) {               // rosto/círculo pulsante com anéis
          vec2 c = uv - 0.5; float r = length(c * vec2(1.0, 1.3));
          a = smoothstep(0.32, 0.30, r) * 0.35 + step(abs(fract(r * 8.0 - uTime * 0.6) - 0.5), 0.06) * step(r, 0.45);
          a += step(abs(c.y + 0.05), 0.02) * step(abs(c.x), 0.12) * 1.5;
        } else if (uKind < 1.5) {        // colunas de glifos caindo
          float col = floor(uv.x * 14.0);
          float y = fract(uv.y * 1.0 + uTime * (0.15 + h(vec2(col, 1.0)) * 0.3));
          vec2 cell = vec2(col, floor(y * 22.0));
          a = step(0.55, h(cell + floor(uTime * 4.0))) * step(fract(uv.x * 14.0), 0.7) * step(fract(y * 22.0), 0.75);
          a *= 0.4 + y;
        } else {                         // barras de anúncio com varredura
          a = step(0.5, fract(uv.y * 6.0 + uTime * 0.2)) * 0.25 + step(abs(fract(uv.x - uTime * 0.25) - 0.5), 0.03) * 1.2;
          a += step(abs(uv.y - 0.5), 0.12) * step(0.4, h(vec2(floor(uv.x * 20.0), floor(uTime * 2.0)))) * 0.8;
        }
        float edge = step(uv.x, 0.02) + step(0.98, uv.x) + step(uv.y, 0.02) + step(0.98, uv.y);
        a += edge * 0.6;
        float glitch = step(0.97, h(vec2(floor(uTime * 8.0), floor(uv.y * 30.0))));
        float scan = 0.65 + 0.35 * step(0.5, fract(gl_FragCoord.y * 0.5));
        gl_FragColor = vec4(uColor * a * scan * uI * (1.0 - glitch * 0.8), 1.0);
      }`,
  });
}

export interface CityFx {
  group: THREE.Group;
  update(t: number, dt: number, night: number, rain: number): void;
}

export function buildCityFx(buildings: Building[], nearTowers: Building[]): CityFx {
  const group = new THREE.Group();
  const r = rng(777);

  // ---------- contornos de neon nas quinas e coroas dos prédios ----------
  const edgeColor = { value: 0 };
  const edgeMat = ps1Material({ unlit: true, interior: false, color: 0xffffff });
  const edges: THREE.Matrix4[] = [];
  const edgeCols: THREE.Color[] = [];
  const pick = buildings.filter((b) => Math.hypot(b.x, b.z) < 1600 && r() < 0.35);
  const m4 = new THREE.Matrix4();
  for (const b of pick) {
    const c = new THREE.Color(NEON[(r() * NEON.length) | 0]);
    const th = Math.max(0.5, Math.hypot(b.x, b.z) / 400);
    // coroa (anel no topo) e uma faixa a 2/3 da altura
    for (const yy of [b.h - 1, r() < 0.5 ? b.h * 0.66 : -1]) {
      if (yy < 0) continue;
      for (const [ox, oz, sx, sz] of [[0, b.d / 2, b.w, th], [0, -b.d / 2, b.w, th], [b.w / 2, 0, th, b.d], [-b.w / 2, 0, th, b.d]]) {
        edges.push(m4.clone().compose(new THREE.Vector3(b.x + ox, STREET_Y + yy, b.z + oz), new THREE.Quaternion(), new THREE.Vector3(sx + th, th, sz + th)));
        edgeCols.push(c);
      }
    }
    // quinas verticais
    if (r() < 0.5) for (const [ox, oz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      edges.push(m4.clone().compose(new THREE.Vector3(b.x + (ox * b.w) / 2, STREET_Y + b.h / 2, b.z + (oz * b.d) / 2), new THREE.Quaternion(), new THREE.Vector3(th, b.h, th)));
      edgeCols.push(c);
    }
  }
  const edgeMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), edgeMat, edges.length);
  edges.forEach((mm, i) => { edgeMesh.setMatrixAt(i, mm); edgeMesh.setColorAt(i, edgeCols[i]); });
  edgeMesh.frustumCulled = false;
  group.add(edgeMesh);

  // ---------- hologramas gigantes ----------
  const holoI = { value: 0 };
  const holos: THREE.Mesh[] = [];
  const holoSpots = [...nearTowers].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(2, 9);
  holoSpots.forEach((b, i) => {
    const size = 30 + r() * 40;
    const mat = hologramMaterial(new THREE.Color(NEON[i % NEON.length]), i % 3, holoI);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size * (i % 3 === 2 ? 0.5 : 1.2)), mat);
    const dir = new THREE.Vector2(-b.x, -b.z).normalize();
    p.position.set(b.x + dir.x * (Math.max(b.w, b.d) / 2 + 12), STREET_Y + b.h * (0.55 + r() * 0.35), b.z + dir.y * (Math.max(b.w, b.d) / 2 + 12));
    p.lookAt(0, p.position.y, 0);
    group.add(p);
    holos.push(p);
  });

  // ---------- veículos voadores (rotas em loop, na altura do quarto) ----------
  const FLY = 90;
  const flyPos = new Float32Array(FLY * 3), flyCol = new Float32Array(FLY * 3);
  const flyers = Array.from({ length: FLY }, (_, i) => ({
    radius: 120 + r() * 900, y: -60 + r() * 140, speed: (r() < 0.5 ? -1 : 1) * (0.02 + r() * 0.05), a: r() * Math.PI * 2, wob: r() * 10,
    col: i % 5 === 0 ? [1, 0.2, 0.25] : i % 3 === 0 ? [0.3, 0.95, 1] : [1, 0.95, 0.85],
  }));
  flyers.forEach((f, i) => flyCol.set(f.col, i * 3));
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute("position", new THREE.BufferAttribute(flyPos, 3));
  flyGeo.setAttribute("color", new THREE.BufferAttribute(flyCol, 3));
  const flyMat = new THREE.PointsMaterial({ size: 2, vertexColors: true, sizeAttenuation: false, transparent: true, depthWrite: false });
  const flyPts = new THREE.Points(flyGeo, flyMat);
  flyPts.frustumCulled = false;
  group.add(flyPts);

  // ---------- holofotes varrendo o céu ----------
  const beamI = { value: 0 };
  const beams: { mesh: THREE.Mesh; phase: number; speed: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.ConeGeometry(28, 900, 8, 1, true);
    g.translate(0, -450, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uI: beamI, uColor: { value: new THREE.Color(i % 2 ? 0x9fd8ff : 0xff9fe0) } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `varying float vY; void main(){ vY = -position.y / 900.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uI; uniform vec3 uColor; varying float vY; void main(){ gl_FragColor = vec4(uColor * (1.0 - vY) * 0.10 * uI, 1.0); }`,
    });
    const mesh = new THREE.Mesh(g, mat);
    const ang = -Math.PI / 2 + (r() - 0.5) * 1.6;
    mesh.position.set(Math.cos(ang) * (700 + r() * 900), STREET_Y, Math.sin(ang) * (700 + r() * 900));
    group.add(mesh);
    beams.push({ mesh, phase: r() * 10, speed: 0.15 + r() * 0.2 });
  }

  // ---------- chuva do lado de fora da janela ----------
  const RAIN = 1400;
  const rainGeo = new THREE.BufferGeometry();
  const rp = new Float32Array(RAIN * 6);
  const seeds = new Float32Array(RAIN * 2);
  for (let i = 0; i < RAIN; i++) {
    // faixa em frente à janela frontal e faixa ao lado da janela lateral (nunca dentro do quarto)
    const side = r() < 0.3;
    const x = side ? 3.0 + r() * 14 : -14 + r() * 32;
    const z = side ? -2.4 + r() * 6 : -26 + r() * 23.4;
    const y = r();
    rp.set([x, y, z, x - 0.04, y, z], i * 6);
    seeds.set([r(), r()], i * 2);
  }
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rp, 3));
  const rainAttr = new Float32Array(RAIN * 2);
  for (let i = 0; i < RAIN; i++) { rainAttr[i * 2] = 0; rainAttr[i * 2 + 1] = 1; }
  rainGeo.setAttribute("aEnd", new THREE.BufferAttribute(rainAttr, 1));
  const rainI = { value: 0 };
  const rainMat = new THREE.ShaderMaterial({
    uniforms: { uTime: globals.uTime, uI: rainI },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aEnd; uniform float uTime; varying float vA;
      void main(){
        vec3 p = position;
        float fall = fract(p.y - uTime * 0.9 + p.x * 0.13);
        p.y = mix(6.0, -6.0, fall) + aEnd * 0.55;
        p.x += aEnd * 0.05;
        vA = 1.0 - aEnd * 0.7;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform float uI; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.55, 0.65, 0.85) * 0.35 * vA * uI, 1.0); }`,
  });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  group.add(rain);

  return {
    group,
    update(t, dt, night, rainLevel) {
      edgeMat.uniforms.uColor.value.setScalar(0.25 + night * 0.95);
      void edgeColor;
      holoI.value = 0.35 + night * 0.9;
      for (const [i, h] of holos.entries()) h.position.y += Math.sin(t * 0.5 + i) * 0.02;
      for (let i = 0; i < FLY; i++) {
        const f = flyers[i];
        f.a += f.speed * dt * (300 / f.radius) * 6;
        flyPos.set([Math.cos(f.a) * f.radius, f.y + Math.sin(t * 0.3 + f.wob) * 4, Math.sin(f.a) * f.radius], i * 3);
      }
      flyGeo.attributes.position.needsUpdate = true;
      flyMat.opacity = 0.35 + night * 0.65;
      beamI.value = Math.max(0, night - 0.2) * 1.25;
      for (const b of beams) b.mesh.rotation.set(Math.sin(t * b.speed + b.phase) * 0.35, 0, Math.cos(t * b.speed * 0.7 + b.phase) * 0.35);
      rainI.value = rainLevel;
    },
  };
}
