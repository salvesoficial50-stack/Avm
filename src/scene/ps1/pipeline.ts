/**
 * Pipeline gráfico PS1 do AVM — sempre ativo, sem opção de desligar.
 *
 * 1. A cena é renderizada num alvo de baixa resolução (altura ~240 px), com escala inteira em
 *    relação à janela para que cada "pixel PS1" tenha o mesmo tamanho na tela.
 * 2. Os materiais (material.ts) já fazem vertex snapping nessa grade, texturas afins e luz por vértice.
 * 3. Passo final: cor quantizada em 15 bits (5-5-5) com dithering ordenado Bayer 4×4, como o hardware.
 * 4. O canvas é ampliado com nearest-neighbor (CSS image-rendering: pixelated).
 * A interface React fica fora deste pipeline e continua nítida.
 */
import * as THREE from "three";
import { globals } from "./shared";

export const PS1_TARGET_HEIGHT = 240;

const post = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, uRes: { value: new THREE.Vector2() } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene;
    uniform vec2 uRes;
    varying vec2 vUv;
    float bayer4(vec2 p) {
      int x = int(mod(p.x, 4.0)); int y = int(mod(p.y, 4.0));
      int i = x + y * 4;
      float m[16];
      m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;
      m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
      float v = 0.0;
      for (int k = 0; k < 16; k++) if (k == i) v = m[k];
      return v / 16.0 - 0.5;
    }
    void main() {
      vec3 c = texture2D(tScene, vUv).rgb;
      // leve contraste/saturação de TV antiga
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 1.08);
      // 15 bits por pixel (32 níveis por canal) com dithering ordenado
      float levels = 31.0;
      vec3 d = c * levels + bayer4(gl_FragCoord.xy) * 1.0;
      c = floor(d + 0.5) / levels;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
  depthTest: false,
  depthWrite: false,
});

export class PS1Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  scale = 3;
  width = 320;
  height = 240;

  constructor(canvas: HTMLCanvasElement) {
    THREE.ColorManagement.enabled = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", alpha: false });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.target = new THREE.WebGLRenderTarget(320, 240, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
    quad.frustumCulled = false;
    this.quadScene.add(quad);
  }

  /** Escolhe a escala inteira que deixa a altura interna mais próxima de 240 px. */
  resize(cssW: number, cssH: number, dpr = window.devicePixelRatio || 1) {
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round(cssH * dpr));
    this.scale = Math.max(1, Math.round(ph / PS1_TARGET_HEIGHT));
    this.width = Math.ceil(pw / this.scale);
    this.height = Math.ceil(ph / this.scale);
    this.renderer.setSize(this.width, this.height, false);
    const c = this.renderer.domElement;
    c.style.width = `${(this.width * this.scale) / dpr}px`;
    c.style.height = `${(this.height * this.scale) / dpr}px`;
    this.target.setSize(this.width, this.height);
    globals.uSnapRes.value.set(this.width, this.height);
    post.uniforms.uRes.value.set(this.width, this.height);
  }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    post.uniforms.tScene.value = this.target.texture;
    this.renderer.render(this.quadScene, this.quadCam);
  }

  dispose() {
    this.target.dispose();
    this.renderer.dispose();
  }
}
