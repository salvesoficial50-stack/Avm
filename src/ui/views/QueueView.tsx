import { playback, usePlayback } from "../../app/playback";
import { AFFINITY_WEIGHTS, DIMENSIONS, weightShare } from "../../music/weights";
import { TrackList } from "./TrackList";

const DIM = { artist: "Artista", genre: "Estilo", album: "Álbum", date: "Lançamento" } as const;

/** Fila: manual primeiro; depois a escolha automática, com o motivo (afinidade por dimensão). */
export function QueueView() {
  const pb = usePlayback();
  const why = pb.upNextWhy;
  return (
    <>
      <h4 className="sub">Tocando agora</h4>
      <TrackList items={pb.current ? [{ id: pb.current.videoId, title: pb.current.title, subtitle: pb.current.artist, thumb: pb.current.thumbnailUrl }] : []} empty="Nada tocando." />
      {pb.manual.length > 0 && <>
        <h4 className="sub">Na fila</h4>
        <TrackList items={pb.manual.map((m, i) => ({ id: `${i}`, title: m.title, subtitle: m.artist, thumb: m.thumbnailUrl, right: <button className="icon-btn" aria-label="Remover" onClick={() => playback.removeFromQueue(i)}>×</button> }))} />
      </>}
      <h4 className="sub">Próxima automática</h4>
      {pb.manual.length ? <p className="muted small">Depois da fila, a próxima automática é escolhida pela afinidade.</p> : pb.upNext ? (
        <>
          <TrackList items={[{ id: pb.upNext.videoId, title: pb.upNext.title, subtitle: pb.upNext.artist, thumb: pb.upNext.thumbnailUrl }]} />
          {why && (
            <div className="why">
              <p className="muted small">Afinidade com o que está tocando: <b>{Math.round(why.affinity.score * 100)}%</b> · chance de escolha {Math.max(0.1, Math.round(why.probability * 1000) / 10)}%</p>
              <table>
                <tbody>
                  {DIMENSIONS.map((d) => (
                    <tr key={d}>
                      <td>{DIM[d]}</td>
                      <td className="muted">peso {AFFINITY_WEIGHTS[d]} ({Math.round(weightShare(d) * 100)}%)</td>
                      <td>{why.affinity.sims[d] === null ? <span className="muted">sem dados</span> : `${Math.round((why.affinity.sims[d] as number) * 100)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted small">Histórico: recência ×{why.recency.toFixed(2)}, variedade ×{why.diversity.toFixed(2)}</p>
            </div>
          )}
          <button className="btn small ghost" onClick={() => playback.reroll()}>Sortear outra</button>
        </>
      ) : <p className="empty">Sem músicas curtidas elegíveis ainda.</p>}
    </>
  );
}
