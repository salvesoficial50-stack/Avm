import type { View } from "../../app/store";

const TEXT: Partial<Record<View, string>> = {
  queue: "A fila automática aparece aqui quando a biblioteca de curtidas estiver sincronizada.",
  library: "Nenhuma curtida sincronizada ainda. Conecte sua conta do YouTube em Configurações.",
  review: "Curtidas que não foram identificadas com segurança como música aparecem aqui para você revisar.",
  search: "A pesquisa geral do YouTube fica disponível depois de conectar a conta.",
  quick: "As Escolhas Rápidas nascem do seu uso real no AVM. Ainda não há reproduções registradas.",
  history: "Nenhuma reprodução registrada ainda.",
};

export function EmptyState({ view }: { view: View }) {
  return <p className="empty">{TEXT[view]}</p>;
}
