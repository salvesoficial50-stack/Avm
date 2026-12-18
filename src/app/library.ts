/**
 * Biblioteca de curtidas no lado da interface: carrega do banco, identifica (YouTube), classifica,
 * persiste mudanças e expõe as faixas elegíveis para recomendação como TrackFeatures.
 * Nenhuma lógica visual aqui.
 */
import { useSyncExternalStore } from "react";
import { backend, type AttributeRow, type TrackRow } from "../platform/backend";
import { classifyTrack, displayInfo, propagateArtistGenres, toFeatures, youtubeAttributes, YOUTUBE_DERIVED_SOURCES, type LibraryTrack } from "../music/identify";
import type { ContentType } from "../music/classify";
import { isRecommendable } from "../music/eligibility";
import type { TrackFeatures } from "../music/types";

export interface LibItem {
  row: TrackRow;
  track: LibraryTrack;
  features: TrackFeatures;
  display: ReturnType<typeof displayInfo>;
  recommendable: boolean;
  /** tipo de conteúdo (videoclipe, faixa de álbum, ao vivo, entrevista…) */
  content: ContentType;
}

interface LibState {
  loaded: boolean;
  items: LibItem[];
  byId: Map<string, LibItem>;
  eligible: TrackFeatures[];
  counts: { liked: number; music: number; review: number; nonMusic: number; unavailable: number };
}

let state: LibState = { loaded: false, items: [], byId: new Map(), eligible: [], counts: { liked: 0, music: 0, review: 0, nonMusic: 0, unavailable: 0 } };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function rowToTrack(r: TrackRow): LibraryTrack {
  return {
    id: r.videoId, title: r.title, channelTitle: r.channelTitle ?? "", description: r.description ?? "", categoryId: r.categoryId,
    topicCategories: Array.isArray(r.topicCategories) ? r.topicCategories : [], durationSec: r.durationSec, tags: Array.isArray(r.tags) ? r.tags : [],
    liked: r.liked, available: r.available, embeddable: r.embeddable, attributes: r.attributes,
  };
}

const YT_SOURCES = YOUTUBE_DERIVED_SOURCES;

/** Grava atributos do YouTube e classificação apenas quando mudaram (idempotente). */
async function identifyAndClassify(rows: TrackRow[]): Promise<boolean> {
  let changed = false;
  for (const r of rows) {
    if (!r.available) continue;
    const t = rowToTrack(r);
    const fresh = youtubeAttributes(t);
    let attrsChanged = false;
    for (const src of YT_SOURCES) {
      const want = fresh.filter((a) => a.source === src);
      const have = r.attributes.filter((a) => a.source === src);
      const sig = (xs: { kind: string; value: string; confidence: number }[]) => xs.map((x) => `${x.kind}:${x.value}:${x.confidence}`).sort().join("|");
      if (sig(want) !== sig(have)) {
        await backend.librarySetAttributes(r.videoId, src, want as AttributeRow[]);
        attrsChanged = changed = true;
      }
    }
    const derived = new Set<string>(YT_SOURCES);
    const c = classifyTrack({ ...t, attributes: attrsChanged ? [...r.attributes.filter((a) => !derived.has(a.source)), ...(fresh as AttributeRow[])] : r.attributes });
    if (c.cls !== r.musicClass || Math.abs(c.confidence - r.musicConfidence) > 1e-6) {
      await backend.librarySetClassification(r.videoId, c.cls, c.confidence, c.signals);
      changed = true;
    }
  }
  return changed;
}

function build(rows: TrackRow[]): LibState {
  const base = rows.map((row) => {
    const track = rowToTrack(row);
    const recommendable = isRecommendable({ liked: row.liked, available: row.available && row.embeddable !== false, cls: row.musicClass, userOverride: row.userOverride });
    return { row, track, features: toFeatures(track), display: displayInfo(track), recommendable, content: classifyTrack(track).contentType };
  });
  // estilos confirmados de um artista valem, com menos confiança, para as outras faixas dele sem estilo
  const propagated = propagateArtistGenres(base.map((b) => b.features));
  const items: LibItem[] = base.map((b, i) => ({ ...b, features: propagated[i] }));
  const liked = items.filter((i) => i.row.liked);
  return {
    loaded: true,
    items,
    byId: new Map(items.map((i) => [i.row.videoId, i])),
    eligible: liked.filter((i) => i.recommendable).map((i) => i.features),
    counts: {
      liked: liked.length,
      music: liked.filter((i) => i.recommendable).length,
      review: liked.filter((i) => !i.recommendable && i.row.available && i.row.userOverride === null && (i.row.musicClass === "music_probable" || i.row.musicClass === "unknown")).length,
      nonMusic: liked.filter((i) => i.row.musicClass === "non_music" || i.row.userOverride === "not_music").length,
      unavailable: liked.filter((i) => !i.row.available || i.row.embeddable === false).length,
    },
  };
}

export const library = {
  get: () => state,
  subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); },
  async reload(identify = true) {
    let rows = await backend.libraryList(true);
    if (identify && (await identifyAndClassify(rows.filter((r) => r.liked)))) rows = await backend.libraryList(true);
    state = build(rows);
    emit();
  },
  async setOverride(videoId: string, value: "music" | "not_music" | null) {
    await backend.librarySetOverride(videoId, value);
    await library.reload(false);
  },
};

export function useLibrary(): LibState {
  return useSyncExternalStore(library.subscribe, library.get);
}
