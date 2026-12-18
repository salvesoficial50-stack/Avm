import { useState } from "react";
import { library, useLibrary } from "../../app/library";
import { playback } from "../../app/playback";
import { CONTENT_LABEL } from "../../music/classify";
import { libraryQuality } from "../../music/quality";
import { QualityPanel } from "./QualityPanel";

const LABEL = { music_high: "música", music_probable: "música provável", non_music: "não musical", unknown: "não identificado" } as const;

/** Curtidas que não entraram automaticamente na base de recomendações. Nada é apagado da sua conta. */
export function ReviewView() {
  const lib = useLibrary();
  const [tab, setTab] = useState<"review" | "non_music" | "unavailable" | "quality">("review");
  const liked = lib.items.filter((i) => i.row.liked);
  const list = liked.filter((i) =>
    tab === "review" ? !i.recommendable && i.row.available && i.row.userOverride === null && (i.row.musicClass === "music_probable" || i.row.musicClass === "unknown")
    : tab === "non_music" ? i.row.musicClass === "non_music" || i.row.userOverride === "not_music"
    : !i.row.available || i.row.embeddable === false);
  return (
    <>
      <div className="tabs">
        <button className={tab === "review" ? "on" : ""} onClick={() => setTab("review")}>Revisar ({lib.counts.review})</button>
        <button className={tab === "non_music" ? "on" : ""} onClick={() => setTab("non_music")}>Vídeos ({lib.counts.nonMusic})</button>
        <button className={tab === "unavailable" ? "on" : ""} onClick={() => setTab("unavailable")}>Indisponíveis ({lib.counts.unavailable})</button>
        <button className={tab === "quality" ? "on" : ""} onClick={() => setTab("quality")}>Qualidade</button>
      </div>
      {tab === "quality" && <QualityPanel report={libraryQuality(liked.map((i) => ({
        liked: i.row.liked, available: i.row.available && i.row.embeddable !== false, cls: i.row.musicClass, userOverride: i.row.userOverride,
        recommendable: i.recommendable, content: i.content, features: i.features,
      })))} />}
      {tab === "quality" ? null : !list.length ? <p className="empty">Nada nesta lista.</p> : (
        <ul className="review">
          {list.map((i) => (
            <li key={i.row.videoId}>
              <div className="r-head">
                <span className="thumb" style={i.row.thumbnailUrl ? { backgroundImage: `url(${i.row.thumbnailUrl})` } : undefined} />
                <div className="t-meta">
                  <span className="t-title" title={i.row.title}>{i.row.title}</span>
                  <span className="t-sub">{i.row.channelTitle} · {CONTENT_LABEL[i.content]} · {i.row.userOverride ? `marcado por você: ${i.row.userOverride === "music" ? "música" : "não música"}` : `${LABEL[i.row.musicClass]} (${Math.round(i.row.musicConfidence * 100)}%)`}</span>
                </div>
              </div>
              {i.row.available ? (
                <div className="row">
                  <button className="btn small" onClick={() => playback.playVideo(i.row.videoId, "library")}>Ouvir</button>
                  {i.row.userOverride !== "music" && <button className="btn small" onClick={() => library.setOverride(i.row.videoId, "music")}>É música</button>}
                  {i.row.userOverride !== "not_music" && <button className="btn small ghost" onClick={() => library.setOverride(i.row.videoId, "not_music")}>Não é música</button>}
                  {i.row.userOverride && <button className="btn small ghost" onClick={() => library.setOverride(i.row.videoId, null)}>Desfazer</button>}
                </div>
              ) : <p className="muted small">Vídeo privado ou removido pelo dono. O like continua na sua conta.</p>}
              {i.row.embeddable === false && <p className="muted small">O dono do vídeo não permite reprodução fora do YouTube.</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
