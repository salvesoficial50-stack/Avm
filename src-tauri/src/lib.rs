pub mod auth;
mod commands;
mod commands_yt;
pub mod db;
pub mod enrich;
pub mod error;
pub mod secrets;
pub mod sync;
pub mod youtube;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(
            // tamanho, posição e monitor da janela normal são lembrados; a tela cheia do Modo Quarto não
            // (ele só volta sozinho se o usuário marcar "Abrir já no Modo Quarto")
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(tauri_plugin_window_state::StateFlags::all() & !tauri_plugin_window_state::StateFlags::FULLSCREEN)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let db = db::Db::open(&dir.join("avm.sqlite"))?;
            if let Err(e) = db.backup_if_due() {
                log::warn!("backup diário falhou: {e}");
            }
            app.manage(db);
            let http = reqwest::Client::builder()
                .user_agent(concat!("AVM/", env!("CARGO_PKG_VERSION")))
                .timeout(std::time::Duration::from_secs(30))
                .build()?;
            app.manage(sync::Services {
                auth: auth::Auth::new(std::sync::Arc::new(secrets::OsKeyring), http.clone()),
                yt: youtube::YouTube::new(http),
                sync_lock: tokio::sync::Mutex::new(()),
            });
            app.manage(commands_yt::EnrichState { mb: enrich::MusicBrainz::new()?, running: Default::default() });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::settings_get,
            commands::settings_set,
            commands::queue_save,
            commands::queue_load,
            commands::play_start,
            commands::play_finish,
            commands::plays_recent,
            commands::library_list,
            commands::library_set_classification,
            commands::library_set_override,
            commands::library_set_attributes,
            commands::app_info,
            commands::attribute_set_validation,
            commands_yt::auth_status,
            commands_yt::auth_configure,
            commands_yt::auth_connect,
            commands_yt::auth_disconnect,
            commands_yt::sync_likes,
            commands_yt::sync_last,
            commands_yt::yt_search,
            commands_yt::yt_videos_meta,
            commands_yt::enrich_run,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o AVM");
}
