/**
 * Material PS1: geometria com vertex snapping, iluminação por vértice (Gouraud), textura com
 * mapeamento afim (sem correção de perspectiva), filtro nearest e neblina por vértice.
 */
import * as THREE from "three";
import { globals, PS1_VERTEX_COMMON } from "./shared";

export interface PS1Options {
  map?: THREE.Texture | null;
  color?: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveMap?: THREE.Texture | null;
  /** fator externo da emissão (ex. letreiros acendem à noite) */
  emissiveScale?: { value: number };
  interior?: boolean;
  transparent?: boolean;
  opacity?: number;
  additive?: boolean;
  doubleSide?: boolean;
  unlit?: boolean;
  fog?: boolean;
  alphaTest?: number;
  vertexColors?: boolean;
  /** 1 = afim puro (PS1), 0 = perspectiva correta */
  affine?: number;
  /** rolagem de UV (ex. chuva no vidro) */
  uvScroll?: THREE.Vector2;
}

const vertex = /* glsl */ `
${PS1_VERTEX_COMMON}
uniform float uInterior;
uniform float uUnlit;
uniform float uAffine;
uniform vec2 uUvScroll;
uniform float uTime;
varying vec3 vLight;
varying vec2 vUvAffine;
varying vec2 vUvPersp;
varying float vW;
varying float vFog;
varying vec3 vVColor;

void main() {
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
    m = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = m * vec4(position, 1.0);
  vec3 n = normalize(mat3(m) * normal);
  vec4 vp = viewMatrix * wp;
  vec4 clip = ps1Snap(projectionMatrix * vp);
  gl_Position = clip;
  vec2 uvs = uv + uUvScroll * uTime;
  vUvAffine = uvs * clip.w;
  vUvPersp = uvs;
  vW = clip.w;
  vLight = uUnlit > 0.5 ? vec3(1.0) : ps1Light(wp.xyz, n, uInterior);
  vFog = ps1Fog(-vp.z);
  vVColor = vec3(1.0);
  #ifdef USE_COLOR
    vVColor = color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vVColor *= instanceColor;
  #endif
}
`;

const fragment = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec3 uColor;
uniform vec3 uEmissive;
uniform sampler2D uEmissiveMap;
uniform float uHasEmissiveMap;
uniform float uEmissiveScale;
uniform float uOpacity;
uniform float uFogOn;
uniform float uAffine;
uniform float uAlphaTest;
uniform vec3 uFogColor;
varying vec3 vLight;
varying vec2 vUvAffine;
varying vec2 vUvPersp;
varying float vW;
varying float vFog;
varying vec3 vVColor;

void main() {
  vec2 uv = mix(vUvPersp, vUvAffine / vW, uAffine);
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, uv) : vec4(1.0);
  if (tex.a < uAlphaTest) discard;
  vec3 base = tex.rgb * uColor * vVColor;
  vec3 c = base * vLight;
  vec3 em = uEmissive * uEmissiveScale;
  if (uHasEmissiveMap > 0.5) em *= texture2D(uEmissiveMap, uv).rgb;
  c += em;
  if (uFogOn > 0.5) c = mix(c, uFogColor, vFog);
  gl_FragColor = vec4(c, tex.a * uOpacity);
}
`;

export function ps1Material(o: PS1Options = {}): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...globals,
      uMap: { value: o.map ?? null },
      uHasMap: { value: o.map ? 1 : 0 },
      uColor: { value: new THREE.Color(o.color ?? 0xffffff) },
      uEmissive: { value: new THREE.Color(o.emissive ?? 0x000000) },
      uEmissiveMap: { value: o.emissiveMap ?? null },
      uHasEmissiveMap: { value: o.emissiveMap ? 1 : 0 },
      uEmissiveScale: o.emissiveScale ?? { value: 1 },
      uOpacity: { value: o.opacity ?? 1 },
      uInterior: { value: o.interior === false ? 0 : 1 },
      uUnlit: { value: o.unlit ? 1 : 0 },
      uFogOn: { value: o.fog === false ? 0 : 1 },
      uAffine: { value: o.affine ?? 1 },
      uAlphaTest: { value: o.alphaTest ?? 0 },
      uUvScroll: { value: o.uvScroll ?? new THREE.Vector2() },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: !!o.transparent,
    depthWrite: !o.transparent,
    side: o.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexColors: !!o.vertexColors,
  });
  return mat;
}

/** Texturas no estilo da época: nearest, sem mipmaps. */
export function ps1Texture(t: THREE.Texture, repeat = true): THREE.Texture {
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
