import type { ReactNode } from "react";

export interface RowItem {
  id: string;
  title: string;
  subtitle: string;
  thumb: string | null;
  right?: ReactNode;
  badge?: ReactNode;
}

export function TrackList({ items, onPlay, empty }: { items: RowItem[]; onPlay?: (id: string) => void; empty?: string }) {
  if (!items.length) return <p className="empty">{empty ?? "Nada aqui ainda."}</p>;
  return (
    <ul className="tracks">
      {items.map((it) => (
        <li key={it.id}>
          <button className="track" onClick={() => onPlay?.(it.id)} disabled={!onPlay} title={`${it.title} · ${it.subtitle}`}>
            <span className="thumb" style={it.thumb ? { backgroundImage: `url(${it.thumb})` } : undefined} />
            <span className="t-meta">
              <span className="t-title">{it.title}</span>
              <span className="t-sub">{it.subtitle}{it.badge}</span>
            </span>
          </button>
          {it.right && <span className="t-right">{it.right}</span>}
        </li>
      ))}
    </ul>
  );
}
