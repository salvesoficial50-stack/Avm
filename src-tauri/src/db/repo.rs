//! Operações de leitura/escrita. Nenhum token ou segredo passa por aqui.

use super::Db;
use crate::error::AppResult;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339()
}

// ---------- configurações ----------
impl Db {
    pub fn setting_get(&self, key: &str) -> AppResult<Option<serde_json::Value>> {
        let c = self.conn.lock().unwrap();
        let v: Option<String> = c.query_row("SELECT value FROM settings WHERE key=?1", [key], |r| r.get(0)).optional()?;
        Ok(match v { Some(s) => Some(serde_json::from_str(&s)?), None => None })
    }
    pub fn setting_set(&self, key: &str, value: &serde_json::Value) -> AppResult<()> {
        let c = self.conn.lock().unwrap();
        c.execute("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![key, value.to_string()])?;
        Ok(())
    }
}

// ---------- fila ----------
impl Db {
    pub fn queue_save(&self, state: &serde_json::Value) -> AppResult<()> {
        let c = self.conn.lock().unwrap();
        c.execute("INSERT INTO queue_state(id,state,updated_at) VALUES(1,?1,?2) ON CONFLICT(id) DO UPDATE SET state=excluded.state, updated_at=excluded.updated_at", params![state.to_string(), now_iso()])?;
        Ok(())
    }
    pub fn queue_load(&self) -> AppResult<Option<serde_json::Value>> {
        let c = self.conn.lock().unwrap();
        let v: Option<String> = c.query_row("SELECT state FROM queue_state WHERE id=1", [], |r| r.get(0)).optional()?;
        Ok(match v { Some(s) => Some(serde_json::from_str(&s)?), None => None })
    }
}

// ---------- histórico ----------
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Play {
    pub id: Option<i64>,
    pub video_id: String,
    pub title: Option<String>,
    pub channel_title: Option<String>,
    pub started_at: i64,
    pub listened_ms: i64,
    pub skipped: bool,
    pub from_liked: bool,
    pub origin: String,
}

impl Db {
    /// Registra uma reprodução. `from_liked` é decidido aqui, pelo banco, e não pelo chamador:
    /// só conta como biblioteca se o vídeo está curtido agora.
    pub fn play_insert(&self, p: &Play) -> AppResult<i64> {
        let c = self.conn.lock().unwrap();
        let liked: bool = c
            .query_row("SELECT liked=1 AND available=1 FROM tracks WHERE video_id=?1", [&p.video_id], |r| r.get(0))
            .optional()?
            .unwrap_or(false);
        c.execute(
            "INSERT INTO plays(video_id,title,channel_title,started_at,listened_ms,skipped,from_liked,origin) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
            params![p.video_id, p.title, p.channel_title, p.started_at, p.listened_ms, p.skipped, liked, p.origin],
        )?;
        Ok(c.last_insert_rowid())
    }
    pub fn play_update(&self, id: i64, listened_ms: i64, skipped: bool) -> AppResult<()> {
        let c = self.conn.lock().unwrap();
        c.execute("UPDATE plays SET listened_ms=?2, skipped=?3 WHERE id=?1", params![id, listened_ms, skipped])?;
        Ok(())
    }
    pub fn plays_recent(&self, limit: i64) -> AppResult<Vec<Play>> {
        let c = self.conn.lock().unwrap();
        let mut st = c.prepare("SELECT id,video_id,title,channel_title,started_at,listened_ms,skipped,from_liked,origin FROM plays ORDER BY started_at DESC LIMIT ?1")?;
        let rows = st.query_map([limit], |r| {
            Ok(Play { id: r.get(0)?, video_id: r.get(1)?, title: r.get(2)?, channel_title: r.get(3)?, started_at: r.get(4)?, listened_ms: r.get(5)?, skipped: r.get(6)?, from_liked: r.get(7)?, origin: r.get(8)? })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }
}

// ---------- biblioteca ----------
/// Item vindo da API (playlist de curtidas + videos.list).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LikedVideo {
    pub video_id: String,
    pub title: String,
    pub channel_id: Option<String>,
    pub channel_title: Option<String>,
    pub description: Option<String>,
    pub category_id: Option<String>,
    pub topic_categories: Vec<String>,
    pub tags: Vec<String>,
    pub duration_sec: Option<i64>,
    pub thumbnail_url: Option<String>,
    pub published_at: Option<String>,
    pub liked_at: Option<String>,
    pub embeddable: Option<bool>,
    /// false para vídeos privados/removidos que continuam na playlist
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SyncDiff {
    pub total: usize,
    pub added: Vec<String>,
    pub removed: Vec<String>,
    pub relinked: Vec<String>,
    pub updated: usize,
}

impl Db {
    /// Aplica um retrato COMPLETO da playlist de curtidas: insere novas, atualiza metadados,
    /// marca como não curtidas as que sumiram (sem apagar histórico) e nunca duplica.
    pub fn apply_liked_snapshot(&self, items: &[LikedVideo]) -> AppResult<SyncDiff> {
        let mut c = self.conn.lock().unwrap();
        let tx = c.transaction()?;
        let now = now_iso();
        let mut diff = SyncDiff::default();
        let mut seen = std::collections::HashSet::new();
        for v in items {
            if !seen.insert(v.video_id.clone()) {
                continue; // duplicata dentro da própria resposta da API
            }
            let prev: Option<bool> = tx.query_row("SELECT liked FROM tracks WHERE video_id=?1", [&v.video_id], |r| r.get(0)).optional()?;
            match prev {
                None => diff.added.push(v.video_id.clone()),
                Some(false) => diff.relinked.push(v.video_id.clone()),
                Some(true) => diff.updated += 1,
            }
            tx.execute(
                r#"INSERT INTO tracks(video_id,title,channel_id,channel_title,description,category_id,topic_categories,tags,duration_sec,thumbnail_url,published_at,embeddable,available,liked,liked_at,unliked_at,first_seen_at,updated_at)
                   VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,1,?14,NULL,?15,?15)
                   ON CONFLICT(video_id) DO UPDATE SET
                     title=excluded.title, channel_id=excluded.channel_id, channel_title=excluded.channel_title,
                     description=excluded.description, category_id=excluded.category_id, topic_categories=excluded.topic_categories,
                     tags=excluded.tags, duration_sec=excluded.duration_sec, thumbnail_url=excluded.thumbnail_url,
                     published_at=excluded.published_at, embeddable=excluded.embeddable, available=excluded.available,
                     liked=1, liked_at=COALESCE(excluded.liked_at, tracks.liked_at), unliked_at=NULL, updated_at=excluded.updated_at"#,
                params![
                    v.video_id, v.title, v.channel_id, v.channel_title, v.description, v.category_id,
                    serde_json::to_string(&v.topic_categories)?, serde_json::to_string(&v.tags)?, v.duration_sec,
                    v.thumbnail_url, v.published_at, v.embeddable, v.available, v.liked_at, now
                ],
            )?;
        }
        diff.total = seen.len();
        {
            let mut st = tx.prepare("SELECT video_id FROM tracks WHERE liked=1")?;
            let liked: Vec<String> = st.query_map([], |r| r.get(0))?.collect::<Result<_, _>>()?;
            for id in liked {
                if !seen.contains(&id) {
                    diff.removed.push(id);
                }
            }
        }
        for id in &diff.removed {
            tx.execute("UPDATE tracks SET liked=0, unliked_at=?2, updated_at=?2 WHERE video_id=?1", params![id, now])?;
        }
        tx.commit()?;
        Ok(diff)
    }

    pub fn set_classification(&self, video_id: &str, cls: &str, confidence: f64, signals: &serde_json::Value) -> AppResult<()> {
        let c = self.conn.lock().unwrap();
        c.execute("UPDATE tracks SET music_class=?2, music_confidence=?3, class_signals=?4 WHERE video_id=?1", params![video_id, cls, confidence, signals.to_string()])?;
        Ok(())
    }

    pub fn set_user_override(&self, video_id: &str, value: Option<&str>) -> AppResult<()> {
        let c = self.conn.lock().unwrap();
        c.execute("UPDATE tracks SET user_override=?2 WHERE video_id=?1", params![video_id, value])?;
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttributeRow {
    pub video_id: String,
    pub kind: String,
    pub value: String,
    pub extra: serde_json::Value,
    pub source: String,
    pub confidence: f64,
    pub validation: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackRow {
    pub video_id: String,
    pub title: String,
    pub channel_title: Option<String>,
    pub description: Option<String>,
    pub category_id: Option<String>,
    pub topic_categories: serde_json::Value,
    pub tags: serde_json::Value,
    pub duration_sec: Option<i64>,
    pub thumbnail_url: Option<String>,
    pub embeddable: Option<bool>,
    pub available: bool,
    pub liked: bool,
    pub liked_at: Option<String>,
    pub music_class: String,
    pub music_confidence: f64,
    pub class_signals: serde_json::Value,
    pub user_override: Option<String>,
    pub enriched_at: Option<String>,
    pub attributes: Vec<AttributeRow>,
}

impl Db {
    pub fn attributes_replace(&self, video_id: &str, source: &str, attrs: &[AttributeRow]) -> AppResult<()> {
        let mut c = self.conn.lock().unwrap();
        let tx = c.transaction()?;
        tx.execute("DELETE FROM track_attributes WHERE video_id=?1 AND source=?2 AND validation <> 'user_confirmed'", params![video_id, source])?;
        let now = now_iso();
        for a in attrs {
            tx.execute(
                "INSERT OR IGNORE INTO track_attributes(video_id,kind,value,extra,source,confidence,validation,created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8)",
                params![video_id, a.kind, a.value, a.extra.to_string(), source, a.confidence, a.validation, now],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn mark_enriched(&self, video_id: &str) -> AppResult<()> {
        let c = self.conn.lock().unwrap();
        c.execute("UPDATE tracks SET enriched_at=?2 WHERE video_id=?1", params![video_id, now_iso()])?;
        Ok(())
    }

    /// Biblioteca: por padrão só curtidas; `include_unliked` traz também as que perderam o like (para histórico).
    pub fn tracks_list(&self, include_unliked: bool) -> AppResult<Vec<TrackRow>> {
        let c = self.conn.lock().unwrap();
        let mut attrs: std::collections::HashMap<String, Vec<AttributeRow>> = Default::default();
        {
            let mut st = c.prepare("SELECT video_id,kind,value,extra,source,confidence,validation FROM track_attributes")?;
            let rows = st.query_map([], |r| {
                let extra: String = r.get(3)?;
                Ok(AttributeRow { video_id: r.get(0)?, kind: r.get(1)?, value: r.get(2)?, extra: serde_json::from_str(&extra).unwrap_or_default(), source: r.get(4)?, confidence: r.get(5)?, validation: r.get(6)? })
            })?;
            for a in rows {
                let a = a?;
                attrs.entry(a.video_id.clone()).or_default().push(a);
            }
        }
        let sql = format!(
            "SELECT video_id,title,channel_title,description,category_id,topic_categories,tags,duration_sec,thumbnail_url,embeddable,available,liked,liked_at,music_class,music_confidence,class_signals,user_override,enriched_at FROM tracks {} ORDER BY liked_at DESC, first_seen_at DESC",
            if include_unliked { "" } else { "WHERE liked=1" }
        );
        let mut st = c.prepare(&sql)?;
        let j = |s: String| serde_json::from_str(&s).unwrap_or(serde_json::Value::Null);
        let rows = st.query_map([], |r| {
            let id: String = r.get(0)?;
            Ok(TrackRow {
                attributes: attrs.remove(&id).unwrap_or_default(),
                video_id: id, title: r.get(1)?, channel_title: r.get(2)?, description: r.get(3)?, category_id: r.get(4)?,
                topic_categories: j(r.get(5)?), tags: j(r.get(6)?), duration_sec: r.get(7)?, thumbnail_url: r.get(8)?,
                embeddable: r.get(9)?, available: r.get(10)?, liked: r.get(11)?, liked_at: r.get(12)?, music_class: r.get(13)?,
                music_confidence: r.get(14)?, class_signals: j(r.get(15)?), user_override: r.get(16)?, enriched_at: r.get(17)?,
            })
        })?;
        Ok(rows.collect::<Result<_, _>>()?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(id: &str) -> LikedVideo {
        LikedVideo { video_id: id.into(), title: format!("t-{id}"), available: true, ..Default::default() }
    }

    #[test]
    fn sync_detects_new_removed_and_never_duplicates() {
        let db = Db::open_in_memory().unwrap();
        let d1 = db.apply_liked_snapshot(&[v("a"), v("b"), v("b"), v("c")]).unwrap();
        assert_eq!(d1.added, vec!["a", "b", "c"]);
        assert_eq!(d1.total, 3);
        assert_eq!(db.tracks_list(false).unwrap().len(), 3);

        // b perdeu o like, d é nova
        let d2 = db.apply_liked_snapshot(&[v("a"), v("c"), v("d")]).unwrap();
        assert_eq!(d2.added, vec!["d"]);
        assert_eq!(d2.removed, vec!["b"]);
        assert_eq!(d2.updated, 2);
        let liked: Vec<String> = db.tracks_list(false).unwrap().into_iter().map(|t| t.video_id).collect();
        assert_eq!(liked.len(), 3);
        assert!(!liked.contains(&"b".to_string()));
        // continua no banco (histórico), só não curtida
        assert_eq!(db.tracks_list(true).unwrap().len(), 4);

        // like devolvido
        let d3 = db.apply_liked_snapshot(&[v("a"), v("b"), v("c"), v("d")]).unwrap();
        assert_eq!(d3.relinked, vec!["b"]);
        assert!(d3.added.is_empty() && d3.removed.is_empty());
    }

    #[test]
    fn manual_review_survives_sync_and_reclassification() {
        let db = Db::open_in_memory().unwrap();
        db.apply_liked_snapshot(&[v("a"), v("b")]).unwrap();
        db.set_user_override("a", Some("music")).unwrap();
        db.set_user_override("b", Some("not_music")).unwrap();
        // nova sincronização e nova classificação automática (pior) não tocam na sua revisão
        db.apply_liked_snapshot(&[v("a"), v("b")]).unwrap();
        db.set_classification("a", "non_music", 0.1, &serde_json::json!([])).unwrap();
        let t = db.tracks_list(false).unwrap();
        let get = |id: &str| t.iter().find(|x| x.video_id == id).unwrap().user_override.clone();
        assert_eq!(get("a").as_deref(), Some("music"));
        assert_eq!(get("b").as_deref(), Some("not_music"));
    }

    #[test]
    fn plays_from_search_are_not_marked_as_library() {
        let db = Db::open_in_memory().unwrap();
        db.apply_liked_snapshot(&[v("liked")]).unwrap();
        let mk = |id: &str| Play { id: None, video_id: id.into(), title: None, channel_title: None, started_at: 1, listened_ms: 0, skipped: false, from_liked: true, origin: "search".into() };
        db.play_insert(&mk("liked")).unwrap();
        db.play_insert(&mk("not-liked")).unwrap(); // o chamador mente: o banco corrige
        let p = db.plays_recent(10).unwrap();
        let get = |id: &str| p.iter().find(|x| x.video_id == id).unwrap().from_liked;
        assert!(get("liked"));
        assert!(!get("not-liked"));
    }

    #[test]
    fn user_confirmed_attributes_survive_reenrichment() {
        let db = Db::open_in_memory().unwrap();
        db.apply_liked_snapshot(&[v("a")]).unwrap();
        let attr = |val: &str, validation: &str| AttributeRow { video_id: "a".into(), kind: "genre".into(), value: val.into(), extra: serde_json::json!({}), source: "musicbrainz".into(), confidence: 0.8, validation: validation.into() };
        db.attributes_replace("a", "musicbrainz", &[attr("rap", "validated")]).unwrap();
        {
            let c = db.conn.lock().unwrap();
            c.execute("UPDATE track_attributes SET validation='user_confirmed'", []).unwrap();
        }
        db.attributes_replace("a", "musicbrainz", &[attr("trap", "validated")]).unwrap();
        let vals: Vec<String> = db.tracks_list(false).unwrap()[0].attributes.iter().map(|a| a.value.clone()).collect();
        assert!(vals.contains(&"rap".to_string()) && vals.contains(&"trap".to_string()));
    }

    #[test]
    fn migrations_are_idempotent_and_backup_restores() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("avm.sqlite");
        {
            let db = Db::open(&path).unwrap();
            db.apply_liked_snapshot(&[v("a")]).unwrap();
            db.backup(3).unwrap();
        }
        // reabrir não reaplica migrações nem perde dados
        let db = Db::open(&path).unwrap();
        assert_eq!(db.tracks_list(false).unwrap().len(), 1);
        drop(db);
        // corrompe o arquivo principal: o app recupera do backup
        for ext in ["sqlite-wal", "sqlite-shm"] { let _ = std::fs::remove_file(path.with_extension(ext)); }
        std::fs::write(&path, b"isto nao e um banco sqlite valido............................................................................").unwrap();
        let db = Db::open(&path).unwrap();
        assert_eq!(db.tracks_list(false).unwrap().len(), 1);
    }
}
