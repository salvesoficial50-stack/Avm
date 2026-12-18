use crate::error::AppResult;
use rusqlite::Connection;

/// Migrações em ordem. Nunca editar uma migração já publicada: sempre acrescentar uma nova.
const MIGRATIONS: &[&str] = &[
    // 1 — esquema inicial
    r#"
    CREATE TABLE tracks (
        video_id        TEXT PRIMARY KEY,
        title           TEXT NOT NULL,
        channel_id      TEXT,
        channel_title   TEXT,
        description     TEXT,
        category_id     TEXT,
        topic_categories TEXT NOT NULL DEFAULT '[]',
        tags            TEXT NOT NULL DEFAULT '[]',
        duration_sec    INTEGER,
        thumbnail_url   TEXT,
        published_at    TEXT,
        embeddable      INTEGER,
        available       INTEGER NOT NULL DEFAULT 1,
        liked           INTEGER NOT NULL DEFAULT 0,
        liked_at        TEXT,
        unliked_at      TEXT,
        first_seen_at   TEXT NOT NULL,
        updated_at      TEXT NOT NULL,
        music_class     TEXT NOT NULL DEFAULT 'unknown',
        music_confidence REAL NOT NULL DEFAULT 0,
        class_signals   TEXT NOT NULL DEFAULT '[]',
        user_override   TEXT,
        enriched_at     TEXT
    );
    CREATE INDEX idx_tracks_liked ON tracks(liked, music_class);

    CREATE TABLE track_attributes (
        id          INTEGER PRIMARY KEY,
        video_id    TEXT NOT NULL REFERENCES tracks(video_id) ON DELETE CASCADE,
        kind        TEXT NOT NULL CHECK (kind IN ('artist','genre','album','year','title')),
        value       TEXT NOT NULL,
        extra       TEXT NOT NULL DEFAULT '{}',
        source      TEXT NOT NULL,
        confidence  REAL NOT NULL,
        validation  TEXT NOT NULL,
        created_at  TEXT NOT NULL,
        UNIQUE(video_id, kind, value, source)
    );
    CREATE INDEX idx_attr_video ON track_attributes(video_id);

    CREATE TABLE plays (
        id          INTEGER PRIMARY KEY,
        video_id    TEXT NOT NULL,
        title       TEXT,
        channel_title TEXT,
        started_at  INTEGER NOT NULL,
        listened_ms INTEGER NOT NULL DEFAULT 0,
        skipped     INTEGER NOT NULL DEFAULT 0,
        from_liked  INTEGER NOT NULL,
        origin      TEXT NOT NULL
    );
    CREATE INDEX idx_plays_time ON plays(started_at DESC);

    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

    CREATE TABLE queue_state (id INTEGER PRIMARY KEY CHECK (id = 1), state TEXT NOT NULL, updated_at TEXT NOT NULL);

    CREATE TABLE sync_runs (
        id          INTEGER PRIMARY KEY,
        started_at  TEXT NOT NULL,
        finished_at TEXT,
        status      TEXT NOT NULL,
        total       INTEGER,
        added       INTEGER,
        removed     INTEGER,
        error       TEXT
    );

    CREATE TABLE search_cache (query TEXT PRIMARY KEY, response TEXT NOT NULL, fetched_at INTEGER NOT NULL);
    "#,
];

pub fn migrate(conn: &Connection) -> AppResult<()> {
    let current: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    for (i, sql) in MIGRATIONS.iter().enumerate() {
        let v = (i + 1) as i64;
        if v <= current {
            continue;
        }
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(sql)?;
        tx.execute_batch(&format!("PRAGMA user_version = {v}"))?;
        tx.commit()?;
    }
    Ok(())
}

pub fn schema_version() -> i64 {
    MIGRATIONS.len() as i64
}
