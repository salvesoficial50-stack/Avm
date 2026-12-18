import { useState } from "react";
import { backend, type SearchResult } from "../../platform/backend";
import { useLibrary } from "../../app/library";
import { playback } from "../../app/playback";
import { TrackList } from "./TrackList";

/**
 * Pesquisa geral do YouTube, separada da biblioteca: tocar um resultado NÃO o adiciona às curtidas
 * nem influencia o perfil ou a fila automática. Só um like na sua conta (e a próxima sincronização) faz isso.
 */
export function SearchView() {
  const lib = useLibrary();
  const [q, setQ] = useState("");
  const [musicOnly, setMusicOnly] = useState(true);
  const [res, setRes] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    if (!q.trim()) return;
    setBusy(true); setErr(null);
    try { setRes(await backend.search(q, musicOnly)); } catch (e) { setErr(String((e as Error)?.message ?? e)); }
    setBusy(false);
  };
  return (
    <>
      <form className="search" onSubmit={(e) => { e.preventDefault(); void run(); }}>
        <input placeholder="Músicas, artistas, álbuns, vídeos…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" disabled={busy || !q.trim()}>{busy ? "…" : "Buscar"}</button>
      </form>
      <label className="check"><input type="checkbox" checked={musicOnly} onChange={(e) => setMusicOnly(e.target.checked)} /> Só categoria Música</label>
      <p className="muted small">Resultados da pesquisa não entram nas suas recomendações. Cada busca nova consome cota da API; repetições usam cache por 6 h.</p>
      {err && <p className="warn">{err}</p>}
      {res && (
        <TrackList
          items={res.map((r) => {
            const inLib = lib.byId.get(r.videoId)?.row.liked;
            return { id: r.videoId, title: r.title, subtitle: r.channelTitle, thumb: r.thumbnailUrl, badge: <span className={`chip ${inLib ? "liked" : ""}`}>{inLib ? "nas curtidas" : "novo"}</span> };
          })}
          onPlay={(id) => { const r = res.find((x) => x.videoId === id)!; void playback.playVideo(id, "search", { title: r.title, artist: r.channelTitle, thumbnailUrl: r.thumbnailUrl }); }}
          empty="Nenhum resultado."
        />
      )}
    </>
  );
}
