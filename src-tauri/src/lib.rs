mod commands;
pub mod db;
pub mod error;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let db = db::Db::open(&dir.join("avm.sqlite"))?;
            if let Err(e) = db.backup_if_due() {
                log::warn!("backup diário falhou: {e}");
            }
            app.manage(db);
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
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o AVM");
}
