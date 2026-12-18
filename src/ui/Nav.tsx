import { ui, useUi, type View } from "../app/store";
import { Icon } from "./icons";

const ITEMS: { view: View; label: string }[] = [
  { view: "now", label: "Quarto" },
  { view: "queue", label: "Fila" },
  { view: "quick", label: "Escolhas Rápidas" },
  { view: "library", label: "Biblioteca" },
  { view: "review", label: "Curtidas para revisar" },
  { view: "search", label: "Pesquisa" },
  { view: "history", label: "Histórico" },
];

export function Nav() {
  const { view, panelOpen } = useUi();
  const active = (v: View) => (v === "now" ? !panelOpen : panelOpen && view === v);
  return (
    <nav className="nav" aria-label="Navegação">
      <div className="nav-logo" title="AVM">AVM</div>
      {ITEMS.map((i) => (
        <button key={i.view} className={`nav-btn ${active(i.view) ? "on" : ""}`} title={i.label} aria-label={i.label} onClick={() => ui.open(i.view)}>
          <Icon name={i.view} />
        </button>
      ))}
      <div className="nav-spacer" />

      <button className={`nav-btn ${active("settings") ? "on" : ""}`} title="Configurações" aria-label="Configurações" onClick={() => ui.open("settings")}>
        <Icon name="settings" />
      </button>
    </nav>
  );
}
