//! Sincronização da biblioteca de curtidas: lê a playlist de curtidas inteira, completa os metadados
//! com videos.list e aplica um retrato completo no banco (novas, removidas, devolvidas, sem duplicatas).

use crate::auth::{Auth, SETTING_CLIENT_ID};
use crate::db::repo::SyncDiff;
use crate::db::Db;
use crate::error::{AppError, AppResult};
use crate::youtube::{merge, YouTube};
use rusqlite::params;

pub struct Services {
    pub auth: Auth,
    pub yt: YouTube,
    pub sync_lock: tokio::sync::Mutex<()>,
}

pub fn client_id(db: &Db) -> AppResult<String> {
    db.setting_get(SETTING_CLIENT_ID)?
        .and_then(|v| v.as_str().map(String::from))
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AppError::Msg("Configure o Client ID do Google primeiro.".into()))
}

/// Dia de cota do YouTube (renova à meia-noite do horário do Pacífico; aproximação UTC−8).
fn quota_day() -> String {
    (chrono::Utc::now() - chrono::Duration::hours(8)).format("%Y-%m-%d").to_string()
}

pub fn add_quota(db: &Db, bucket: &str, units: u32) -> AppResult<()> {
    let key = format!("quota.{}.{}", quota_day(), bucket);
    let cur = db.setting_get(&key)?.and_then(|v| v.as_u64()).unwrap_or(0);
    db.setting_set(&key, &serde_json::json!(cur + units as u64))
}

pub async fn sync_likes(db: &Db, s: &Services, mut progress: impl FnMut(&str, usize)) -> AppResult<SyncDiff> {
    let _guard = s.sync_lock.try_lock().map_err(|_| AppError::Msg("Sincronização já em andamento.".into()))?;
    let cid = client_id(db)?;
    let run_id = {
        let c = db.conn.lock().unwrap();
        c.execute("INSERT INTO sync_runs(started_at,status) VALUES(?1,'running')", [chrono::Utc::now().to_rfc3339()])?;
        c.last_insert_rowid()
    };
    let result: AppResult<SyncDiff> = async {
        let token = s.auth.access_token(&cid).await?;
        let playlist = s.yt.likes_playlist_id(&token).await?;
        add_quota(db, "default", 1)?;
        progress("playlist", 0);
        let (items, c1) = s.yt.liked_items(&token, &playlist, |n| progress("playlist", n)).await?;
        add_quota(db, "default", c1)?;
        let ids: Vec<String> = items.iter().map(|i| crate::youtube::item_video_id(i).to_string()).collect();
        progress("videos", 0);
        let (videos, c2) = s.yt.videos(&token, &ids).await?;
        add_quota(db, "default", c2)?;
        let by_id: std::collections::HashMap<_, _> = videos.iter().map(|v| (v.id.clone(), v)).collect();
        let merged: Vec<_> = items.iter().map(|i| merge(i, by_id.get(crate::youtube::item_video_id(i)).copied())).collect();
        progress("saving", merged.len());
        db.apply_liked_snapshot(&merged)
    }
    .await;
    let c = db.conn.lock().unwrap();
    match &result {
        Ok(d) => c.execute(
            "UPDATE sync_runs SET finished_at=?2, status='ok', total=?3, added=?4, removed=?5 WHERE id=?1",
            params![run_id, chrono::Utc::now().to_rfc3339(), d.total as i64, d.added.len() as i64, d.removed.len() as i64],
        )?,
        Err(e) => c.execute("UPDATE sync_runs SET finished_at=?2, status='error', error=?3 WHERE id=?1", params![run_id, chrono::Utc::now().to_rfc3339(), e.to_string()])?,
    };
    result
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRun {
    pub started_at: String,
    pub finished_at: Option<String>,
    pub status: String,
    pub total: Option<i64>,
    pub added: Option<i64>,
    pub removed: Option<i64>,
    pub error: Option<String>,
}

pub fn last_sync(db: &Db) -> AppResult<Option<SyncRun>> {
    use rusqlite::OptionalExtension;
    let c = db.conn.lock().unwrap();
    Ok(c.query_row("SELECT started_at,finished_at,status,total,added,removed,error FROM sync_runs ORDER BY id DESC LIMIT 1", [], |r| {
        Ok(SyncRun { started_at: r.get(0)?, finished_at: r.get(1)?, status: r.get(2)?, total: r.get(3)?, added: r.get(4)?, removed: r.get(5)?, error: r.get(6)? })
    }).optional()?)
}
