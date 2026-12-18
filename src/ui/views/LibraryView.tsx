import { useMemo, useState } from "react";
import { useLibrary } from "../../app/library";
import { playback } from "../../app/playback";
import { genreLabel } from "../../music/genres";
import { TrackList } from "./TrackList";

export function LibraryView() {
  const lib = useLibrary();
  const [q, setQ] = useState("");
  const items = useMemo(() => {
    const n = q.trim().toLowerCase();
    return lib.items
      .filter((i) => i.row.liked && i.recommendable)
      .filter((i) => !n || `${i.display.title} ${i.display.artist} ${i.display.album ?? ""}`.toLowerCase().includes(n))
      .map((i) => ({
        id: i.row.videoId,
        title: i.display.title,
        subtitle: [i.display.artist, i.display.album, i.display.year].filter(Boolean).join(" · "),
        thumb: i.row.thumbnailUrl,
        badge: i.features.genres.length ? <span className="chips">{i.features.genres.slice(0, 3).map((g) => <span key={g.value} className="chip">{genreLabel(g.value)}</span>)}</span> : null,
      }));
  }, [lib, q]);
  return (
    <>
      <input className="filter" placeholder={`Filtrar ${lib.counts.music} músicas curtidas`} value={q} onChange={(e) => setQ(e.target.value)} />
      <TrackList items={items} onPlay={(id) => playback.playVideo(id, "library")} empty={lib.loaded ? "Nenhuma música curtida identificada ainda. Conecte e sincronize sua conta em Configurações." : "Carregando…"} />
    </>
  );
}
