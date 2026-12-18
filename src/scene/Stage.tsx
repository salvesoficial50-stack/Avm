import { useEffect, useRef } from "react";
import { createRoomRenderer } from "./engine";

/** Hospeda a cena 3D. A cena é um sistema separado; aqui só montamos/desmontamos. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const r = createRoomRenderer(host.current!);
    return () => r.dispose();
  }, []);
  return <div className="stage" ref={host} />;
}
