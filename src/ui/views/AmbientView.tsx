import { useEffect, useState } from "react";
import { environment, PERIOD_LABEL, useEnvironment } from "../../app/environment";
import { formatHHMM, parseHHMM, type Period } from "../../scene/daycycle";
import { Icon } from "../icons";

const MODES: { mode: "auto" | Period; label: string }[] = [
  { mode: "auto", label: "Automático" },
  { mode: "day", label: "Dia" },
  { mode: "dusk", label: "Anoitecer" },
  { mode: "night", label: "Noite" },
];

/** Controles do ambiente: luz artificial, modo automático/manual e horários de cada período. */
export function AmbientView() {
  const env = useEnvironment();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const iv = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(iv); }, []);
  const [draft, setDraft] = useState(() => ({ day: formatHHMM(env.schedule.day), dusk: formatHHMM(env.schedule.dusk), night: formatHHMM(env.schedule.night) }));
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => setDraft({ day: formatHHMM(env.schedule.day), dusk: formatHHMM(env.schedule.dusk), night: formatHHMM(env.schedule.night) }), [env.schedule]);
  const period = environment.currentPeriod(now);

  const save = () => {
    const d = parseHHMM(draft.day), k = parseHHMM(draft.dusk), n = parseHHMM(draft.night);
    if (d === null || k === null || n === null) { setErr("Use o formato HH:MM (por exemplo 17:30)."); return; }
    const e = environment.setSchedule({ day: d, dusk: k, night: n });
    setErr(e); setSaved(!e);
    if (!e) setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="ambient settings">
      <section>
        <h3>Luz do quarto</h3>
        <button className={`switch ${env.lights ? "on" : ""}`} role="switch" aria-checked={env.lights} onClick={() => environment.toggleLights()}>
          <Icon name={env.lights ? "light" : "lightOff"} />
          <span>{env.lights ? "Luzes acesas" : "Luzes apagadas"}</span>
          <kbd>L</kbd>
        </button>
        <p className="muted small">Liga e desliga só a iluminação artificial (luminária, neon e LEDs). O céu, a cidade e a luz da janela seguem o horário.</p>
      </section>

      <section>
        <h3>Período</h3>
        <p className="now-period"><Icon name={period} /> Agora: <b>{PERIOD_LABEL[period]}</b> · {env.mode === "auto" ? "seguindo o relógio" : "fixo (manual)"}</p>
        <div className="segmented" role="radiogroup" aria-label="Modo do ambiente">
          {MODES.map((m) => (
            <button key={m.mode} role="radio" aria-checked={env.mode === m.mode} className={env.mode === m.mode ? "on" : ""} onClick={() => environment.setMode(m.mode)}>
              {m.label}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3>Horários (modo automático)</h3>
        <form className="schedule" onSubmit={(e) => { e.preventDefault(); save(); }}>
          {(["day", "dusk", "night"] as const).map((k) => (
            <label key={k}>
              <span><Icon name={k} size={15} /> {PERIOD_LABEL[k]} começa às</span>
              <input type="time" value={draft[k]} onChange={(e) => { setDraft({ ...draft, [k]: e.target.value }); setErr(null); }} required />
            </label>
          ))}
          {err && <p className="warn small">{err}</p>}
          <div className="row">
            <button className="btn small">Salvar horários</button>
            <button type="button" className="btn small ghost" onClick={() => { environment.resetSchedule(); setErr(null); }}>Padrão (07:00 · 17:30 · 19:00)</button>
            {saved && <span className="ok small">Salvo</span>}
          </div>
        </form>
        <p className="muted small">As transições são suaves e terminam no horário escolhido. Um período pode atravessar a meia-noite.</p>
      </section>
    </div>
  );
}
