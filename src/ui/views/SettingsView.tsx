import { useEffect, useState } from "react";
import { backend, isDesktop } from "../../platform/backend";
import { account, useAccount } from "../../app/account";
import { useLibrary } from "../../app/library";
import { room, useRoom, type MonitorInfo } from "../../app/room";
import { HOTKEYS } from "../../app/hotkeys";

export function SettingsView() {
  const a = useAccount();
  const lib = useLibrary();
  const [info, setInfo] = useState<{ version: string; schema: number } | null>(null);
  const [cid, setCid] = useState("");
  const [secret, setSecret] = useState("");
  useEffect(() => { backend.appInfo().then(setInfo).catch(() => {}); }, []);
  if (!isDesktop()) return <p className="warn">Executando fora do aplicativo desktop: armazenamento e conta indisponíveis.</p>;
  const st = a.status;
  return (
    <div className="settings">
      <section>
        <h3>Conta do YouTube</h3>
        {!st ? <p className="muted">Carregando…</p> : !st.configured ? (
          <form className="form" onSubmit={(e) => { e.preventDefault(); void account.configure(cid, secret); }}>
            <p className="muted">
              O AVM usa o login oficial do Google com permissão <b>somente leitura</b>. Crie um cliente OAuth do tipo
              "App para computador" no seu projeto do Google Cloud (guia na documentação do AVM) e cole aqui.
              O secret fica no Cofre de Credenciais do Windows.
            </p>
            <label>Client ID<input value={cid} onChange={(e) => setCid(e.target.value)} placeholder="…apps.googleusercontent.com" spellCheck={false} /></label>
            <label>Client secret<input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" spellCheck={false} /></label>
            <button className="btn" disabled={!cid || !secret}>Salvar</button>
          </form>
        ) : !st.connected || st.needsReconnect ? (
          <div className="form">
            <p className={st.needsReconnect ? "warn" : "muted"}>
              {st.needsReconnect
                ? "O Google recusou o login salvo (expirou ou foi revogado). Se o seu app no Google Cloud está em modo Teste, isso acontece a cada 7 dias."
                : "Cliente configurado. Conecte sua conta: o navegador abrirá a página de autorização do Google."}
            </p>
            <button className="btn" onClick={() => account.connect()} disabled={!!a.syncing}>{st.needsReconnect ? "Reconectar" : "Conectar conta do YouTube"}</button>
          </div>
        ) : (
          <div className="form">
            <p className="ok">Conectada (somente leitura).</p>
            <dl className="stats">
              <dt>Curtidas sincronizadas</dt><dd>{lib.counts.liked}</dd>
              <dt>Músicas na base de recomendações</dt><dd>{lib.counts.music}</dd>
              <dt>Para revisar</dt><dd>{lib.counts.review}</dd>
              <dt>Não musicais</dt><dd>{lib.counts.nonMusic}</dd>
              <dt>Indisponíveis</dt><dd>{lib.counts.unavailable}</dd>
              <dt>Última sincronização</dt>
              <dd>{a.lastSync ? `${new Date(a.lastSync.startedAt).toLocaleString("pt-BR")} · ${a.lastSync.status === "ok" ? `+${a.lastSync.added} / −${a.lastSync.removed}` : "falhou"}` : "nunca"}</dd>
            </dl>
            <div className="row">
              <button className="btn" onClick={() => account.sync()} disabled={!!a.syncing}>Sincronizar agora</button>
              <button className="btn ghost" onClick={() => account.disconnect()}>Desconectar</button>
            </div>
          </div>
        )}
        {a.syncing && <p className="muted">{a.syncing}</p>}
        {a.enriching && <p className="muted">Identificando no MusicBrainz… {a.enriching.done} feitas, {a.enriching.matched} reconhecidas</p>}
        {a.error && <p className="warn">{a.error}</p>}
      </section>
      <RoomSettings />
      <section>
        <h3>Sobre</h3>
        <p className="muted">AVM {info?.version ?? "…"} · banco v{info?.schema ?? "…"}</p>
        <p className="muted">Metadados musicais: YouTube Data API e MusicBrainz. Reprodução pelo player oficial do YouTube.</p>
      </section>
    </div>
  );
}

function RoomSettings() {
  const r = useRoom();
  const [mons, setMons] = useState<MonitorInfo[] | null>(null);
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    room.monitors().then(setMons).catch(() => setMons([]));
    room.currentKey().then(setHere).catch(() => {});
  }, []);
  const known = !r.monitor || mons?.some((m) => m.key === r.monitor);
  return (
    <section>
      <h3>Modo Quarto</h3>
      <div className="form">
        <label>
          Monitor
          <select value={r.monitor ?? ""} onChange={(e) => room.setMonitor(e.target.value || null)}>
            <option value="">O monitor onde a janela estiver</option>
            {mons?.map((m) => <option key={m.key} value={m.key}>{m.label}{m.key === here ? " · janela aqui" : ""}</option>)}
            {!known && <option value={r.monitor!}>Monitor salvo (desconectado)</option>}
          </select>
        </label>
        {!known && <p className="warn small">O monitor escolhido não está conectado agora; o Modo Quarto usará o monitor da janela.</p>}
        <label className="check"><input type="checkbox" checked={r.startImmersive} onChange={(e) => room.setStartImmersive(e.target.checked)} /> Abrir o AVM já no Modo Quarto</label>
        <button className="btn ghost small" onClick={() => void room.enter()}>Entrar no Modo Quarto</button>
      </div>
      <h3>Atalhos</h3>
      <dl className="hotkeys">
        {HOTKEYS.flatMap((h) => [<dt key={h.keys}><kbd>{h.keys}</kbd></dt>, <dd key={h.keys + "-d"}>{h.action}</dd>])}
      </dl>
      <p className="muted small">No Modo Quarto, um duplo clique no quarto também sai.</p>
    </section>
  );
}
