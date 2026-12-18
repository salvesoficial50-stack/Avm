import type { Attribute, TrackFeatures } from "../types";
const attr = <T>(value: T, confidence = 1): Attribute<T> => ({ value, source: "musicbrainz", confidence, validation: "validated" });

export interface Spec {
  id: string;
  artist?: string | null;
  feat?: string[];
  genres?: string[] | null;
  album?: string | null;
  year?: number | null;
}

export function track(s: Spec): TrackFeatures {
  return {
    id: s.id,
    artists: [
      ...(s.artist ? [attr({ key: s.artist, name: s.artist, role: "primary" as const })] : []),
      ...(s.feat ?? []).map((f) => attr({ key: f, name: f, role: "featured" as const })),
    ],
    genres: (s.genres ?? []).map((g) => attr(g)),
    album: s.album ? attr(s.album) : null,
    year: s.year != null ? attr(s.year) : null,
  };
}
