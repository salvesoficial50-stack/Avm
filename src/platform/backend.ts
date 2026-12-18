/** Ponte tipada para o backend Rust (Tauri). Fora do app desktop, as chamadas falham de forma explícita. */
import { invoke } from "@tauri-apps/api/core";

export const isDesktop = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export class NotDesktopError extends Error {
  constructor() { super("O AVM precisa ser executado como aplicativo desktop."); }
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktop()) throw new NotDesktopError();
  return invoke<T>(cmd, args);
}

export interface PlayRow {
  id?: number | null;
  videoId: string;
  title?: string | null;
  channelTitle?: string | null;
  startedAt: number;
  listenedMs: number;
  skipped: boolean;
  fromLiked: boolean;
  origin: "auto_queue" | "library" | "quick_pick" | "search" | "manual_queue";
}

export interface AttributeRow {
  videoId: string;
  kind: "artist" | "genre" | "album" | "year" | "title";
  value: string;
  extra: Record<string, unknown>;
  source: string;
  confidence: number;
  validation: string;
}

export interface TrackRow {
  videoId: string;
  title: string;
  channelTitle: string | null;
  description: string | null;
  categoryId: string | null;
  topicCategories: string[];
  tags: string[];
  durationSec: number | null;
  thumbnailUrl: string | null;
  embeddable: boolean | null;
  available: boolean;
  liked: boolean;
  likedAt: string | null;
  musicClass: "music_high" | "music_probable" | "non_music" | "unknown";
  musicConfidence: number;
  classSignals: { signal: string; weight: number }[];
  userOverride: "music" | "not_music" | null;
  enrichedAt: string | null;
  attributes: AttributeRow[];
}

export interface AuthStatus { configured: boolean; connected: boolean; needsReconnect: boolean; }
export interface SyncDiff { total: number; added: string[]; removed: string[]; relinked: string[]; updated: number; }
export interface SyncRun { startedAt: string; finishedAt: string | null; status: string; total: number | null; added: number | null; removed: number | null; error: string | null; }
export interface SearchResult { videoId: string; title: string; channelTitle: string; thumbnailUrl: string | null; publishedAt: string | null; }
export interface VideoMeta {
  videoId: string; title: string; channelTitle: string | null; description: string | null; categoryId: string | null;
  topicCategories: string[]; tags: string[]; durationSec: number | null; thumbnailUrl: string | null; embeddable: boolean | null; available: boolean;
}

export const backend = {
  appInfo: () => call<{ version: string; schema: number }>("app_info"),
  settingsGet: <T>(key: string) => call<T | null>("settings_get", { key }),
  settingsSet: (key: string, value: unknown) => call<void>("settings_set", { key, value }),
  queueSave: (state: unknown) => call<void>("queue_save", { state }),
  queueLoad: <T>() => call<T | null>("queue_load"),
  playStart: (play: PlayRow) => call<number>("play_start", { play }),
  playFinish: (id: number, listenedMs: number, skipped: boolean) => call<void>("play_finish", { id, listenedMs, skipped }),
  playsRecent: (limit: number) => call<PlayRow[]>("plays_recent", { limit }),
  libraryList: (includeUnliked = false) => call<TrackRow[]>("library_list", { includeUnliked }),
  librarySetOverride: (videoId: string, value: "music" | "not_music" | null) => call<void>("library_set_override", { videoId, value }),
  librarySetClassification: (videoId: string, cls: string, confidence: number, signals: unknown) =>
    call<void>("library_set_classification", { videoId, cls, confidence, signals }),
  librarySetAttributes: (videoId: string, source: string, attributes: AttributeRow[]) => call<void>("library_set_attributes", { videoId, source, attributes }),
  attributeSetValidation: (videoId: string, kind: string, value: string, validation: "user_confirmed" | "rejected") =>
    call<void>("attribute_set_validation", { videoId, kind, value, validation }),
  authStatus: () => call<AuthStatus>("auth_status"),
  authConfigure: (clientId: string, clientSecret: string) => call<void>("auth_configure", { clientId, clientSecret }),
  authConnect: () => call<void>("auth_connect"),
  authDisconnect: () => call<void>("auth_disconnect"),
  syncLikes: () => call<SyncDiff>("sync_likes"),
  syncLast: () => call<SyncRun | null>("sync_last"),
  search: (query: string, musicOnly: boolean) => call<SearchResult[]>("yt_search", { query, musicOnly }),
  videosMeta: (ids: string[]) => call<VideoMeta[]>("yt_videos_meta", { ids }),
  enrichRun: (limit: number) => call<number>("enrich_run", { limit }),
};

/** Eventos emitidos pelo backend. */
export async function onBackendEvent<T>(name: "sync-progress" | "enrich-progress", cb: (payload: T) => void): Promise<() => void> {
  if (!isDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<T>(name, (e) => cb(e.payload));
}
