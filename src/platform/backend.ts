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
};
