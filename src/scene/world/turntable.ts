/**
 * Vitrola punk: plinto preto fosco desgastado com cantoneiras de metal, faixa vermelha, adesivos,
 * prato de alumínio com slipmat vermelho, disco de vinil com sulcos e selo, braço em S com headshell,
 * agulha, contrapeso e descanso, botões e LED. Escala real (~46 × 36 cm).
 *
 * Estado vem do player real: o disco gira só tocando (33⅓ rpm, com aceleração e frenagem),
 * o braço vai do descanso até o sulco e avança para o centro conforme o progresso da faixa.
 */
import * as THREE from "three";
import { ps1Material, ps1Texture } from "../ps1/material";

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  draw(g);
  return ps1Texture(new THREE.CanvasTexture(c), false);
}

/** Disco: sulcos concêntricos, faixas entre músicas, selo vermelho com raio estilizado. */
function vinylTexture() {
  return tex(128, 128, (g) => {
    g.fillStyle = "#0b0b0c"; g.fillRect(0, 0, 128, 128);
    for (let r = 62; r > 22; r--) {
      const gap = r === 50 || r === 41 || r === 33;
      g.strokeStyle = gap ? "#030303" : r % 2 ? "#141416" : "#1c1c1f";
      g.beginPath(); g.arc(64, 64, r, 0, Math.PI * 2); g.stroke();
    }
    // brilho de reflexo (gira junto, dá leitura do movimento)
    g.strokeStyle = "rgba(255,255,255,.10)"; g.lineWidth = 3;
    g.beginPath(); g.arc(64, 64, 46, -0.5, 0.15); g.stroke();
    g.beginPath(); g.arc(64, 64, 46, Math.PI - 0.5, Math.PI + 0.15); g.stroke();
    g.lineWidth = 1;
    // selo
    g.fillStyle = "#c8262d"; g.beginPath(); g.arc(64, 64, 21, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#111"; g.beginPath(); g.moveTo(66, 47); g.lineTo(56, 66); g.lineTo(63, 66); g.lineTo(60, 81); g.lineTo(72, 60); g.lineTo(65, 60); g.lineTo(69, 47); g.fill();
    g.fillStyle = "#f2e6d0"; g.fillRect(48, 70, 10, 2); g.fillRect(70, 70, 10, 2); g.fillRect(52, 74, 24, 1);
    g.fillStyle = "#000"; g.beginPath(); g.arc(64, 64, 2, 0, Math.PI * 2); g.fill();
  });
}

function plinthTexture() {
  return tex(64, 64, (g) => {
    g.fillStyle = "#17171a"; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect((Math.random() * 64) | 0, (Math.random() * 64) | 0, 1, 1); }
    // arranhões
    g.strokeStyle = "rgba(160,160,170,.18)";
    for (let i = 0; i < 9; i++) { const x = Math.random() * 64, y = Math.random() * 64; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 6 + Math.random() * 10, y + (Math.random() - 0.5) * 4); g.stroke(); }
    // desgaste nas bordas
    g.fillStyle = "rgba(90,90,96,.35)"; g.fillRect(0, 0, 64, 1); g.fillRect(0, 63, 64, 1);
  });
}

/** Adesivos: formas gráficas simples (raio, estrela, círculo-A, xadrez, fita), sem marcas reais. */
function stickerTexture(kind: number) {
  return tex(16, 16, (g) => {
    const bg = ["#e9e4d8", "#c8262d", "#ffd23d", "#1ec8d6", "#e9e4d8"][kind];
    g.fillStyle = bg; g.fillRect(0, 0, 16, 16);
    g.fillStyle = "#111";
    if (kind === 0) { g.fillRect(2, 2, 12, 12); g.fillStyle = "#e9e4d8"; for (let y = 2; y < 14; y += 4) for (let x = 2 + ((y / 4) % 2) * 2; x < 14; x += 4) g.fillRect(x, y, 2, 2); }
    if (kind === 1) { g.beginPath(); g.moveTo(9, 1); g.lineTo(3, 9); g.lineTo(7, 9); g.lineTo(5, 15); g.lineTo(13, 6); g.lineTo(9, 6); g.lineTo(11, 1); g.fill(); }
    if (kind === 2) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 3 : 7; g.lineTo(8 + Math.cos(a) * r, 8 + Math.sin(a) * r); } g.fill(); }
    if (kind === 3) { g.lineWidth = 2; g.strokeStyle = "#111"; g.beginPath(); g.arc(8, 8, 6, 0, 7); g.stroke(); g.beginPath(); g.moveTo(4, 13); g.lineTo(8, 3); g.lineTo(12, 13); g.moveTo(5, 9); g.lineTo(11, 9); g.stroke(); }
    if (kind === 4) { g.fillStyle = "#c8262d"; g.fillRect(0, 6, 16, 4); g.fillStyle = "#111"; g.fillRect(0, 7, 16, 1); }
  });
}

export interface TurntableHandles {
  group: THREE.Group;
  /** posição (mundo) do LED, para a luz do equipamento */
  update(dt: number, playing: boolean, progress: number): void;
}

const W = 0.46, D = 0.36, H = 0.09;
const CENTER = new THREE.Vector2(-0.065, 0.0); // centro do prato (x, z) no plinto
const PIVOT = new THREE.Vector2(0.155, -0.11); // eixo do braço
const ARM = 0.222; // distância eixo → agulha
const R_OUT = 0.142, R_IN = 0.062; // primeiro e último sulco
const RPM = 100 / 3;

/** Ângulo do braço (em torno de y) que coloca a agulha a uma distância r do centro do prato. */
export function armAngleForRadius(r: number): number {
  // agulha = PIVOT + ARM·(−sin θ, cos θ) no plano xz local (θ = 0 aponta para a frente, +z)
  let best = 0, err = Infinity;
  for (let i = 0; i <= 720; i++) {
    const th = (i / 720) * 1.05; // ramo que entra no disco pela borda (a outra solução cruzaria o eixo)
    const sx = PIVOT.x - ARM * Math.sin(th), sz = PIVOT.y + ARM * Math.cos(th);
    const e = Math.abs(Math.hypot(sx - CENTER.x, sz - CENTER.y) - r);
    if (e < err) { err = e; best = th; }
  }
  return best;
}
const REST_ANGLE = -0.12; // braço no descanso, paralelo à lateral, fora do disco

export function buildTurntable(): TurntableHandles {
  const group = new THREE.Group();
  const ledScale = { value: 0.08 };
  const m = {
    plinth: ps1Material({ map: plinthTexture() }),
    metal: ps1Material({ color: 0x9aa0a8 }),
    darkMetal: ps1Material({ color: 0x3a3c42 }),
    red: ps1Material({ color: 0xc8262d }),
    vinyl: ps1Material({ map: vinylTexture() }),
    rubber: ps1Material({ color: 0x0c0c0d }),
    ledOn: ps1Material({ color: 0x300000, emissive: 0xff3030, emissiveScale: ledScale }),
  };

  // plinto + cantoneiras de metal + faixa vermelha frontal
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W, H, D, 4, 1, 3), m.plinth);
  plinth.position.y = 0.035 + H / 2;
  group.add(plinth);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.035, 6), m.rubber);
    foot.position.set(x * (W / 2 - 0.04), 0.0175, z * (D / 2 - 0.04));
    group.add(foot);
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.03, H + 0.004, 0.03), m.darkMetal);
    corner.position.set(x * (W / 2 - 0.013), 0.035 + H / 2, z * (D / 2 - 0.013));
    group.add(corner);
  }
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.012, 0.004), m.red);
  stripe.position.set(0, 0.035 + H * 0.35, D / 2 + 0.002);
  group.add(stripe);
  const top = 0.035 + H;

  // adesivos (lateral frontal e tampo)
  const stickers: [number, number, number, number, number][] = [ // kind, x, z, size, rot
    [1, 0.185, 0.12, 0.05, 0.3], [2, 0.12, 0.15, 0.04, -0.2], [0, -0.2, 0.15, 0.035, 0.1], [3, 0.2, 0.03, 0.04, 0.6],
  ];
  for (const [k, x, z, s, rot] of stickers) {
    const st = new THREE.Mesh(new THREE.PlaneGeometry(s, s), ps1Material({ map: stickerTexture(k) }));
    st.rotation.set(-Math.PI / 2, 0, rot);
    st.position.set(x, top + 0.0015, z);
    group.add(st);
  }
  const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.03), ps1Material({ map: stickerTexture(4) }));
  tape.position.set(-0.13, 0.035 + H * 0.7, D / 2 + 0.002);
  tape.rotation.z = 0.08;
  group.add(tape);

  // prato, slipmat, disco, eixo
  const platterGroup = new THREE.Group();
  platterGroup.position.set(CENTER.x, top, CENTER.y);
  group.add(platterGroup);
  const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.018, 20), m.metal);
  platter.position.y = 0.009;
  platterGroup.add(platter);
  const spinning = new THREE.Group();
  spinning.position.y = 0.018;
  platterGroup.add(spinning);
  const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.149, 0.149, 0.003, 20), m.red);
  mat.position.y = 0.0015;
  spinning.add(mat);
  const discGeo = new THREE.CircleGeometry(0.148, 24);
  discGeo.rotateX(-Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, m.vinyl);
  disc.position.y = 0.0045;
  spinning.add(disc);
  // marcas do prato (estroboscópio) para ler a rotação também pela borda
  for (let i = 0; i < 12; i++) {
    const dot = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.004), m.darkMetal);
    const a = (i / 12) * Math.PI * 2;
    dot.position.set(Math.cos(a) * 0.153, -0.009, Math.sin(a) * 0.153);
    dot.rotation.y = -a;
    spinning.add(dot);
  }
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.02, 5), m.metal);
  spindle.position.y = 0.012;
  spinning.add(spindle);

  // braço: base, eixo, tubo em S simplificado, headshell, cápsula com agulha, contrapeso
  const pivotBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.02, 10), m.darkMetal);
  pivotBase.position.set(PIVOT.x, top + 0.01, PIVOT.y);
  group.add(pivotBase);
  const rest = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.045, 5), m.darkMetal);
  const restX = PIVOT.x - ARM * Math.sin(REST_ANGLE) + 0.006, restZ = PIVOT.y + ARM * Math.cos(REST_ANGLE) - 0.05;
  rest.position.set(restX, top + 0.0225, restZ);
  group.add(rest);
  const armYaw = new THREE.Group();
  armYaw.position.set(PIVOT.x, top + 0.035, PIVOT.y);
  group.add(armYaw);
  const armLift = new THREE.Group();
  armYaw.add(armLift);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.035, 6), m.metal);
  post.position.y = -0.0175;
  armYaw.add(post);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, ARM - 0.03, 5), m.metal);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(0, 0.004, (ARM - 0.03) / 2);
  armLift.add(tube);
  const head = new THREE.Group();
  head.position.set(0, 0.004, ARM - 0.025);
  head.rotation.y = 0.38; // offset do headshell
  armLift.add(head);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.006, 0.04), m.darkMetal);
  shell.position.z = 0.012;
  head.add(shell);
  const finger = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.003, 0.02), m.metal);
  finger.position.set(0.012, 0.004, 0.02);
  finger.rotation.y = -0.6;
  head.add(finger);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.022), m.red);
  cart.position.set(0, -0.008, 0.016);
  head.add(cart);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.008, 0.002), m.metal);
  needle.position.set(0, -0.017, 0.022);
  head.add(needle);
  const cw = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.026, 8), m.darkMetal);
  cw.rotation.x = Math.PI / 2;
  cw.position.set(0, 0.004, -0.045);
  armLift.add(cw);
  const cwRod = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.05, 5), m.metal);
  cwRod.rotation.x = Math.PI / 2;
  cwRod.position.set(0, 0.004, -0.025);
  armLift.add(cwRod);

  // controles: botão start/stop, 33/45, pitch, LED
  const btn = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.008, 0.022), m.darkMetal);
  btn.position.set(-0.19, top + 0.004, 0.14);
  group.add(btn);
  for (const dx of [-0.135, -0.105]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.006, 0.014), m.metal);
    b.position.set(dx, top + 0.003, 0.15);
    group.add(b);
  }
  const pitch = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.004, 0.09), m.rubber);
  pitch.position.set(0.19, top + 0.002, 0.08);
  group.add(pitch);
  const fader = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.012), m.metal);
  fader.position.set(0.19, top + 0.006, 0.08);
  group.add(fader);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.008), m.ledOn);
  led.position.set(-0.19, top + 0.004, 0.115);
  group.add(led);

  let speed = 0; // rad/s atuais do prato
  let yaw = REST_ANGLE;
  let lift = 0.012;
  const target = RPM * (Math.PI * 2) / 60;

  return {
    group,
    update(dt, playing, progress) {
      // prato: arranque ~1 s, frenagem ~2 s (motor de tração direta)
      const goal = playing ? target : 0;
      const acc = playing ? target / 0.9 : target / 2.2;
      speed = speed < goal ? Math.min(goal, speed + acc * dt) : Math.max(goal, speed - acc * dt);
      spinning.rotation.y -= speed * dt;
      // braço: no descanso parado; sobre o disco tocando, avançando do sulco externo ao interno
      const p = Math.min(1, Math.max(0, progress));
      const want = playing || progress > 0.001 ? armAngleForRadius(R_OUT + (R_IN - R_OUT) * p) : REST_ANGLE;
      const onRecord = playing;
      const k = 1 - Math.exp(-dt * 3);
      yaw += (want - yaw) * k;
      // levanta para mover, abaixa quando chega (cue)
      const settled = Math.abs(want - yaw) < 0.01;
      const liftGoal = onRecord && settled ? 0 : 0.012;
      lift += (liftGoal - lift) * (1 - Math.exp(-dt * 6));
      armYaw.rotation.y = -yaw; // θ positivo gira a agulha para a esquerda (−x)
      armLift.position.y = lift;
      armLift.rotation.x = -lift * 0.6;
      ledScale.value = playing ? 1 : 0.08;
    },
  };
}
