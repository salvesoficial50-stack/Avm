import { useEffect, useRef, useState } from "react";
import { Nav } from "./Nav";
import { Panel } from "./Panel";
import { PlayerBar } from "./PlayerBar";
import { Screen } from "./Screen";
import { Stage } from "../scene/Stage";
import { isDesktop } from "../platform/backend";
import { library } from "../app/library";
import { playback } from "../app/playback";
import { account } from "../app/account";
import { environment } from "../app/environment";
import { room, useRoom } from "../app/room";
import { installHotkeys } from "../app/hotkeys";

/**
 * Uma aplicação, duas apresentações: interface normal e Modo Quarto. Cena, player e sessão de
 * reprodução são os mesmos nos dois; no Modo Quarto a interface simplesmente não é renderizada.
 */
export function App() {
  const r = useRoom();
  useEffect(() => {
    const off = installHotkeys();
    void environment.init().catch((e) => console.error("ambiente", e));
    if (isDesktop()) {
      (async () => {
        await library.reload(true);
        await playback.init();
        await account.init();
        await room.init();
      })().catch((e) => console.error("inicialização", e));
    }
    return off;
  }, []);
  return (
    <div className={`app ${r.active ? "room-mode" : ""}`}>
      <Stage />
      {!r.active && <Nav />}
      {!r.active && <Panel />}
      <Screen />
      {!r.active && <PlayerBar />}
      {r.active && <RoomOverlay error={r.error} />}
    </div>
  );
}

/**
 * Comportamento do Modo Quarto sem nenhum elemento permanente na tela:
 * - dica rápida ao entrar (some sozinha), cursor some parado;
 * - duplo clique no quarto sai (alternativa ao teclado);
 * - depois de clicar no player do YouTube, o foco volta para o AVM para que Esc e os atalhos funcionem.
 */
function RoomOverlay({ error }: { error: string | null }) {
  const [hint, setHint] = useState(true);
  const sink = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setHint(false), 3200);
    let idle = 0;
    const wake = () => {
      document.body.classList.remove("cursor-hidden");
      clearTimeout(idle);
      idle = window.setTimeout(() => document.body.classList.add("cursor-hidden"), 2500);
    };
    const onBlur = () => setTimeout(() => {
      if (document.activeElement?.tagName === "IFRAME") { window.focus(); sink.current?.focus(); }
    }, 0);
    const onDbl = (e: MouseEvent) => { if ((e.target as HTMLElement).closest(".stage, .room-overlay")) void room.exit(); };
    window.addEventListener("mousemove", wake);
    window.addEventListener("blur", onBlur);
    window.addEventListener("dblclick", onDbl);
    sink.current?.focus();
    wake();
    return () => {
      clearTimeout(t); clearTimeout(idle);
      document.body.classList.remove("cursor-hidden");
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("dblclick", onDbl);
    };
  }, []);
  return (
    <div className="room-overlay" ref={sink} tabIndex={-1} aria-label="Modo Quarto">
      {(hint || error) && <div className={`room-hint ${hint ? "" : "fade"}`}>{error ?? "Modo Quarto · Esc ou duplo clique para sair"}</div>}
    </div>
  );
}
