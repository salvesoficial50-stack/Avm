/**
 * Texturas procedurais de baixa resolução (32–128 px), desenhadas em canvas com paleta limitada.
 * Geradas uma vez, com semente fixa: o quarto é sempre o mesmo.
 */
import * as THREE from "three";
import { ps1Texture } from "../ps1/material";

function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed = 1, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  draw(g, rng(seed));
  return ps1Texture(new THREE.CanvasTexture(c), repeat);
}

const hex = (r: number, g: number, b: number) => `rgb(${r | 0},${g | 0},${b | 0})`;
function noise(g: CanvasRenderingContext2D, r: () => number, w: number, h: number, base: [number, number, number], amp: number, count = w * h) {
  g.fillStyle = hex(...base); g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const k = (r() - 0.5) * amp;
    g.fillStyle = hex(base[0] + k, base[1] + k, base[2] + k);
    g.fillRect((r() * w) | 0, (r() * h) | 0, 1, 1);
  }
}

export function makeTextures() {
  const concrete = canvas(64, 64, (g, r) => {
    noise(g, r, 64, 64, [92, 94, 98], 26);
    g.fillStyle = "rgba(40,40,44,.35)";
    for (let i = 0; i < 5; i++) { g.fillRect((r() * 64) | 0, 0, 1, 64); }
    g.fillStyle = "rgba(20,20,24,.25)"; g.fillRect(0, 54, 64, 10); // marcas de umidade
  }, 11);

  const floorWood = canvas(64, 64, (g, r) => {
    for (let y = 0; y < 64; y += 8) {
      const b = 70 + r() * 20;
      g.fillStyle = hex(b, b * 0.72, b * 0.52); g.fillRect(0, y, 64, 8);
      for (let i = 0; i < 40; i++) { const k = r() * 18 - 9; g.fillStyle = hex(b + k, (b + k) * 0.72, (b + k) * 0.52); g.fillRect((r() * 64) | 0, y + ((r() * 7) | 0), 3 + ((r() * 6) | 0), 1); }
      g.fillStyle = "#2a1c12"; g.fillRect(0, y + 7, 64, 1); g.fillRect(((r() * 64) | 0), y, 1, 7);
    }
  }, 12);

  const rug = canvas(64, 64, (g, r) => {
    g.fillStyle = "#5a1d1d"; g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#2c1a2a"; g.fillRect(3, 3, 58, 58);
    g.fillStyle = "#7a2a22"; g.fillRect(6, 6, 52, 52);
    g.fillStyle = "#c08a4a";
    for (let i = 8; i < 56; i += 4) { g.fillRect(i, 6, 2, 2); g.fillRect(i, 56, 2, 2); g.fillRect(6, i, 2, 2); g.fillRect(56, i, 2, 2); }
    g.fillStyle = "#1f2a44"; g.beginPath(); g.moveTo(32, 14); g.lineTo(50, 32); g.lineTo(32, 50); g.lineTo(14, 32); g.fill();
    g.fillStyle = "#b7864c"; g.beginPath(); g.moveTo(32, 22); g.lineTo(42, 32); g.lineTo(32, 42); g.lineTo(22, 32); g.fill();
    g.fillStyle = "#5a1d1d"; g.fillRect(30, 30, 4, 4);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.25})`; g.fillRect((r() * 64) | 0, (r() * 64) | 0, 1, 1); }
  }, 13);

  const fabric = (base: [number, number, number], seed: number) => canvas(32, 32, (g, r) => {
    noise(g, r, 32, 32, base, 18);
    g.fillStyle = "rgba(0,0,0,.18)";
    for (let i = 0; i < 6; i++) g.fillRect(0, (r() * 32) | 0, 32, 1);
  }, seed);

  const darkWood = canvas(32, 32, (g, r) => {
    noise(g, r, 32, 32, [58, 40, 30], 14);
    g.fillStyle = "rgba(20,12,8,.5)"; for (let i = 0; i < 6; i++) g.fillRect(0, (r() * 32) | 0, 32, 1);
  }, 14);

  const metal = canvas(32, 32, (g, r) => {
    noise(g, r, 32, 32, [52, 54, 60], 16);
    g.fillStyle = "rgba(255,255,255,.06)"; for (let i = 0; i < 4; i++) g.fillRect(0, (r() * 32) | 0, 32, 1);
  }, 15);

  /** p\u00f4steres e recortes: composi\u00e7\u00f5es gr\u00e1ficas abstratas (sem marcas ou textos reais) */
  const poster = (seed: number) => canvas(32, 48, (g, r) => {
    const pal = [["#e0383e", "#111", "#f2e6d0"], ["#1ec8d6", "#0b0f1a", "#ff4fa0"], ["#f2a541", "#1b1b1b", "#e8e1cf"], ["#7d5cff", "#0d0b14", "#ffd34d"], ["#e9e4d8", "#c22", "#111"]][(r() * 5) | 0];
    g.fillStyle = pal[1]; g.fillRect(0, 0, 32, 48);
    g.fillStyle = pal[0];
    const k = (r() * 4) | 0;
    if (k === 0) { g.beginPath(); g.arc(16, 20, 10, 0, 7); g.fill(); }
    if (k === 1) for (let i = 0; i < 6; i++) g.fillRect(2 + i * 5, 6 + (r() * 20) | 0, 3, 22);
    if (k === 2) { g.beginPath(); g.moveTo(4, 36); g.lineTo(16, 6); g.lineTo(28, 36); g.fill(); }
    if (k === 3) { for (let y = 4; y < 34; y += 4) g.fillRect(4, y, 24 - ((r() * 12) | 0), 2); }
    g.fillStyle = pal[2];
    for (let i = 0; i < 3; i++) g.fillRect(4, 38 + i * 3, 6 + ((r() * 20) | 0), 1);
    g.fillRect(4, 2, 8 + ((r() * 14) | 0), 2);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.08})`; g.fillRect((r() * 32) | 0, (r() * 48) | 0, 1, 1); }
  }, seed, false);

  const vinylSpines = canvas(64, 16, (g, r) => {
    let x = 0;
    while (x < 64) {
      const w = 1 + ((r() * 3) | 0);
      const c = [[30, 30, 34], [180, 40, 44], [220, 210, 190], [40, 70, 110], [200, 150, 60], [20, 20, 20], [90, 30, 90]][(r() * 7) | 0];
      g.fillStyle = hex(c[0], c[1], c[2]); g.fillRect(x, 0, w, 16);
      g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(x + w - 1, 0, 1, 16);
      x += w;
    }
  }, 16);

  const books = canvas(64, 16, (g, r) => {
    let x = 0;
    while (x < 64) {
      const w = 2 + ((r() * 3) | 0), h = 10 + ((r() * 6) | 0);
      const c = [[110, 40, 36], [40, 60, 52], [160, 130, 90], [40, 44, 70], [80, 80, 84]][(r() * 5) | 0];
      g.fillStyle = hex(c[0], c[1], c[2]); g.fillRect(x, 16 - h, w, h);
      g.fillStyle = "rgba(255,255,255,.15)"; g.fillRect(x, 16 - h + 2, w, 1);
      x += w + (r() < 0.2 ? 1 : 0);
    }
  }, 17);

  const leaves = canvas(32, 32, (g, r) => {
    g.clearRect(0, 0, 32, 32);
    for (let i = 0; i < 26; i++) {
      const x = r() * 32, y = r() * 32, l = 6 + r() * 8, a = r() * Math.PI * 2;
      g.strokeStyle = hex(30 + r() * 30, 70 + r() * 50, 36 + r() * 20); g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, 18, false);

  const lampShade = canvas(16, 16, (g, r) => {
    noise(g, r, 16, 16, [230, 150, 70], 30);
    g.fillStyle = "#a14b20"; g.fillRect(0, 0, 16, 2); g.fillRect(0, 14, 16, 2);
  }, 19);

  const rainGlass = canvas(32, 64, (g, r) => {
    g.clearRect(0, 0, 32, 64);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(200,220,255,${0.15 + r() * 0.3})`; const x = (r() * 32) | 0, y = (r() * 64) | 0; g.fillRect(x, y, 1, 2 + ((r() * 6) | 0)); }
  }, 20);

  return {
    concrete, floorWood, rug, darkWood, metal, vinylSpines, books, leaves, lampShade, rainGlass,
    duvet: fabric([150, 150, 160], 21), pillow: fabric([170, 168, 172], 22), blanket: fabric([60, 56, 66], 23),
    posters: Array.from({ length: 8 }, (_, i) => poster(100 + i)),
  };
}

/** Letreiros: "glifos" abstratos em estilo de caracteres asiáticos (sem palavras reais), brilho neon. */
export function neonSignTexture(seed: number, vertical: boolean, color: string): THREE.Texture {
  const G = 14, N = 4, pad = 3;
  const W = vertical ? G + pad * 2 : G * N + pad * (N + 1), H = vertical ? G * N + pad * (N + 1) : G + pad * 2;
  return canvas(W, H, (g, r) => {
    g.fillStyle = "#050507"; g.fillRect(0, 0, W, H);
    g.fillStyle = color;
    g.fillRect(0, 0, W, 1); g.fillRect(0, H - 1, W, 1); g.fillRect(0, 0, 1, H); g.fillRect(W - 1, 0, 1, H);
    for (let k = 0; k < N; k++) {
      const ox = vertical ? pad : pad + k * (G + pad), oy = vertical ? pad + k * (G + pad) : pad;
      // radicais: barra superior, colunas, caixa, barras horizontais e um traço inferior
      const parts = (r() * 1000) | 0;
      if (parts & 1) g.fillRect(ox + 1, oy + 1, G - 2, 2);
      if (parts & 2) g.fillRect(ox + 2 + ((r() * 3) | 0), oy + 1, 2, G - 2);
      if (parts & 4) { g.fillRect(ox + 6, oy + 4, G - 8, 2); g.fillRect(ox + 6, oy + G - 4, G - 8, 2); g.fillRect(ox + G - 3, oy + 4, 2, G - 6); }
      if (parts & 8) for (let y = 4; y < G - 2; y += 4) g.fillRect(ox + 1, oy + y, G - 2, 2);
      if (parts & 16) g.fillRect(ox + G / 2 - 1, oy + 1, 2, G - 2);
      if (parts & 32) { g.fillRect(ox + 2, oy + G - 3, G - 4, 2); g.fillRect(ox + 3, oy + 5, 2, 6); }
      if ((parts & 63) === 0) { g.fillRect(ox + 1, oy + 6, G - 2, 2); g.fillRect(ox + 6, oy + 1, 2, G - 2); }
    }
  }, seed, false);
}
