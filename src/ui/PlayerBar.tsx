import { Icon } from "./icons";

/** Barra do player. Os controles só ficam ativos quando há reprodução real (etapa 5). */
export function PlayerBar() {
  return (
    <footer className="player">
      <div className="player-track">
        <div className="cover empty" />
        <div className="meta">
          <div className="title">Nada tocando</div>
          <div className="artist">Conecte sua conta do YouTube em Configurações</div>
        </div>
      </div>
      <div className="player-center">
        <div className="controls">
          <button disabled aria-label="Anterior"><Icon name="prev" /></button>
          <button disabled className="play" aria-label="Reproduzir"><Icon name="play" size={20} /></button>
          <button disabled aria-label="Próxima"><Icon name="next" /></button>
        </div>
        <div className="progress"><span>0:00</span><div className="bar"><div style={{ width: "0%" }} /></div><span>0:00</span></div>
      </div>
      <div className="player-right">
        <div className="up-next"><span className="label">A seguir</span><span className="value">—</span></div>
        <label className="volume"><Icon name="volume" /><input type="range" min={0} max={100} defaultValue={70} disabled aria-label="Volume" /></label>
      </div>
    </footer>
  );
}
