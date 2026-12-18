import { useEffect, useRef } from "react";
import { player, usePlayer } from "../player/youtube";
import { isDesktop, backend } from "../platform/backend";
import { sceneBridge, type TvScreen } from "../scene/bridge";
import { baseSize, quadBounds, rectToQuadMatrix3d, YT_MIN_PX } from "../scene/framing";

/**
 * Player oficial do YouTube encaixado na tela da TV CRT.
 *
 * - Existe UM player só, criado uma vez e nunca movido no DOM (mover um iframe o recarrega):
 *   trocar de modo, abrir painéis ou redimensionar só muda o transform deste elemento.
 * - O elemento tem tamanho-base ≥ 200×200 px e é deformado (matrix3d) até coincidir com o quadrilátero
 *   da tela em perspectiva; o enquadramento da câmera garante que esse quadrilátero tenha ≥ 200 px
 *   de lado e que nenhuma parte da interface fique por cima.
 * - Sem vídeo carregado, o player fica invisível e a TV 3D mostra a tela desligada.
 * - Se a janela for pequena demais para a TV render 200 px (caso extremo), o player fica centrado
 *   sobre a TV no tamanho mínimo, sem nunca ser reduzido abaixo do exigido.
 */
export function Screen() {
  const host = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const p = usePlayer();

  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    backend.settingsGet<number>("player.volume").catch(() => null).then((v) => {
      if (!cancelled) player.mount(host.current!, typeof v === "number" ? v : 70).catch((e) => console.error(e));
    });
    return () => { cancelled = true; player.unmount(); };
  }, []);

  // segue a tela da TV a cada quadro, direto no DOM (sem re-render do React)
  useEffect(() => {
    const apply = (s: TvScreen | null) => {
      const el = box.current;
      if (!el) return;
      if (!s) { el.style.visibility = "hidden"; return; }
      el.style.visibility = "";
      if (s.fits) {
        const { w, h } = baseSize(s.quad);
        const m = rectToQuadMatrix3d(w, h, s.quad);
        if (m) {
          el.style.width = `${w}px`;
          el.style.height = `${h}px`;
          el.style.transform = `matrix3d(${m.map((v) => v.toFixed(8)).join(",")})`;
          el.dataset.fit = "tv";
          return;
        }
      }
      // fallback: tamanho mínimo, centrado na TV e dentro da área livre
      const b = quadBounds(s.quad);
      const w = Math.max(YT_MIN_PX * (4 / 3), b.w), h = Math.max(YT_MIN_PX, b.h);
      const f = s.free;
      const x = Math.min(Math.max(b.x + b.w / 2 - w / 2, f.x + 4), Math.max(f.x + 4, f.x + f.w - w - 4));
      const y = Math.min(Math.max(b.y + b.h / 2 - h / 2, f.y + 4), Math.max(f.y + 4, f.y + f.h - h - 4));
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.transform = `translate(${x}px, ${y}px)`;
      el.dataset.fit = "min";
    };
    apply(sceneBridge.get());
    const off = sceneBridge.subscribe(() => apply(sceneBridge.get()));
    return () => { off(); };
  }, []);

  return (
    <div ref={box} className={`screen ${p.videoId ? "on" : ""}`} aria-label="Vídeo em reprodução na TV">
      <div className="screen-video" ref={host} />
    </div>
  );
}
