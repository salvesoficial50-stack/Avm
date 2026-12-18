/** Origem de um metadado. */
export type MetaSource =
  | "youtube_autogen" // descrição "Provided to YouTube by"
  | "youtube_topic" // topicDetails.topicCategories
  | "youtube_title" // inferido do título/canal
  | "youtube_category"
  | "youtube_tags" // tags e hashtags escritas pelo autor do vídeo (só estilos reconhecidos pela taxonomia)
  | "youtube_channel" // artista deduzido do nome do canal
  | "title_pattern" // convenção de título ("Rap do …")
  | "library_artist" // estilos confirmados de outras faixas do mesmo artista na sua biblioteca
  | "musicbrainz"
  | "lastfm"
  | "user";

export type Validation = "validated" | "inferred" | "user_confirmed" | "rejected";

/** Um atributo identificado: valor, origem, confiança e estado de validação. */
export interface Attribute<T> {
  value: T;
  source: MetaSource;
  confidence: number; // 0..1
  validation: Validation;
}

export interface ArtistCredit {
  /** chave normalizada (MBID quando houver, senão nome normalizado) */
  key: string;
  name: string;
  role: "primary" | "featured";
}

/** Características de uma faixa usadas pelo motor de afinidade. Campos ausentes = desconhecido. */
export interface TrackFeatures {
  id: string;
  artists: Attribute<ArtistCredit>[];
  genres: Attribute<string>[]; // ids da taxonomia (ver genres.ts)
  album: Attribute<string> | null; // chave normalizada do álbum
  year: Attribute<number> | null;
}

export type MusicClass = "music_high" | "music_probable" | "non_music" | "unknown";

export interface PlayEvent {
  trackId: string;
  startedAt: number; // epoch ms
  listenedMs: number;
  skipped: boolean;
  /** a faixa estava curtida (e era música elegível) no momento? Só essas alimentam perfil e fila. */
  fromLikedLibrary: boolean;
  origin: "auto_queue" | "library" | "quick_pick" | "search" | "manual_queue";
}
