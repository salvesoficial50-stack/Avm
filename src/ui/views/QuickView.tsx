import { useMemo } from "react";
import { useLibrary } from "../../app/library";
import { playback, usePlayback } from "../../app/playback";
import { buildQuickPicks } from "../../music/quickpicks";

export function QuickView() {
  const lib = useLibrary();
  const pb = usePlayback();
  const picks = useMemo(() => buildQuickPicks(lib.eligible, pb.history, Date.now()), [lib.eligible, pb.history]);
  if (!picks.length) return <p className="empty">As Escolhas Rápidas nascem do seu uso real no AVM, só com músicas curtidas. Ouça algumas faixas e elas aparecem aqui.</p>;
  return (
    <div className="picks">
      {picks.map((p) => (
        <section key={p.id} className="pick">
          <header>
            <div>
              <h4>{p.title}</h4>
              <p className="muted small">{p.reason}</p>
            </div>
            <button className="btn small" onClick={() => {
              const [first, ...rest] = p.trackIds;
              for (const id of rest.slice(0, 20)) {
                const it = lib.byId.get(id);
                if (it) playback.enqueue({ videoId: id, title: it.display.title, artist: it.display.artist, thumbnailUrl: it.row.thumbnailUrl, origin: "quick_pick" });
              }
              void playback.playVideo(first, "quick_pick");
            }}>Tocar</button>
          </header>
          <div className="covers">
            {p.trackIds.slice(0, 6).map((id) => {
              const it = lib.byId.get(id);
              return <button key={id} className="cover-sm" title={it ? `${it.display.title} · ${it.display.artist}` : id} style={it?.row.thumbnailUrl ? { backgroundImage: `url(${it.row.thumbnailUrl})` } : undefined} onClick={() => playback.playVideo(id, "quick_pick")} />;
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
