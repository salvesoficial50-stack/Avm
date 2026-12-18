import { useEffect, useState } from "react";
import { backend, type PlayRow } from "../../platform/backend";
import { usePlayback, playback } from "../../app/playback";
import { TrackList } from "./TrackList";
import { fmtAgo } from "../format";

const ORIGIN = { auto_queue: "fila automática", library: "biblioteca", quick_pick: "escolha rápida", search: "pesquisa", manual_queue: "fila" } as const;

export function HistoryView() {
  const pb = usePlayback();
  const [rows, setRows] = useState<PlayRow[]>([]);
  useEffect(() => { backend.playsRecent(200).then(setRows).catch(() => {}); }, [pb.current?.videoId]);
  return (
    <TrackList
      items={rows.map((r) => ({
        id: `${r.id}`,
        title: r.title ?? r.videoId,
        subtitle: `${fmtAgo(r.startedAt)} · ${ORIGIN[r.origin]}${r.skipped ? " · pulada" : ""}`,
        thumb: `https://i.ytimg.com/vi/${r.videoId}/mqdefault.jpg`,
        badge: r.fromLiked ? null : <span className="chip">fora das curtidas</span>,
      }))}
      onPlay={(id) => { const r = rows.find((x) => `${x.id}` === id)!; void playback.playVideo(r.videoId, r.fromLiked ? "library" : "search", { title: r.title ?? r.videoId, artist: r.channelTitle ?? "", thumbnailUrl: null }); }}
      empty="Nenhuma reprodução registrada ainda."
    />
  );
}
