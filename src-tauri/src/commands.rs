//! Comandos expostos à interface. Só dados; nenhum segredo atravessa esta fronteira.

use crate::db::repo::{AttributeRow, Play, TrackRow};
use crate::db::Db;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub fn settings_get(db: State<Db>, key: String) -> AppResult<Option<serde_json::Value>> {
    db.setting_get(&key)
}
#[tauri::command]
pub fn settings_set(db: State<Db>, key: String, value: serde_json::Value) -> AppResult<()> {
    db.setting_set(&key, &value)
}
#[tauri::command]
pub fn queue_save(db: State<Db>, state: serde_json::Value) -> AppResult<()> {
    db.queue_save(&state)
}
#[tauri::command]
pub fn queue_load(db: State<Db>) -> AppResult<Option<serde_json::Value>> {
    db.queue_load()
}
#[tauri::command]
pub fn play_start(db: State<Db>, play: Play) -> AppResult<i64> {
    db.play_insert(&play)
}
#[tauri::command]
pub fn play_finish(db: State<Db>, id: i64, listened_ms: i64, skipped: bool) -> AppResult<()> {
    db.play_update(id, listened_ms, skipped)
}
#[tauri::command]
pub fn plays_recent(db: State<Db>, limit: i64) -> AppResult<Vec<Play>> {
    db.plays_recent(limit)
}
#[tauri::command]
pub fn library_list(db: State<Db>, include_unliked: bool) -> AppResult<Vec<TrackRow>> {
    db.tracks_list(include_unliked)
}
#[tauri::command]
pub fn library_set_classification(db: State<Db>, video_id: String, cls: String, confidence: f64, signals: serde_json::Value) -> AppResult<()> {
    db.set_classification(&video_id, &cls, confidence, &signals)
}
#[tauri::command]
pub fn library_set_override(db: State<Db>, video_id: String, value: Option<String>) -> AppResult<()> {
    db.set_user_override(&video_id, value.as_deref())
}
#[tauri::command]
pub fn library_set_attributes(db: State<Db>, video_id: String, source: String, attributes: Vec<AttributeRow>) -> AppResult<()> {
    if source == crate::enrich::SOURCE || source == "user" {
        return Err(crate::error::AppError::Msg("origem reservada".into()));
    }
    db.attributes_replace(&video_id, &source, &attributes)
}

/// Você confirma ou rejeita um atributo (ex.: um estilo errado). Fica registrado e sobrevive a novas identificações.
#[tauri::command]
pub fn attribute_set_validation(db: State<Db>, video_id: String, kind: String, value: String, validation: String) -> AppResult<()> {
    if validation != "user_confirmed" && validation != "rejected" {
        return Err(crate::error::AppError::Msg("validação inválida".into()));
    }
    let c = db.conn.lock().unwrap();
    c.execute("UPDATE track_attributes SET validation=?4 WHERE video_id=?1 AND kind=?2 AND value=?3", rusqlite::params![video_id, kind, value, validation])?;
    Ok(())
}
#[tauri::command]
pub fn app_info() -> serde_json::Value {
    serde_json::json!({ "version": env!("CARGO_PKG_VERSION"), "schema": crate::db::migrations::schema_version() })
}
