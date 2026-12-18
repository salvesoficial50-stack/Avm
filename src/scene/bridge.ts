/** Ponte mínima cena → interface: retângulo da tela da TV em pixels CSS (relativo à área da cena). */
export interface Rect { x: number; y: number; w: number; h: number; }
let rect: Rect | null = null;
const subs = new Set<() => void>();
export const sceneBridge = {
  get: () => rect,
  set(r: Rect | null) {
    const same = r && rect && Math.abs(r.x - rect.x) < 0.5 && Math.abs(r.y - rect.y) < 0.5 && Math.abs(r.w - rect.w) < 0.5 && Math.abs(r.h - rect.h) < 0.5;
    if (same || (!r && !rect)) return;
    rect = r;
    subs.forEach((f) => f());
  },
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },
};
