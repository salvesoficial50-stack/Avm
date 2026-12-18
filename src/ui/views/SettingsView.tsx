import { useEffect, useState } from "react";
import { backend, isDesktop } from "../../platform/backend";

export function SettingsView() {
  const [info, setInfo] = useState<{ version: string; schema: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    backend.appInfo().then(setInfo).catch((e) => setErr(String(e?.message ?? e)));
  }, []);
  return (
    <div className="settings">
      <section>
        <h3>Conta do YouTube</h3>
        <p className="muted">Não conectada. A conexão usa o login oficial do Google (OAuth) com permissão somente de leitura.</p>
      </section>
      <section>
        <h3>Sobre</h3>
        {isDesktop() ? (
          info ? <p className="muted">AVM {info.version} · banco v{info.schema}</p> : <p className="muted">{err ?? "Carregando…"}</p>
        ) : (
          <p className="warn">Executando fora do aplicativo desktop: armazenamento e conta indisponíveis.</p>
        )}
      </section>
    </div>
  );
}
