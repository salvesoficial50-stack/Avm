/**
 * Televisão CRT bege, de tubo, baseada na referência (tela convexa 4:3, moldura grossa, painel
 * de botões abaixo da tela, ventilação no tampo, traseira afunilada do tubo), apoiada sobre um videocassete.
 *
 * A tela mostra o estado REAL da reprodução: sem sinal (chiado azul-escuro), carregando, tocando
 * (miniatura do vídeo atual com scanlines) ou pausado (miniatura escurecida e símbolo de pausa).
 * O vídeo em si é exibido pelo player oficial do YouTube, que nunca passa pelo filtro.
 */
import * as THREE from "three";
import { ps1Material, ps1Texture } from "../ps1/material";

export const TV = { w: 0.46, h: 0.4, d: 0.42, screenW: 0.33, screenH: 0.2475, screenY: 0.235, vcrH: 0.08 };

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  draw(g);
  return { canvas: c, ctx: g, texture: ps1Texture(new THREE.CanvasTexture(c), repeat) };
}

const beige = (g: CanvasRenderingContext2D, w: number, h: number) => {
  g.fillStyle = "#d8c9a0"; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h * 0.3; i++) { g.fillStyle = `rgba(80,70,50,${Math.random() * 0.12})`; g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1, 1); }
};

export type TvMode = "off" | "loading" | "playing" | "paused" | "error";

export interface TvHandles {
  group: THREE.Group;
  /** cantos da tela em coordenadas do mundo (para posicionar o player oficial sobre ela) */
  screenCorners(): THREE.Vector3[];
  setThumbnail(url: string | null): void;
  update(t: number, mode: TvMode): void;
  /** intensidade do brilho da tela (0..1) para iluminar o quarto */
  glow: { value: number };
}

export function buildTv(): TvHandles {
  const group = new THREE.Group();
  const shell = ps1Material({ map: canvasTex(32, 32, (g) => beige(g, 32, 32), true).texture });
  const shellDark = ps1Material({ color: 0xb3a47e });
  const black = ps1Material({ color: 0x101012 });

  // videocassete embaixo
  const vcrTex = canvasTex(64, 16, (g) => {
    g.fillStyle = "#2a2a2e"; g.fillRect(0, 0, 64, 16);
    g.fillStyle = "#111"; g.fillRect(6, 5, 26, 5);
    g.fillStyle = "#3d7a4a"; g.fillRect(40, 6, 10, 3);
    g.fillStyle = "#8a8a90"; for (let i = 0; i < 4; i++) g.fillRect(52 + i * 3, 11, 2, 2);
  }).texture;
  const vcr = new THREE.Mesh(new THREE.BoxGeometry(0.42, TV.vcrH, 0.3), [black, black, black, black, ps1Material({ map: vcrTex }), black]);
  vcr.position.y = TV.vcrH / 2;
  group.add(vcr);
  const base = TV.vcrH;

  // corpo: frente cheia + traseira afunilada (tubo)
  const frontDepth = 0.16;
  const body = new THREE.Mesh(new THREE.BoxGeometry(TV.w, TV.h, frontDepth, 3, 3, 1), shell);
  body.position.set(0, base + TV.h / 2, TV.d / 2 - frontDepth / 2 - 0.12);
  group.add(body);
  const backGeo = new THREE.CylinderGeometry(0.15, 0.2, TV.d - frontDepth, 4, 1);
  backGeo.rotateY(Math.PI / 4);
  backGeo.rotateX(Math.PI / 2);
  backGeo.scale(1.05, 0.92, 1);
  const back = new THREE.Mesh(backGeo, shellDark);
  back.position.set(0, base + TV.h * 0.52, body.position.z - frontDepth / 2 - (TV.d - frontDepth) / 2 + 0.01);
  group.add(back);
  // ventilação no tampo
  const ventTex = canvasTex(32, 16, (g) => { beige(g, 32, 16); g.fillStyle = "#4a4436"; for (let x = 2; x < 30; x += 3) g.fillRect(x, 3, 1, 10); }).texture;
  const vent = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.1), ps1Material({ map: ventTex }));
  vent.rotation.x = -Math.PI / 2;
  vent.position.set(0, base + TV.h + 0.001, body.position.z - 0.01);
  group.add(vent);

  // moldura da tela (bisel escuro) e painel inferior com botões
  const frontZ = body.position.z + frontDepth / 2;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(TV.screenW + 0.035, TV.screenH + 0.035, 0.012), shellDark);
  bezel.position.set(-0.03, base + TV.screenY, frontZ + 0.002);
  group.add(bezel);
  const panelTex = canvasTex(64, 16, (g) => {
    beige(g, 64, 16);
    g.fillStyle = "#3a352a"; for (let x = 4; x < 30; x += 2) g.fillRect(x, 5, 1, 7); // grade do alto-falante
    g.fillStyle = "#6d6553"; g.fillRect(38, 5, 5, 4); g.fillRect(45, 5, 5, 4); g.fillRect(52, 5, 5, 4);
    g.fillStyle = "#2b2b2b"; g.fillRect(59, 4, 3, 6);
  }).texture;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(TV.w - 0.04, 0.07), ps1Material({ map: panelTex }));
  panel.position.set(0, base + 0.045, frontZ + 0.001);
  group.add(panel);
  // coluna lateral de controles à direita da tela
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.006), shellDark);
  side.position.set(TV.w / 2 - 0.045, base + TV.screenY, frontZ + 0.003);
  group.add(side);
  const powerLedScale = { value: 0 };
  const powerLed = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.004), ps1Material({ color: 0x200000, emissive: 0xff2a20, emissiveScale: powerLedScale }));
  powerLed.position.set(TV.w / 2 - 0.045, base + 0.06, frontZ + 0.004);
  group.add(powerLed);
  // antena "orelha de coelho"
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.3, 4), ps1Material({ color: 0x9aa0a8 }));
    ant.position.set(s * 0.06, base + TV.h + 0.13, body.position.z - 0.05);
    ant.rotation.z = -s * 0.45;
    group.add(ant);
  }
  const antBase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.04), black);
  antBase.position.set(0, base + TV.h + 0.008, body.position.z - 0.05);
  group.add(antBase);

  // tela convexa: plano subdividido abaulado
  const screenTex = canvasTex(80, 60, () => {});
  const screenGeo = new THREE.PlaneGeometry(TV.screenW, TV.screenH, 8, 6);
  const pos = screenGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (TV.screenW / 2), y = pos.getY(i) / (TV.screenH / 2);
    pos.setZ(i, 0.018 * (1 - 0.5 * (x * x + y * y)));
  }
  screenGeo.computeVertexNormals();
  const glow = { value: 0 };
  const screenMat = ps1Material({ map: screenTex.texture, color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex.texture, emissiveScale: { value: 1 }, affine: 0.5 });
  const screen = new THREE.Mesh(screenGeo, screenMat);
  screen.position.set(-0.03, base + TV.screenY, frontZ + 0.006);
  group.add(screen);
  const glass = new THREE.Mesh(screenGeo, ps1Material({ color: 0xbfd0e0, transparent: true, opacity: 0.06, unlit: true }));
  glass.position.copy(screen.position).add(new THREE.Vector3(0, 0, 0.002));
  group.add(glass);

  // miniatura do vídeo atual (i.ytimg.com); sem CORS, a tela cai para o padrão de sinal
  let thumb: HTMLImageElement | null = null;
  let thumbUrl: string | null = null;
  const g = screenTex.ctx;
  const draw = (t: number, mode: TvMode) => {
    const W = 80, H = 60;
    if (mode === "off") {
      g.fillStyle = "#05070b"; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 120; i++) { const v = Math.random() * 40; g.fillStyle = `rgb(${v},${v + 4},${v + 12})`; g.fillRect((Math.random() * W) | 0, (Math.random() * H) | 0, 1, 1); }
      return;
    }
    if (thumb && thumb.complete && thumb.naturalWidth) {
      // 4:3 com corte central da miniatura 16:9
      const sw = thumb.naturalHeight * (4 / 3);
      g.drawImage(thumb, (thumb.naturalWidth - sw) / 2, 0, sw, thumb.naturalHeight, 0, 0, W, H);
    } else {
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, "#1b2a56"); grd.addColorStop(1, "#0d1428");
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
    }
    // scanlines e rolagem lenta de faixa clara (CRT)
    g.fillStyle = "rgba(0,0,0,.28)"; for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
    const band = ((t * 12) % (H + 10)) - 5;
    g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(0, band, W, 4);
    if (mode === "paused") {
      g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(0, 0, W, H);
      g.fillStyle = "#e8e6e1"; g.fillRect(W / 2 - 7, H / 2 - 8, 5, 16); g.fillRect(W / 2 + 2, H / 2 - 8, 5, 16);
    }
    if (mode === "loading") { g.fillStyle = "#e8e6e1"; const k = ((t * 3) | 0) % 3; for (let i = 0; i <= k; i++) g.fillRect(W / 2 - 8 + i * 6, H / 2, 3, 3); }
    if (mode === "error") { g.fillStyle = "rgba(120,0,0,.5)"; g.fillRect(0, 0, W, H); g.fillStyle = "#fff"; g.fillRect(W / 2 - 1, H / 2 - 10, 3, 13); g.fillRect(W / 2 - 1, H / 2 + 6, 3, 3); }
    if (mode === "playing") { g.fillStyle = "#43ff9b"; g.fillRect(4, 4, 2, 6); g.fillRect(6, 5, 2, 4); g.fillRect(8, 6, 2, 2); } // ▶ OSD
  };

  let lastDraw = -1;
  return {
    group,
    glow,
    screenCorners() {
      screen.updateWorldMatrix(true, false);
      const hw = TV.screenW / 2, hh = TV.screenH / 2;
      return [[-hw, hh], [hw, hh], [hw, -hh], [-hw, -hh]].map(([x, y]) => new THREE.Vector3(x, y, 0.018).applyMatrix4(screen.matrixWorld));
    },
    setThumbnail(url) {
      if (url === thumbUrl) return;
      thumbUrl = url;
      thumb = null;
      if (!url) return;
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => { if (thumbUrl === url) thumb = img; };
      img.onerror = () => { if (thumbUrl === url) thumb = null; };
      img.src = url;
    },
    update(t, mode) {
      // redesenha a ~12 qps (suficiente para o chiado e a faixa; barato)
      if (t - lastDraw > 1 / 12) {
        lastDraw = t;
        try { draw(t, mode); } catch { thumb = null; draw(t, mode); } // imagem sem CORS: volta ao padrão
        screenTex.texture.needsUpdate = true;
      }
      const target = mode === "off" ? 0.12 : mode === "paused" ? 0.45 : 0.9;
      glow.value += (target - glow.value) * 0.08;
      screenMat.uniforms.uEmissiveScale.value = 0.35 + glow.value * 0.75;
      powerLedScale.value = mode === "off" ? 0.15 : 1;
    },
  };
}
