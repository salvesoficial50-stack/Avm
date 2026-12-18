import { ui, useUi } from "../app/store";
import { Icon } from "./icons";
import { SettingsView } from "./views/SettingsView";
import { EmptyState } from "./views/EmptyState";

const TITLES = {
  queue: "Fila", library: "Biblioteca", review: "Curtidas para revisar", search: "Pesquisa",
  quick: "Escolhas Rápidas", history: "Histórico", settings: "Configurações", now: "",
} as const;

export function Panel() {
  const { view, panelOpen } = useUi();
  if (!panelOpen) return null;
  return (
    <aside className="panel" aria-label={TITLES[view]}>
      <header className="panel-head">
        <h2>{TITLES[view]}</h2>
        <button className="icon-btn" aria-label="Fechar" onClick={() => ui.open("now")}><Icon name="close" /></button>
      </header>
      <div className="panel-body">
        {view === "settings" ? <SettingsView /> : <EmptyState view={view} />}
      </div>
    </aside>
  );
}
