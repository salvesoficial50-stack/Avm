/**
 * Enquadramento da TV e encaixe do player oficial do YouTube sobre a tela da CRT.
 *
 * Regras do YouTube (Required Minimum Functionality): o player precisa de uma área visível de pelo
 * menos 200×200 px e nada pode ficar por cima dele. Por isso a câmera não é fixa: ela fica no
 * enquadramento amplo do quarto sempre que a tela da TV já aparece grande o bastante e, em janelas
 * menores, aproxima-se da TV só o necessário. O player é então deformado (CSS matrix3d) para coincidir
 * com o quadrilátero da tela em perspectiva.
 *
 * Funções puras, testáveis sem WebGL.
 */

export interface Pt { x: number; y: number; }
export interface Rect { x: number; y: number; w: number; h: number; }

/** Tamanho mínimo exigido pelo YouTube e a margem de segurança usada no enquadramento (px CSS). */
export const YT_MIN_PX = 200;
export const FRAMING_MIN_PX = 212;

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Menor lado do quadrilátero (TL, TR, BR, BL), e a menor "altura"/"largura" entre os lados opostos. */
export function quadMinSide(q: Pt[]): { w: number; h: number } {
  return { w: Math.min(dist(q[0], q[1]), dist(q[3], q[2])), h: Math.min(dist(q[0], q[3]), dist(q[1], q[2])) };
}

export function quadBounds(q: Pt[]): Rect {
  const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** O quadrilátero cabe no retângulo livre (com margem) e respeita o tamanho mínimo? */
export function quadFits(q: Pt[], free: Rect, minPx = FRAMING_MIN_PX, margin = 8): boolean {
  const s = quadMinSide(q);
  if (s.w < minPx || s.h < minPx) return false;
  const b = quadBounds(q);
  return b.x >= free.x + margin && b.y >= free.y + margin && b.x + b.w <= free.x + free.w - margin && b.y + b.h <= free.y + free.h - margin;
}

/**
 * Menor parâmetro s ∈ [0, 1] (0 = quarto inteiro, 1 = perto da TV) em que a tela cabe.
 * `quadAt(s)` projeta a tela para o parâmetro dado. Busca em passos e refina por bisseção.
 */
export function solveFraming(quadAt: (s: number) => Pt[] | null, free: Rect, steps = 32): { s: number; fits: boolean } {
  const ok = (s: number) => { const q = quadAt(s); return !!q && quadFits(q, free); };
  if (ok(0)) return { s: 0, fits: true };
  let lo = 0;
  for (let i = 1; i <= steps; i++) {
    const s = i / steps;
    if (ok(s)) {
      let hi = s;
      for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (ok(m)) hi = m; else lo = m; }
      return { s: hi, fits: true };
    }
    lo = s;
  }
  return { s: 1, fits: false };
}

/**
 * Homografia que leva o retângulo (0,0)-(w,h) ao quadrilátero q (TL, TR, BR, BL),
 * no formato do CSS matrix3d (lista por colunas), com transform-origin 0 0.
 */
export function rectToQuadMatrix3d(w: number, h: number, q: Pt[]): number[] | null {
  // resolve H (3×3, h22 = 1) a partir de 4 correspondências: 8 equações lineares
  const src = [[0, 0], [w, 0], [w, h], [0, h]];
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const { x: u, y: v } = q[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const s = solveLinear(A, b);
  if (!s) return null;
  const [a, bb, c, d, e, f, g, hh] = s;
  return [a, d, 0, g, bb, e, 0, hh, 0, 0, 1, 0, c, f, 0, 1];
}

/** Aplica a matrix3d (por colunas) a um ponto 2D, como o navegador faria. */
export function applyMatrix3d(m: number[], x: number, y: number): Pt {
  const X = m[0] * x + m[4] * y + m[12];
  const Y = m[1] * x + m[5] * y + m[13];
  const W = m[3] * x + m[7] * y + m[15];
  return { x: X / W, y: Y / W };
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * Tamanho-base do elemento do player antes da deformação: o tamanho médio da tela projetada,
 * nunca abaixo do mínimo do YouTube. Assim a deformação fica perto da identidade (texto nítido).
 */
export function baseSize(q: Pt[]): { w: number; h: number } {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return { w: Math.max(YT_MIN_PX, w), h: Math.max(YT_MIN_PX, h) };
}
