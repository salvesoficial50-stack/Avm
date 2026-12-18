/**
 * O quarto: canto envidraçado em L num andar muito alto, claraboia sobre a área da cama,
 * cama baixa, bancada corrida sob as janelas, parede de pôsteres, discos, livros, plantas e cabos.
 * Unidades em metros. x: esquerda→direita, y: altura, z: fundo(+)→janela(−).
 */
import * as THREE from "three";
import { ps1Material } from "../ps1/material";
import { globals } from "../ps1/shared";
import { makeTextures } from "./textures";

export const ROOM = { minX: -2.6, maxX: 2.6, minZ: -2.1, maxZ: 2.1, height: 2.9, sill: 0.35, rightGlassToZ: 0.9 };

export interface RoomHandles {
  group: THREE.Group;
  anchors: { turntable: THREE.Object3D; tv: THREE.Object3D };
  lights: { lamp: THREE.Vector3; benchGlow: THREE.Vector3; cityFill: THREE.Vector3; cityFill2: THREE.Vector3; neon: THREE.Vector3; strip: THREE.Vector3 };
  neonEmissive: { value: number };
  glassMaterials: THREE.ShaderMaterial[];
  rainMaterials: THREE.ShaderMaterial[];
  lampEmissive: { value: number };
  ledEmissive: { value: number };
}

type Tex = ReturnType<typeof makeTextures>;

function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, seg = 1, uvScale?: [number, number]) {
  const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w * seg)), Math.max(1, Math.round(h * seg)), Math.max(1, Math.round(d * seg)));
  if (uvScale) {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale[0], uv.getY(i) * uvScale[1]);
  }
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y + h / 2, z);
  return m;
}

function plane(w: number, h: number, mat: THREE.Material, segW = 1, segH = 1, uvRepeat: [number, number] = [1, 1]) {
  const g = new THREE.PlaneGeometry(w, h, segW, segH);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvRepeat[0], uv.getY(i) * uvRepeat[1]);
  return new THREE.Mesh(g, mat);
}

/** Edredom amassado: plano subdividido com deslocamento pseudoaleatório (low-poly). */
function duvet(w: number, d: number, mat: THREE.Material, seed: number) {
  const g = new THREE.PlaneGeometry(w, d, 7, 9);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const edge = Math.min(Math.abs(Math.abs(x) - w / 2), Math.abs(Math.abs(z) - d / 2));
    const lift = edge < 0.05 ? -0.12 : 0.06 + r() * 0.1 + Math.sin(x * 5 + z * 3) * 0.03;
    p.setY(i, lift);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function cable(points: THREE.Vector3[], mat: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.008, 3, false), mat);
}

export function buildRoom(): RoomHandles {
  const T: Tex = makeTextures();
  const group = new THREE.Group();
  const { minX, maxX, minZ, maxZ, height, sill, rightGlassToZ } = ROOM;
  const W = maxX - minX, D = maxZ - minZ;
  const lampEmissive = { value: 1 };
  const ledEmissive = { value: 1 };

  const m = {
    concrete: ps1Material({ map: T.concrete }),
    ceiling: ps1Material({ map: T.concrete, color: 0x8a8c92 }),
    floor: ps1Material({ map: T.floorWood }),
    rug: Object.assign(ps1Material({ map: T.rug }), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    frame: ps1Material({ color: 0x1b1d22, map: T.metal }),
    darkWood: ps1Material({ map: T.darkWood }),
    duvet: ps1Material({ map: T.duvet }),
    pillow: ps1Material({ map: T.pillow }),
    blanket: ps1Material({ map: T.blanket }),
    pallet: ps1Material({ map: T.floorWood, color: 0x9a8a78 }),
    metal: ps1Material({ map: T.metal }),
    black: ps1Material({ color: 0x141416 }),
    spines: ps1Material({ map: T.vinylSpines }),
    books: ps1Material({ map: T.books }),
    leaves: ps1Material({ map: T.leaves, alphaTest: 0.5, doubleSide: true }),
    pot: ps1Material({ color: 0x6a3d2a }),
    cable: ps1Material({ color: 0x0c0c0e }),
    lampShade: ps1Material({ map: T.lampShade, emissive: 0xffa040, emissiveMap: T.lampShade, emissiveScale: lampEmissive, doubleSide: true }),
    led: ps1Material({ color: 0x220000, emissive: 0xff2a2a, emissiveScale: ledEmissive, unlit: false }),
    ledGreen: ps1Material({ color: 0x002200, emissive: 0x30ff70, emissiveScale: ledEmissive }),
    blob: Object.assign(ps1Material({ color: 0x000000, transparent: true, opacity: 0.45, fog: false }), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  };
  const glassMaterials: THREE.ShaderMaterial[] = [];
  const rainMaterials: THREE.ShaderMaterial[] = [];
  const glassMat = () => {
    const g = ps1Material({ color: 0x9fb8c8, transparent: true, opacity: 0.12, doubleSide: true, fog: false, unlit: true });
    glassMaterials.push(g);
    return g;
  };
  const rainMat = () => {
    const g = ps1Material({ map: T.rainGlass, transparent: true, opacity: 0, doubleSide: true, fog: false, unlit: true, uvScroll: new THREE.Vector2(0, 0.25) });
    rainMaterials.push(g);
    return g;
  };

  // ---------- piso, teto, paredes ----------
  const floor = plane(W, D, m.floor, 16, 14, [W * 1.2, D * 1.2]);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  group.add(floor);

  const rug = plane(1.9, 2.5, m.rug, 10, 12);
  rug.rotation.x = -Math.PI / 2;
  rug.rotation.z = 0.06;
  rug.position.set(0.15, 0.01, 0.45);
  group.add(rug);

  // teto: parte sólida (fundo e esquerda) + claraboia de vidro (frente-direita)
  const skyX0 = -1.2, skyZ1 = 0.2;
  const ceilBack = plane(W, maxZ - skyZ1, m.ceiling, 10, 4, [W, maxZ - skyZ1]);
  ceilBack.rotation.x = Math.PI / 2;
  ceilBack.position.set(0, height, (skyZ1 + maxZ) / 2);
  group.add(ceilBack);
  const ceilLeft = plane(skyX0 - minX, skyZ1 - minZ, m.ceiling, 3, 4, [skyX0 - minX, skyZ1 - minZ]);
  ceilLeft.rotation.x = Math.PI / 2;
  ceilLeft.position.set((minX + skyX0) / 2, height, (minZ + skyZ1) / 2);
  group.add(ceilLeft);
  const sky = plane(maxX - skyX0, skyZ1 - minZ, glassMat());
  sky.rotation.x = Math.PI / 2;
  sky.position.set((skyX0 + maxX) / 2, height + 0.01, (minZ + skyZ1) / 2);
  group.add(sky);
  for (let x = skyX0; x <= maxX + 0.01; x += (maxX - skyX0) / 3) group.add(box(0.08, 0.12, skyZ1 - minZ, m.frame, x, height - 0.12, (minZ + skyZ1) / 2));
  group.add(box(maxX - skyX0, 0.12, 0.1, m.frame, (skyX0 + maxX) / 2, height - 0.12, skyZ1));
  group.add(box(maxX - skyX0, 0.12, 0.1, m.frame, (skyX0 + maxX) / 2, height - 0.12, (minZ + skyZ1) / 2));

  // parede esquerda e do fundo (concreto)
  const left = plane(D, height, m.concrete, 8, 5, [D * 0.8, height * 0.8]);
  left.rotation.y = Math.PI / 2;
  left.position.set(minX, height / 2, 0);
  group.add(left);
  const back = plane(W, height, m.concrete, 8, 5, [W * 0.8, height * 0.8]);
  back.rotation.y = Math.PI;
  back.position.set(0, height / 2, maxZ);
  group.add(back);
  // trecho sólido da parede direita (fundo)
  const rightSolid = plane(maxZ - rightGlassToZ, height, m.concrete, 2, 5, [maxZ - rightGlassToZ, height * 0.8]);
  rightSolid.rotation.y = -Math.PI / 2;
  rightSolid.position.set(maxX, height / 2, (rightGlassToZ + maxZ) / 2);
  group.add(rightSolid);

  // parapeitos (abaixo do vidro)
  group.add(box(W, sill, 0.12, m.concrete, 0, 0, minZ + 0.06, 6));
  group.add(box(0.12, sill, rightGlassToZ - minZ, m.concrete, maxX - 0.06, 0, (minZ + rightGlassToZ) / 2, 6));

  // ---------- janelas (vidro + caixilhos grossos) ----------
  const glassH = height - sill;
  const front = plane(W, glassH, glassMat());
  front.position.set(0, sill + glassH / 2, minZ);
  group.add(front);
  const frontRain = plane(W, glassH, rainMat(), 1, 1, [W * 2, glassH]);
  frontRain.position.set(0, sill + glassH / 2, minZ + 0.01);
  group.add(frontRain);
  const sideLen = rightGlassToZ - minZ;
  const side = plane(sideLen, glassH, glassMat());
  side.rotation.y = -Math.PI / 2;
  side.position.set(maxX, sill + glassH / 2, (minZ + rightGlassToZ) / 2);
  group.add(side);
  const sideRain = plane(sideLen, glassH, rainMat(), 1, 1, [sideLen * 2, glassH]);
  sideRain.rotation.y = -Math.PI / 2;
  sideRain.position.set(maxX - 0.01, sill + glassH / 2, (minZ + rightGlassToZ) / 2);
  group.add(sideRain);

  const mullion = 0.09;
  for (let i = 0; i <= 4; i++) group.add(box(mullion, glassH, mullion, m.frame, minX + (W * i) / 4, sill, minZ + 0.02));
  for (let i = 1; i <= 2; i++) group.add(box(mullion, glassH, mullion, m.frame, maxX - 0.02, sill, minZ + (sideLen * i) / 2));
  group.add(box(W, 0.07, 0.11, m.frame, 0, sill, minZ + 0.03));
  group.add(box(W, 0.06, 0.1, m.frame, 0, sill + glassH * 0.62, minZ + 0.03)); // travessa horizontal
  group.add(box(0.11, 0.07, sideLen, m.frame, maxX - 0.03, sill, (minZ + rightGlassToZ) / 2));
  group.add(box(0.1, 0.06, sideLen, m.frame, maxX - 0.03, sill + glassH * 0.62, (minZ + rightGlassToZ) / 2));
  group.add(box(0.1, glassH, 0.1, m.frame, maxX - 0.04, sill, rightGlassToZ));
  // marquise externa (profundidade: o prédio continua do lado de fora)
  const ledge = ps1Material({ map: T.concrete, color: 0x6c6e74 });
  group.add(box(W + 1.2, 0.18, 0.9, ledge, 0.6, -0.25, minZ - 0.45, 4));
  group.add(box(0.9, 0.18, sideLen + 0.9, ledge, maxX + 0.45, -0.25, (minZ + rightGlassToZ) / 2 - 0.45, 4));

  // ---------- bancada corrida em L sob as janelas ----------
  const benchH = 0.55, benchD = 0.5;
  const benchFrontX0 = -2.0;
  group.add(box(maxX - 0.12 - benchFrontX0, 0.05, benchD, m.darkWood, (benchFrontX0 + maxX - 0.12) / 2, benchH - 0.05, minZ + 0.12 + benchD / 2, 4));
  group.add(box(benchD, 0.05, 2.2, m.darkWood, maxX - 0.12 - benchD / 2, benchH - 0.05, minZ + 0.62 + 1.1, 4));
  // gaveteiros e caixas de discos sob a bancada
  for (const x of [-1.75, -0.35, 1.05]) group.add(box(0.5, benchH - 0.07, benchD - 0.04, m.darkWood, x, 0, minZ + 0.12 + benchD / 2, 2));
  const crate = ps1Material({ map: T.floorWood, color: 0x8a7766 });
  for (const [x, z] of [[-1.05, minZ + 0.38], [maxX - 0.37, minZ + 1.05], [maxX - 0.37, minZ + 1.6]] as const) {
    group.add(box(0.42, 0.3, 0.36, crate, x, 0, z));
    const recs = box(0.38, 0.29, 0.3, m.spines, x, 0.02, z);
    recs.rotation.y = Math.PI / 2;
    group.add(recs);
  }

  // caixas de som (uma de cada lado do conjunto vitrola/TV)
  const speaker = (x: number, z: number, ry: number) => {
    const s = new THREE.Group();
    s.add(box(0.26, 0.42, 0.26, m.black, 0, 0, 0));
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 8), m.metal);
    cone.rotation.x = Math.PI / 2; cone.position.set(0, 0.15, 0.135);
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 6), m.metal);
    tw.rotation.x = Math.PI / 2; tw.position.set(0, 0.33, 0.135);
    s.add(cone, tw);
    s.position.set(x, benchH, z); s.rotation.y = ry;
    group.add(s);
  };
  speaker(-1.75, minZ + 0.36, 0.25);
  speaker(maxX - 0.37, minZ + 0.36 + 0.9, -Math.PI / 2 + 0.35);

  // pontos de ancoragem: vitrola e TV (modelos dependem das referências visuais)
  const turntable = new THREE.Object3D();
  // móvel de discos dedicado à vitrola, à frente da janela, voltado para quem está na cama
  const consoleH = 0.62;
  const consoleG = new THREE.Group();
  consoleG.position.set(0.62, 0, -0.98);
  consoleG.rotation.y = -0.38;
  consoleG.add(box(1.0, 0.04, 0.44, m.darkWood, 0, consoleH - 0.04, 0, 3));
  consoleG.add(box(0.04, consoleH - 0.04, 0.44, m.darkWood, -0.48, 0, 0));
  consoleG.add(box(0.04, consoleH - 0.04, 0.44, m.darkWood, 0.48, 0, 0));
  consoleG.add(box(0.92, 0.03, 0.42, m.darkWood, 0, 0.06, 0));
  consoleG.add(box(0.96, consoleH - 0.06, 0.02, m.darkWood, 0, 0.02, -0.21));
  consoleG.add(box(0.02, consoleH - 0.1, 0.4, m.darkWood, 0.02, 0.06, 0));
  for (const x of [-0.24, 0.25]) {
    const lp = box(0.42, 0.33, 0.36, m.spines, x, 0.09, 0.01);
    lp.rotation.y = Math.PI / 2;
    consoleG.add(lp);
  }
  // capa de disco encostada ao lado
  const sleeve = box(0.31, 0.31, 0.006, ps1Material({ map: T.posters[6] }), 0.66, 0, 0.12);
  sleeve.rotation.set(-0.18, 0.5, 0);
  consoleG.add(sleeve);
  group.add(consoleG);
  turntable.position.set(-0.05, consoleH, 0.0);
  consoleG.add(turntable);
  const tv = new THREE.Object3D();
  tv.position.set(-0.78, benchH, minZ + 0.42);
  tv.rotation.y = -0.18;
  group.add(tv);

  // equipamento: amplificador com LEDs, teclado, livros
  // amplificador (à direita da vitrola) e teclado
  group.add(box(0.36, 0.1, 0.28, m.black, 1.3, benchH, minZ + 0.34));
  group.add(box(0.012, 0.012, 0.01, m.led, 1.17, benchH + 0.06, minZ + 0.2));
  group.add(box(0.012, 0.012, 0.01, m.ledGreen, 1.21, benchH + 0.06, minZ + 0.2));
  const kb = box(0.42, 0.02, 0.14, m.metal, 0.02, benchH, minZ + 0.5);
  kb.rotation.y = -0.1;
  group.add(kb);
  const bookStack = box(0.3, 0.12, 0.2, m.books, maxX - 0.37, benchH, minZ + 1.5);
  bookStack.rotation.y = 0.2;
  group.add(bookStack);
  group.add(box(0.22, 0.2, 0.18, m.metal, 1.78, benchH, minZ + 0.34)); // rádio/caixa

  // ---------- cama baixa ----------
  const bedX = -1.72, bedZ = -0.3, bedW = 1.55, bedL = 2.05;
  group.add(box(bedW + 0.06, 0.12, bedL + 0.06, m.pallet, bedX, 0, bedZ, 3));
  group.add(box(bedW, 0.18, bedL, m.pillow, bedX, 0.12, bedZ, 3));
  const dv = duvet(bedW + 0.1, bedL * 0.72, m.duvet, 7);
  dv.position.set(bedX, 0.3, bedZ + bedL * 0.12);
  group.add(dv);
  const bl = duvet(0.7, 0.9, m.blanket, 3);
  bl.position.set(bedX + 0.45, 0.36, bedZ + 0.55);
  bl.rotation.y = 0.4;
  group.add(bl);
  for (const dx of [-0.38, 0.38]) {
    const p = box(0.62, 0.13, 0.36, m.pillow, bedX + dx, 0.3, bedZ - bedL / 2 + 0.25, 2);
    p.rotation.y = dx * 0.25;
    group.add(p);
  }
  const blob = plane(bedW + 0.5, bedL + 0.5, m.blob);
  blob.rotation.x = -Math.PI / 2; blob.position.set(bedX, 0.006, bedZ);
  group.add(blob);

  // ---------- criado-mudo e luminária âmbar ----------
  // luminária âmbar sobre a bancada, entre a TV e a vitrola
  const nsX = -0.2, nsZ = minZ + 0.36;
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 0.25, 6), m.metal);
  lampBase.position.set(nsX, benchH + 0.125, nsZ);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.2, 7, 1, true), m.lampShade);
  shade.position.set(nsX, benchH + 0.33, nsZ);
  group.add(lampBase, shade);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.08, 6), ps1Material({ color: 0xd8d0c0 }));
  mug.position.set(nsX + 0.16, benchH + 0.04, nsZ + 0.1);
  group.add(mug);

  // ---------- parede de pôsteres (esquerda) ----------
  const posterPos: [number, number, number, number][] = [
    [0.9, 1.75, 0.55, 0.05], [0.3, 1.55, 0.45, -0.04], [1.45, 1.6, 0.5, 0.03], [0.6, 2.25, 0.4, 0], [1.6, 2.3, 0.45, -0.06], [-0.35, 1.9, 0.5, 0.02],
  ];
  posterPos.forEach(([z, y, s, rot], i) => {
    const p = plane(s, s * 1.5, ps1Material({ map: T.posters[i] }));
    p.rotation.y = Math.PI / 2; p.rotation.x = rot;
    p.position.set(minX + 0.005 + i * 0.0005, y, z);
    group.add(p);
  });

  // ---------- estante com discos e livros (parede direita, trecho sólido) ----------
  const shelfX = maxX - 0.2;
  for (const y of [0.0, 0.42, 0.84, 1.26]) {
    group.add(box(0.36, 0.03, 1.0, m.darkWood, shelfX, y + 0.05, 1.55));
    if (y < 1.2) {
      const content = box(0.3, 0.34, 0.95, y === 0.42 ? m.books : m.spines, shelfX, y + 0.08, 1.55);
      content.rotation.y = Math.PI / 2;
      group.add(content);
    }
  }
  group.add(box(0.36, 1.35, 0.03, m.darkWood, shelfX, 0, 1.04));
  group.add(box(0.36, 1.35, 0.03, m.darkWood, shelfX, 0, 2.06));

  // ---------- plantas ----------
  const plant = (x: number, z: number, h: number) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.26, 7), m.pot);
    pot.position.set(x, 0.13, z);
    group.add(pot);
    for (let i = 0; i < 5; i++) {
      const leaf = plane(0.55, h, m.leaves);
      leaf.position.set(x, 0.26 + h / 2, z);
      leaf.rotation.y = (i / 5) * Math.PI;
      leaf.rotation.z = (i % 2 ? 0.12 : -0.12);
      group.add(leaf);
    }
  };
  plant(maxX - 0.4, minZ + 0.35, 1.1);
  plant(minX + 0.3, 1.7, 0.7);

  // ---------- cabos pendurados ----------
  group.add(cable([new THREE.Vector3(-1.9, height, -1.0), new THREE.Vector3(-1.2, height - 0.45, -0.9), new THREE.Vector3(-0.2, height - 0.2, -1.2), new THREE.Vector3(0.6, height - 0.55, -1.6), new THREE.Vector3(1.4, height, -1.9)], m.cable));
  group.add(cable([new THREE.Vector3(maxX - 0.1, height, 0.6), new THREE.Vector3(maxX - 0.25, 1.7, 0.3), new THREE.Vector3(maxX - 0.3, 1.0, -0.2), new THREE.Vector3(maxX - 0.35, benchH + 0.02, -0.4)], m.cable));
  group.add(cable([new THREE.Vector3(-1.6, benchH + 0.1, minZ + 0.4), new THREE.Vector3(-1.4, 0.05, minZ + 0.7), new THREE.Vector3(-0.6, 0.01, minZ + 0.8), new THREE.Vector3(0.3, benchH, minZ + 0.45)], m.cable));

  // ---------- neon interno ----------
  const neonEmissive = { value: 1 };
  const neonPink = ps1Material({ color: 0x220010, emissive: 0xff2e88, emissiveScale: neonEmissive });
  const neonCyan = ps1Material({ color: 0x002022, emissive: 0x1ee8ff, emissiveScale: neonEmissive });
  const neon = new THREE.Group();
  const tube = (mat: THREE.Material, x: number, y: number, w: number, h: number) => { const t = new THREE.Mesh(new THREE.BoxGeometry(0.02, h, w), mat); t.position.set(0, y, x); neon.add(t); };
  // "glifo" abstrato de tubos + moldura retangular
  tube(neonPink, -0.28, 0.0, 0.02, 0.5); tube(neonPink, -0.18, 0.2, 0.22, 0.02); tube(neonPink, -0.18, -0.02, 0.22, 0.02); tube(neonPink, -0.08, 0.0, 0.02, 0.42);
  tube(neonPink, 0.08, 0.22, 0.2, 0.02); tube(neonPink, 0.08, 0.0, 0.02, 0.44); tube(neonPink, 0.06, -0.2, 0.2, 0.02); tube(neonPink, 0.24, 0.05, 0.02, 0.3);
  tube(neonCyan, 0.0, 0.33, 0.72, 0.015); tube(neonCyan, 0.0, -0.33, 0.72, 0.015); tube(neonCyan, -0.36, 0.0, 0.015, 0.66); tube(neonCyan, 0.36, 0.0, 0.015, 0.66);
  const neonBack = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.74, 0.78), m.black);
  neonBack.position.x = -0.02;
  neon.add(neonBack);
  // pendurado na travessa da janela, acima da TV, virado para o quarto
  neon.position.set(-0.95, 1.95, minZ + 0.1);
  neon.rotation.y = -Math.PI / 2 + 0.12;
  group.add(neon);

  // ---------- fita de LED sob a bancada (ciano) ----------
  const stripMat = ps1Material({ color: 0x001a1c, emissive: 0x1ee8ff, emissiveScale: neonEmissive });
  group.add(box(maxX - 0.12 - benchFrontX0, 0.012, 0.012, stripMat, (benchFrontX0 + maxX - 0.12) / 2, benchH - 0.07, minZ + 0.12 + benchD));
  group.add(box(0.012, 0.012, 2.2, stripMat, maxX - 0.12 - benchD, benchH - 0.07, minZ + 0.62 + 1.1));

  // ---------- monitor-terminal ao lado da TV (texto verde) ----------
  const termTex = (() => {
    const c = document.createElement("canvas"); c.width = 48; c.height = 36;
    const g = c.getContext("2d")!;
    g.fillStyle = "#031006"; g.fillRect(0, 0, 48, 36);
    for (let y = 3; y < 34; y += 3) { g.fillStyle = y % 9 === 0 ? "#7dffb0" : "#2bff9a"; g.fillRect(2, y, 4 + ((y * 37) % 38), 1); }
    g.fillStyle = "#2bff9a"; g.fillRect(2, 33, 3, 2);
    const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    return t;
  })();
  const term = new THREE.Group();
  term.add(box(0.3, 0.26, 0.28, m.black, 0, 0, 0));
  const termScreen = plane(0.24, 0.18, ps1Material({ map: termTex, color: 0x000000, emissive: 0xffffff, emissiveMap: termTex, emissiveScale: { value: 0.9 } })); // aparelho: não depende da luz do quarto
  termScreen.position.set(0, 0.13, 0.141);
  term.add(termScreen);
  term.position.set(-1.42, benchH, minZ + 0.36);
  term.rotation.y = 0.12;
  group.add(term);

  // luz do sol e iluminação do quarto ficam a cargo do sistema de luz (lighting.ts)
  void globals;

  return {
    group,
    anchors: { turntable, tv },
    lights: {
      lamp: new THREE.Vector3(-0.2, benchH + 0.32, minZ + 0.42),
      benchGlow: new THREE.Vector3(0.5, benchH + 0.15, minZ + 0.45),
      cityFill: new THREE.Vector3(0.2, 1.6, minZ - 0.6),
      cityFill2: new THREE.Vector3(maxX + 0.6, 1.6, -0.6),
      neon: new THREE.Vector3(-0.95, 1.85, minZ + 0.5),
      strip: new THREE.Vector3(0.2, benchH - 0.15, minZ + 0.8),
    },
    neonEmissive,
    glassMaterials,
    rainMaterials,
    lampEmissive,
    ledEmissive,
  };
}
