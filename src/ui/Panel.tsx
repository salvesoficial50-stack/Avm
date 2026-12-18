import { ui, useUi } from "../app/store";
import { Icon } from "./icons";
import { SettingsView } from "./views/SettingsView";
import { LibraryView } from "./views/LibraryView";
import { ReviewView } from "./views/ReviewView";
import { SearchView } from "./views/SearchView";
import { HistoryView } from "./views/HistoryView";
import { QuickView } from "./views/QuickView";
import { QueueView } from "./views/QueueView";
import { AmbientView } from "./views/AmbientView";

const TITLES = {
  queue: "Fila", library: "Biblioteca", review: "Curtidas para revisar", search: "Pesquisa",
  quick: "Escolhas Rápidas", history: "Histórico", ambient: "Ambiente do quarto", settings: "Configurações", now: "",
} as const;

const VIEWS = { queue: QueueView, library: LibraryView, review: ReviewView, search: SearchView, quick: QuickView, history: HistoryView, ambient: AmbientView, settings: SettingsView } as const;

export function Panel() {
  const { view, panelOpen } = useUi();
  if (!panelOpen || view === "now") return null;
  const V = VIEWS[view];
  return (
    <aside className="panel" aria-label={TITLES[view]}>
      <header className="panel-head">
        <h2>{TITLES[view]}</h2>
        <button className="icon-btn" aria-label="Fechar" onClick={() => ui.open("now")}><Icon name="close" /></button>
      </header>
      <div className="panel-body"><V /></div>
    </aside>
  );
}
