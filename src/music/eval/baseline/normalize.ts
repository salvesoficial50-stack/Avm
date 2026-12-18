// CÓPIA CONGELADA do classificador da versão 0.1 (commit 994b3bd…b866ae5), usada só para a avaliação comparativa.
/** Normalização de nomes para comparação (artistas, álbuns, títulos). */
export function normalizeKey(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\b(the)\b/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Remove sufixos comuns de álbum que não mudam a identidade (Deluxe, Remastered...). */
export function normalizeAlbumKey(album: string, primaryArtist?: string): string {
  const base = album
    .replace(/\s*[([](?:[^)\]]*?)(deluxe|remaster(?:ed)?|expanded|anniversary|bonus|edition|version)[^)\]]*[)\]]/gi, "")
    .replace(/\s*-\s*(deluxe|remaster(?:ed)?)(\s+\w+)*$/i, "");
  const k = normalizeKey(base);
  return primaryArtist ? `${normalizeKey(primaryArtist)}::${k}` : k;
}
