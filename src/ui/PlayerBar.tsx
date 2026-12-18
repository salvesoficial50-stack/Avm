import { useEffect, useState } from "react";
import { usePlayer, player } from "../player/youtube";
import { playback, usePlayback } from "../app/playback";
import { backend } from "../platform/backend";
import { Icon } from "./icons";
import { fmtTime } from "./format";
import { environment, PERIOD_LABEL, useEnvironment } from "../app/environment";
import { room } from "../app/room";
import { ui } from "../app/store";

export function PlayerBar() {
  const p = usePlayer();
  const pb = usePlayback();
  const cur = pb.current;
  const pct = p.duration ? (p.currentTime / p.duration) * 100 : 0;
  const has = !!cur && p.ready;
  const env = useEnvironment();
  const [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(iv); }, []);
  const period = environment.currentPeriod();
  return (
    <footer className="player">
      <div className="player-track">
        <div className="meta">
          <div className="title" title={cur?.title}>{cur?.title ?? "Nada tocando"}</div>
          <div className="artist">
            {pb.notice ? <span className="warn">{pb.notice}</span> : cur ? (
              <>
                {cur.artist}
                {!pb.currentIsLibrary && <span className="badge" title="Fora das suas curtidas: não influencia recomendações">fora da biblioteca</span>}
              </>
            ) : "Escolha algo na biblioteca ou dê play"}
          </div>
        </div>
      </div>
      <div className="player-center">
        <div className="controls">
          <button disabled={!has} onClick={() => playback.prev()} aria-label="Anterior" title="Anterior"><Icon name="prev" /></button>
          <button
            className="play"
            disabled={!p.ready}
            onClick={() => (cur ? player.toggle() : playback.next(false))}
            aria-label={p.phase === "playing" ? "Pausar" : "Reproduzir"}
            title={p.phase === "playing" ? "Pausar" : "Reproduzir"}
          >
            <Icon name={p.phase === "playing" ? "pause" : "play"} size={20} />
          </button>
          <button disabled={!p.ready} onClick={() => playback.next(true)} aria-label="Próxima" title="Próxima"><Icon name="next" /></button>
        </div>
        <div className="progress">
          <span>{fmtTime(p.currentTime)}</span>
          <div
            className="bar"
            role="slider"
            aria-label="Progresso"
            aria-valuemin={0}
            aria-valuemax={Math.round(p.duration)}
            aria-valuenow={Math.round(p.currentTime)}
            onClick={(e) => {
              if (!p.duration) return;
              const r = e.currentTarget.getBoundingClientRect();
              player.seek(((e.clientX - r.left) / r.width) * p.duration);
            }}
          >
            <div style={{ width: `${pct}%` }} />
          </div>
          <span>{fmtTime(p.duration)}</span>
        </div>
      </div>
      <div className="player-right">
        <div className="up-next" title={pb.upNext ? `${pb.upNext.title} · ${pb.upNext.artist}` : undefined}>
          <span className="label">A seguir</span>
          <span className="value">{pb.upNext ? `${pb.upNext.title} · ${pb.upNext.artist}` : "—"}</span>
        </div>
        <div className="env-quick">
          <button className={`icon-btn ${env.lights ? "lit" : ""}`} onClick={() => environment.toggleLights()} title={env.lights ? "Apagar a luz do quarto (L)" : "Acender a luz do quarto (L)"} aria-label="Luz do quarto" aria-pressed={env.lights}>
            <Icon name={env.lights ? "light" : "lightOff"} />
          </button>
          <button className="period-chip" onClick={() => ui.open("ambient")} title="Ambiente do quarto: período e horários">
            <Icon name={period} size={15} /> {PERIOD_LABEL[period]}{env.mode === "auto" ? "" : " · fixo"}
          </button>
        </div>
        <label className="volume">
          <Icon name="volume" />
          <input
            type="range" min={0} max={100} value={p.volume} disabled={!p.ready} aria-label="Volume"
            onChange={(e) => { player.setVolume(+e.target.value); backend.settingsSet("player.volume", +e.target.value).catch(() => {}); }}
          />
        </label>
        <button className="room-enter" onClick={() => void room.enter()} title="Só o quarto, em tela cheia. Sair: Esc ou duplo clique (atalho: F11 ou Q)">
          <Icon name="room" size={16} /> <span>Modo Quarto</span>
        </button>
      </div>
    </footer>
  );
}
