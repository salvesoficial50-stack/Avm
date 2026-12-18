/**
 * Taxonomia de estilos do AVM.
 *
 * Grafo dirigido filho → pais (um estilo pode ter mais de um pai: nu metal é metal alternativo,
 * metal alternativo descende de metal e de rock alternativo). A similaridade entre dois estilos
 * depende da distância no grafo não dirigido. Não existe uma raiz comum: estilos de famílias
 * diferentes (ex. jazz × trap) têm similaridade 0 — não tratamos todos os gêneros como equivalentes.
 */
export interface GenreNode {
  id: string;
  label: string;
  parents: string[];
  aliases?: string[];
}

const G: GenreNode[] = [
  // Hip-hop
  { id: "hip-hop", label: "Hip-hop", parents: [], aliases: ["hip hop", "hiphop", "hip hop music", "rap music"] },
  { id: "rap", label: "Rap", parents: ["hip-hop"], aliases: ["rapper"] },
  { id: "trap", label: "Trap", parents: ["hip-hop"], aliases: ["trap music", "trap rap"] },
  { id: "boom-bap", label: "Boom bap", parents: ["hip-hop"] },
  { id: "nerdcore", label: "Rap geek", parents: ["rap"], aliases: ["rap geek", "rapgeek", "geek rap", "geek", "nerdcore hip hop", "nerd rap", "rap nerd", "anime rap", "rap anime", "rap de anime", "rap otaku", "otaku rap", "trap geek", "trapgeek"] },
  { id: "cloud-rap", label: "Cloud rap", parents: ["rap"], aliases: ["cloud rap"] },
  { id: "plugg", label: "Plugg", parents: ["trap"], aliases: ["pluggnb", "plugg"] },
  { id: "brazilian-trap", label: "Trap nacional", parents: ["trap", "brazilian-hip-hop"], aliases: ["trap brasileiro", "trap nacional", "brazilian trap", "trap br"] },
  { id: "instrumental-hip-hop", label: "Hip-hop instrumental", parents: ["hip-hop", "instrumental"], aliases: ["instrumental hip hop", "beat tape", "type beat"] },
  { id: "drill", label: "Drill", parents: ["trap"], aliases: ["uk drill", "brooklyn drill"] },
  { id: "conscious-hip-hop", label: "Rap consciente", parents: ["rap"], aliases: ["conscious hip hop", "rap consciente", "political hip hop"] },
  { id: "lo-fi-hip-hop", label: "Lo-fi hip-hop", parents: ["hip-hop"], aliases: ["lofi", "lo-fi", "lofi hip hop", "chillhop"] },
  { id: "brazilian-hip-hop", label: "Rap nacional", parents: ["rap"], aliases: ["rap nacional", "brazilian hip hop", "rap brasileiro", "hip hop brasileiro"] },
  { id: "emo-rap", label: "Emo rap", parents: ["rap", "emo"], aliases: ["emo rap", "sad rap"] },
  { id: "rap-rock", label: "Rap rock", parents: ["rap", "alternative-rock"], aliases: ["rap rock", "rapcore"] },
  { id: "phonk", label: "Phonk", parents: ["hip-hop"], aliases: ["drift phonk"] },
  // Rock
  { id: "rock", label: "Rock", parents: [], aliases: ["rock music", "rock and roll", "rock n roll"] },
  { id: "alternative-rock", label: "Rock alternativo", parents: ["rock"], aliases: ["alternative rock", "alternative", "alt rock", "rock alternativo"] },
  { id: "indie-rock", label: "Indie rock", parents: ["alternative-rock"], aliases: ["indie rock", "indie"] },
  { id: "pop-rock", label: "Pop rock", parents: ["rock", "pop"], aliases: ["pop rock", "pop/rock"] },
  { id: "punk", label: "Punk", parents: ["rock"], aliases: ["punk rock", "punk music"] },
  { id: "pop-punk", label: "Pop punk", parents: ["punk", "pop-rock"], aliases: ["pop punk"] },
  { id: "post-punk", label: "Pós-punk", parents: ["punk"], aliases: ["post punk", "post-punk"] },
  { id: "hardcore-punk", label: "Hardcore", parents: ["punk"], aliases: ["hardcore punk", "hardcore"] },
  { id: "emo", label: "Emo", parents: ["punk", "alternative-rock"], aliases: ["emocore", "midwest emo"] },
  { id: "grunge", label: "Grunge", parents: ["alternative-rock"] },
  { id: "math-rock", label: "Math rock", parents: ["indie-rock"], aliases: ["math rock", "midwest"] },
  { id: "garage-rock", label: "Garage rock", parents: ["rock"], aliases: ["garage rock", "garage punk"] },
  { id: "post-grunge", label: "Post-grunge", parents: ["grunge"], aliases: ["post grunge"] },
  { id: "hard-rock", label: "Hard rock", parents: ["rock"], aliases: ["hard rock"] },
  { id: "j-rock", label: "J-rock", parents: ["rock", "j-pop-family"], aliases: ["j rock", "jrock", "japanese rock", "visual kei"] },
  { id: "progressive-rock", label: "Rock progressivo", parents: ["rock"], aliases: ["progressive rock", "prog rock", "prog"] },
  { id: "psychedelic-rock", label: "Rock psicodélico", parents: ["rock"], aliases: ["psychedelic rock", "psychedelic"] },
  { id: "shoegaze", label: "Shoegaze", parents: ["alternative-rock"], aliases: ["dream pop"] },
  { id: "brazilian-rock", label: "Rock nacional", parents: ["rock"], aliases: ["rock nacional", "brazilian rock", "rock brasileiro"] },
  // Metal
  { id: "metal", label: "Metal", parents: [], aliases: ["heavy metal", "heavy metal music", "metal music"] },
  { id: "alternative-metal", label: "Metal alternativo", parents: ["metal", "alternative-rock"], aliases: ["alternative metal", "alt metal"] },
  { id: "nu-metal", label: "Nu metal", parents: ["alternative-metal"], aliases: ["nu metal", "nü metal", "numetal"] },
  { id: "metalcore", label: "Metalcore", parents: ["metal", "hardcore-punk"], aliases: ["metalcore", "post-hardcore", "post hardcore"] },
  { id: "thrash-metal", label: "Thrash metal", parents: ["metal"], aliases: ["thrash metal", "thrash"] },
  { id: "death-metal", label: "Death metal", parents: ["metal"], aliases: ["death metal", "melodic death metal"] },
  { id: "black-metal", label: "Black metal", parents: ["metal"], aliases: ["black metal"] },
  { id: "industrial-metal", label: "Metal industrial", parents: ["metal", "industrial"], aliases: ["industrial metal"] },
  { id: "djent", label: "Djent", parents: ["metal"], aliases: ["progressive metal", "prog metal"] },
  // Pop
  { id: "pop", label: "Pop", parents: [], aliases: ["pop music"] },
  { id: "j-pop-family", label: "Música japonesa", parents: [], aliases: ["japanese music"] },
  { id: "j-pop", label: "J-pop", parents: ["pop", "j-pop-family"], aliases: ["j pop", "jpop"] },
  { id: "city-pop", label: "City pop", parents: ["j-pop"], aliases: ["city pop"] },
  { id: "latin-pop", label: "Pop latino", parents: ["pop", "latin"], aliases: ["latin pop"] },
  { id: "k-pop", label: "K-pop", parents: ["pop"], aliases: ["k pop", "kpop"] },
  { id: "synth-pop", label: "Synth-pop", parents: ["pop", "electronic"], aliases: ["synthpop", "synth pop", "electropop"] },
  { id: "indie-pop", label: "Indie pop", parents: ["pop", "indie-rock"], aliases: ["indie pop", "bedroom pop"] },
  { id: "dance-pop", label: "Dance pop", parents: ["pop", "electronic"], aliases: ["dance pop", "dance-pop"] },
  { id: "rnb", label: "R&B", parents: [], aliases: ["r&b", "rnb", "rhythm and blues", "contemporary r&b", "contemporary r and b", "soul", "soul music", "neo soul"] },
  // Eletrônica
  { id: "electronic", label: "Música eletrônica", parents: [], aliases: ["electronic music", "electronica", "eletronica", "musica eletronica", "edm", "electronic dance music"] },
  { id: "house", label: "House", parents: ["electronic"], aliases: ["house music", "deep house", "tech house"] },
  { id: "techno", label: "Techno", parents: ["electronic"] },
  { id: "drum-and-bass", label: "Drum and bass", parents: ["electronic"], aliases: ["drum and bass", "dnb", "d&b", "jungle", "liquid funk"] },
  { id: "dubstep", label: "Dubstep", parents: ["electronic"], aliases: ["brostep", "riddim"] },
  { id: "synthwave", label: "Synthwave", parents: ["electronic"], aliases: ["retrowave", "outrun", "darksynth", "vaporwave"] },
  { id: "chiptune", label: "Chiptune", parents: ["electronic", "video-game-music"], aliases: ["chiptune", "8-bit", "8 bit", "chipmusic"] },
  { id: "future-bass", label: "Future bass", parents: ["electronic"], aliases: ["future bass"] },
  { id: "hardstyle", label: "Hardstyle", parents: ["electronic"], aliases: ["hardstyle", "hard dance"] },
  { id: "eurobeat", label: "Eurobeat", parents: ["electronic"], aliases: ["eurobeat", "eurodance"] },
  { id: "uk-garage", label: "UK garage", parents: ["electronic"], aliases: ["uk garage", "2-step", "2 step", "speed garage"] },
  { id: "breakbeat", label: "Breakbeat", parents: ["electronic"], aliases: ["breakbeat", "breaks", "big beat"] },
  { id: "ambient", label: "Ambient", parents: ["electronic"], aliases: ["ambient music"] },
  { id: "industrial", label: "Industrial", parents: ["electronic"], aliases: ["industrial music", "ebm"] },
  { id: "trance", label: "Trance", parents: ["electronic"], aliases: ["trance music", "psytrance"] },
  { id: "hyperpop", label: "Hyperpop", parents: ["electronic", "pop"], aliases: ["digicore"] },
  // Outras famílias
  { id: "jazz", label: "Jazz", parents: [], aliases: ["jazz music"] },
  { id: "blues", label: "Blues", parents: [], aliases: ["blues music"] },
  { id: "classical", label: "Clássica", parents: [], aliases: ["classical music", "musica classica", "orchestral"] },
  { id: "soundtrack", label: "Trilha sonora", parents: [], aliases: ["soundtrack", "ost", "trilha sonora", "soundtracks"] },
  { id: "film-score", label: "Trilha de cinema", parents: ["soundtrack", "classical"], aliases: ["film score", "film soundtrack", "movie soundtrack", "score", "original score", "orchestral soundtrack"] },
  { id: "video-game-music", label: "Música de videogame", parents: ["soundtrack"], aliases: ["video game music", "game music", "vgm", "game soundtrack", "video game soundtrack"] },
  { id: "anime-music", label: "Música de anime", parents: ["soundtrack", "j-pop-family"], aliases: ["anisong", "anime song", "anime opening", "anime ending", "anime soundtrack", "anime music", "anime"] },
  { id: "instrumental", label: "Música instrumental", parents: [], aliases: ["instrumental", "instrumental music", "instrumentals"] },
  { id: "christian", label: "Gospel / cristã", parents: [], aliases: ["christian music", "gospel", "gospel music", "worship", "louvor", "christian"] },
  { id: "country", label: "Country", parents: [], aliases: ["country music"] },
  { id: "folk", label: "Folk", parents: [], aliases: ["folk music", "indie folk"] },
  { id: "reggae", label: "Reggae", parents: [], aliases: ["reggae music", "dancehall"] },
  { id: "latin", label: "Latina", parents: [], aliases: ["latin music", "latin pop"] },
  { id: "reggaeton", label: "Reggaeton", parents: ["latin"], aliases: ["reggaeton", "reggaetón"] },
  { id: "brazilian", label: "Música brasileira", parents: [], aliases: ["music of brazil", "musica brasileira"] },
  { id: "mpb", label: "MPB", parents: ["brazilian"], aliases: ["musica popular brasileira"] },
  { id: "funk-br", label: "Funk brasileiro", parents: ["brazilian"], aliases: ["funk carioca", "baile funk", "brazilian funk", "funk brasileiro", "funk br", "funk brasil", "funk paulista", "funk mandelão", "funk mandelao", "funk consciente"] },
  { id: "sertanejo", label: "Sertanejo", parents: ["brazilian"] },
  { id: "samba", label: "Samba", parents: ["brazilian"] },
  { id: "pagode", label: "Pagode", parents: ["samba"], aliases: ["pagode"] },
  { id: "bossa-nova", label: "Bossa nova", parents: ["mpb", "jazz"], aliases: ["bossa nova"] },
  { id: "forro", label: "Forró", parents: ["brazilian"], aliases: ["forro", "forró", "piseiro", "xote", "baiao", "baião"] },
  { id: "axe", label: "Axé", parents: ["brazilian"], aliases: ["axe", "axé"] },
  { id: "brega-funk", label: "Brega funk", parents: ["funk-br"], aliases: ["brega funk", "brega"] },
  { id: "funk", label: "Funk", parents: ["rnb"], aliases: ["funk music"] },
];

const BY_ID = new Map(G.map((g) => [g.id, g]));

function aliasKey(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/[^a-z0-9&]+/g, " ")
    .trim();
}

const ALIAS = new Map<string, string>();
for (const g of G) {
  ALIAS.set(aliasKey(g.id), g.id);
  ALIAS.set(aliasKey(g.label), g.id);
  for (const a of g.aliases ?? []) ALIAS.set(aliasKey(a), g.id);
}

/** Converte um rótulo externo (tag MusicBrainz/Last.fm, URL de tópico da Wikipédia) num id da taxonomia, ou null. */
export function resolveGenre(raw: string): string | null {
  let s = raw;
  const wiki = /wikipedia\.org\/wiki\/(.+)$/.exec(raw);
  if (wiki) s = decodeURIComponent(wiki[1]);
  return ALIAS.get(aliasKey(s)) ?? null;
}

export function genreLabel(id: string): string {
  return BY_ID.get(id)?.label ?? id;
}

export function allGenres(): readonly GenreNode[] {
  return G;
}

// Grafo não dirigido para distâncias.
const ADJ = new Map<string, Set<string>>();
for (const g of G) {
  if (!ADJ.has(g.id)) ADJ.set(g.id, new Set());
  for (const p of g.parents) {
    if (!BY_ID.has(p)) throw new Error(`taxonomia: pai desconhecido ${p} em ${g.id}`);
    ADJ.get(g.id)!.add(p);
    if (!ADJ.has(p)) ADJ.set(p, new Set());
    ADJ.get(p)!.add(g.id);
  }
}

/** Similaridade por distância: 0 → 1, 1 (pai/filho) → 0.6, 2 (irmãos/avô) → 0.35, 3 → 0.12, além disso 0. */
export const GENRE_DISTANCE_SIMILARITY = [1, 0.6, 0.35, 0.12] as const;

const distCache = new Map<string, number>();
function distance(a: string, b: string): number {
  if (a === b) return 0;
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  const c = distCache.get(key);
  if (c !== undefined) return c;
  const max = GENRE_DISTANCE_SIMILARITY.length - 1;
  let frontier = [a];
  const seen = new Set([a]);
  let d = Infinity;
  for (let depth = 1; depth <= max && frontier.length; depth++) {
    const next: string[] = [];
    for (const n of frontier) for (const m of ADJ.get(n) ?? []) {
      if (seen.has(m)) continue;
      if (m === b) { d = depth; break; }
      seen.add(m);
      next.push(m);
    }
    if (d !== Infinity) break;
    frontier = next;
  }
  distCache.set(key, d);
  return d;
}

export function genreSimilarity(a: string, b: string): number {
  if (!BY_ID.has(a) || !BY_ID.has(b)) return a === b ? 1 : 0;
  const d = distance(a, b);
  return d < GENRE_DISTANCE_SIMILARITY.length ? GENRE_DISTANCE_SIMILARITY[d] : 0;
}
