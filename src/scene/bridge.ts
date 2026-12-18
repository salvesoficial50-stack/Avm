/**
 * Ponte mínima cena → interface: o quadrilátero da tela da TV em pixels CSS (relativo à cena),
 * se o enquadramento conseguiu deixá-lo com o tamanho mínimo do player, e a área livre usada.
 */
import type { Pt, Rect } from "./framing";

export interface TvScreen {
  quad: Pt[]; // TL, TR, BR, BL
  fits: boolean;
  /** câmera ainda animando até o enquadramento */
  settling: boolean;
  free: Rect;
}

const near = (a: Pt[], b: Pt[]) => a.every((p, i) => Math.abs(p.x - b[i].x) < 0.05 && Math.abs(p.y - b[i].y) < 0.05);

let cur: TvScreen | null = null;
const subs = new Set<() => void>();
export const sceneBridge = {
  get: () => cur,
  set(r: TvScreen | null) {
    if (!r && !cur) return;
    if (r && cur && r.fits === cur.fits && r.settling === cur.settling && near(r.quad, cur.quad)) return;
    cur = r;
    subs.forEach((f) => f());
  },
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },
};
