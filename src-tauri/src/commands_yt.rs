//! Comandos de conta, sincronização e pesquisa.

use crate::auth::{AuthStatus, SETTING_CLIENT_ID};
use crate::db::repo::SyncDiff;
use crate::db::Db;
use crate::error::{AppError, AppResult};
use crate::sync::{self, Services, SyncRun};
use crate::youtube::SearchResult;
use rusqlite::{params, OptionalExtension};
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
pub fn auth_status(db: State<'_, Db>, s: State<'_, Services>) -> AppResult<AuthStatus> {
    let cid = db.setting_get(SETTING_CLIENT_ID)?.and_then(|v| v.as_str().map(String::from));
    s.auth.status(cid.as_deref())
}

#[tauri::command]
pub fn auth_configure(db: State<'_, Db>, s: State<'_, Services>, client_id: String, client_secret: String) -> AppResult<()> {
    let cid = client_id.trim();
    if !cid.ends_with(".apps.googleusercontent.com") {
        return Err(AppError::Msg("Client ID inválido: deve terminar em .apps.googleusercontent.com".into()));
    }
    db.setting_set(SETTING_CLIENT_ID, &serde_json::json!(cid))?;
    s.auth.configure(&client_secret)
}

#[tauri::command]
pub async fn auth_connect(app: AppHandle, db: State<'_, Db>, s: State<'_, Services>) -> AppResult<()> {
    let cid = sync::client_id(&db)?;
    s.auth
        .connect(&cid, |url| app.opener().open_url(url, None::<&str>).map_err(|e| AppError::Msg(format!("Não foi possível abrir o navegador: {e}"))))
        .await
}

#[tauri::command]
pub async fn auth_disconnect(s: State<'_, Services>) -> AppResult<()> {
    s.auth.disconnect().await
}

#[derive(Clone, serde::Serialize)]
struct Progress<'a> {
    phase: &'a str,
    count: usize,
}

#[tauri::command]
pub async fn sync_likes(app: AppHandle, db: State<'_, Db>, s: State<'_, Services>) -> AppResult<SyncDiff> {
    sync::sync_likes(&db, &s, |phase, count| {
        let _ = app.emit("sync-progress", Progress { phase, count });
    })
    .await
}

#[tauri::command]
pub fn sync_last(db: State<'_, Db>) -> AppResult<Option<SyncRun>> {
    sync::last_sync(&db)
}

const SEARCH_TTL_SECS: i64 = 6 * 3600;

/// Pesquisa geral (independente da biblioteca). 100 unidades de cota por consulta: resultados ficam em cache por 6 h.
#[tauri::command]
pub async fn yt_search(db: State<'_, Db>, s: State<'_, Services>, query: String, music_only: bool) -> AppResult<Vec<SearchResult>> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(vec![]);
    }
    let key = format!("{}|{}", if music_only { "m" } else { "a" }, q.to_lowercase());
    let now = chrono::Utc::now().timestamp();
    let cached: Option<(String, i64)> = {
        let c = db.conn.lock().unwrap();
        c.query_row("SELECT response, fetched_at FROM search_cache WHERE query=?1", [&key], |r| Ok((r.get(0)?, r.get(1)?))).optional()?
    };
    if let Some((json, at)) = cached {
        if now - at < SEARCH_TTL_SECS {
            if let Ok(v) = serde_json::from_str::<Vec<serde_json::Value>>(&json) {
                return Ok(v.into_iter().filter_map(|x| {
                    Some(SearchResult {
                        video_id: x["videoId"].as_str()?.into(),
                        title: x["title"].as_str()?.into(),
                        channel_title: x["channelTitle"].as_str().unwrap_or_default().into(),
                        thumbnail_url: x["thumbnailUrl"].as_str().map(String::from),
                        published_at: x["publishedAt"].as_str().map(String::from),
                    })
                }).collect());
            }
        }
    }
    let cid = sync::client_id(&db)?;
    let token = s.auth.access_token(&cid).await?;
    let res = s.yt.search(&token, q, music_only).await?;
    sync::add_quota(&db, "search", 100)?;
    let c = db.conn.lock().unwrap();
    c.execute(
        "INSERT INTO search_cache(query,response,fetched_at) VALUES(?1,?2,?3) ON CONFLICT(query) DO UPDATE SET response=excluded.response, fetched_at=excluded.fetched_at",
        params![key, serde_json::to_string(&res)?, now],
    )?;
    Ok(res)
}

/// Metadados completos de vídeos avulsos (ex.: resultado da pesquisa sendo tocado). Não entra na biblioteca.
#[tauri::command]
pub async fn yt_videos_meta(db: State<'_, Db>, s: State<'_, Services>, ids: Vec<String>) -> AppResult<Vec<crate::db::repo::LikedVideo>> {
    let cid = sync::client_id(&db)?;
    let token = s.auth.access_token(&cid).await?;
    let (videos, cost) = s.yt.videos(&token, &ids).await?;
    sync::add_quota(&db, "default", cost)?;
    Ok(videos.iter().map(crate::youtube::video_to_meta).collect())
}

pub struct EnrichState {
    pub mb: crate::enrich::MusicBrainz,
    pub running: std::sync::atomic::AtomicBool,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct EnrichProgress {
    done: usize,
    matched: usize,
    remaining: usize,
}

/// Processa até `limit` faixas pendentes no MusicBrainz (1 req/s). Emite "enrich-progress".
/// Faixas sem correspondência também são marcadas, para não serem consultadas de novo a cada execução.
#[tauri::command]
pub async fn enrich_run(app: AppHandle, db: State<'_, Db>, e: State<'_, EnrichState>, limit: i64) -> AppResult<usize> {
    use std::sync::atomic::Ordering;
    if e.running.swap(true, Ordering::SeqCst) {
        return Err(AppError::Msg("Identificação musical já em andamento.".into()));
    }
    let result: AppResult<usize> = async {
        let todo = crate::enrich::pending(&db, limit)?;
        let mut artist_cache: std::collections::HashMap<String, Vec<(String, i64)>> = Default::default();
        let (mut done, mut matched) = (0, 0);
        for (video_id, artist, title) in &todo {
            match e.mb.find(artist, title).await {
                Ok(Some(rec)) => {
                    let tmp = crate::enrich::to_attributes(video_id, &rec, &artist_cache);
                    let needs_artist = !tmp.iter().any(|a| a.kind == "genre");
                    if needs_artist {
                        if let Some(first) = tmp.iter().find(|a| a.kind == "artist") {
                            if !artist_cache.contains_key(&first.value) {
                                let g = e.mb.artist_genres(&first.value).await.unwrap_or_default();
                                artist_cache.insert(first.value.clone(), g);
                            }
                        }
                    }
                    let attrs = crate::enrich::to_attributes(video_id, &rec, &artist_cache);
                    db.attributes_replace(video_id, crate::enrich::SOURCE, &attrs)?;
                    matched += 1;
                }
                Ok(None) => {}
                Err(err) => {
                    log::warn!("MusicBrainz falhou para {video_id}: {err}");
                    continue; // não marca: tenta de novo numa próxima execução
                }
            }
            db.mark_enriched(video_id)?;
            done += 1;
            let _ = app.emit("enrich-progress", EnrichProgress { done, matched, remaining: todo.len() - done });
        }
        Ok(matched)
    }
    .await;
    e.running.store(false, Ordering::SeqCst);
    result
}
