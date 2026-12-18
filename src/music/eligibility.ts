import type { MusicClass } from "./types";

/** Estado de uma faixa da biblioteca em relação às curtidas e à classificação. */
export interface LibraryStatus {
  liked: boolean; // presente na playlist de curtidas na última sincronização
  available: boolean; // vídeo não privado/removido e incorporável
  cls: MusicClass;
  userOverride: "music" | "not_music" | null;
}

/** Regra fundamental: só música curtida, classificada com alta confiança (ou confirmada por você), entra nas recomendações. */
export function isRecommendable(s: LibraryStatus): boolean {
  if (!s.liked || !s.available) return false;
  if (s.userOverride === "not_music") return false;
  if (s.userOverride === "music") return true;
  return s.cls === "music_high";
}
