/**
 * Uniforms globais compartilhados por todos os materiais PS1 (luz, neblina, resolução de snapping).
 * Um único objeto: alterar aqui afeta a cena inteira de forma consistente.
 */
import * as THREE from "three";

export const MAX_POINT_LIGHTS = 10;

export const globals = {
  uSnapRes: { value: new THREE.Vector2(320, 240) },
  uSunDir: { value: new THREE.Vector3(0.4, 0.6, -0.7).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.95, 0.85) },
  uSkyAmbient: { value: new THREE.Color(0.35, 0.4, 0.5) },
  uGroundAmbient: { value: new THREE.Color(0.12, 0.1, 0.1) },
  uInteriorAmbient: { value: new THREE.Color(0.08, 0.08, 0.1) },
  uFogColor: { value: new THREE.Color(0.4, 0.5, 0.6) },
  uFogNear: { value: 40 },
  uFogFar: { value: 2500 },
  uTime: { value: 0 },
  uNight: { value: 0 }, // 0 dia … 1 noite
  uPointPos: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new THREE.Vector3()) },
  uPointColor: { value: Array.from({ length: MAX_POINT_LIGHTS }, () => new THREE.Color(0, 0, 0)) },
  uPointRange: { value: new Array(MAX_POINT_LIGHTS).fill(1) },
  /** caixa do quarto (min, max) e faces de vidro, para a luz do sol entrar só pelas janelas */
  uRoomMin: { value: new THREE.Vector3(-2.6, 0, -2.1) },
  uRoomMax: { value: new THREE.Vector3(2.6, 2.9, 2.1) },
};

/** Funções GLSL comuns: snapping de vértice, iluminação Gouraud, máscara de janela, neblina. */
export const PS1_VERTEX_COMMON = /* glsl */ `
uniform vec2 uSnapRes;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uInteriorAmbient;
uniform float uFogNear;
uniform float uFogFar;
uniform vec3 uPointPos[${MAX_POINT_LIGHTS}];
uniform vec3 uPointColor[${MAX_POINT_LIGHTS}];
uniform float uPointRange[${MAX_POINT_LIGHTS}];
uniform vec3 uRoomMin;
uniform vec3 uRoomMax;

// "tremido" do PS1: o vértice é arredondado para a grade de pixels da resolução interna
vec4 ps1Snap(vec4 clip) {
  vec2 grid = uSnapRes * 0.5;
  vec2 ndc = clip.xy / clip.w;
  ndc = floor(ndc * grid + 0.5) / grid;
  return vec4(ndc * clip.w, clip.z, clip.w);
}

// O sol só ilumina o interior se o raio sai do quarto por uma face de vidro:
// parede da frente (z mínimo), parede direita (x máximo) e claraboia (teto, metade da frente).
float sunThroughGlass(vec3 p, vec3 d) {
  if (d.y < 0.0) return 0.0;
  vec3 inv = 1.0 / max(abs(d), vec3(1e-4)) * sign(d + 1e-6);
  vec3 tMax = max((uRoomMin - p) * inv, (uRoomMax - p) * inv);
  float t = min(min(tMax.x, tMax.y), tMax.z);
  vec3 hit = p + d * t;
  float eps = 0.02;
  if (abs(hit.z - uRoomMin.z) < eps && hit.y > 0.35) return 1.0;       // janela frontal (acima do parapeito)
  if (abs(hit.x - uRoomMax.x) < eps && hit.y > 0.35 && hit.z < 0.9) return 1.0; // janela lateral
  if (abs(hit.y - uRoomMax.y) < eps && hit.z < 0.2 && hit.x > -1.2) return 1.0; // claraboia
  return 0.0;
}

vec3 ps1Light(vec3 wp, vec3 n, float interior) {
  float hemi = n.y * 0.5 + 0.5;
  vec3 amb = mix(mix(uGroundAmbient, uSkyAmbient, hemi), uInteriorAmbient + uSkyAmbient * 0.25 * hemi, interior);
  float nd = max(dot(n, uSunDir), 0.0);
  float sunVis = interior > 0.5 ? sunThroughGlass(wp + n * 0.03, uSunDir) : 1.0;
  vec3 c = amb + uSunColor * nd * sunVis;
  for (int i = 0; i < ${MAX_POINT_LIGHTS}; i++) {
    vec3 L = uPointPos[i] - wp;
    float d = length(L);
    float att = clamp(1.0 - d / uPointRange[i], 0.0, 1.0);
    att *= att;
    float lam = max(dot(n, L / max(d, 1e-3)), 0.0) * 0.75 + 0.25; // wrap leve, típico de iluminação simples
    c += uPointColor[i] * att * lam;
  }
  return c;
}

float ps1Fog(float viewDepth) {
  return clamp((viewDepth - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
}
`;
