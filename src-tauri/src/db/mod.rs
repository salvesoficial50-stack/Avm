//! Persistência local (SQLite em modo WAL) com migrações versionadas e backups rotativos.

pub mod migrations;
pub mod repo;

use crate::error::AppResult;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub struct Db {
    pub conn: Mutex<Connection>,
    pub path: PathBuf,
}

impl Db {
    pub fn open(path: &Path) -> AppResult<Self> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let conn = match Self::open_checked(path) {
            Ok(c) => c,
            Err(e) => {
                // Banco corrompido: preserva o arquivo e tenta restaurar o backup mais recente.
                log::error!("falha ao abrir o banco ({e}); tentando recuperar do backup");
                let broken = path.with_extension(format!("corrupt-{}", chrono::Utc::now().timestamp()));
                let _ = std::fs::rename(path, &broken);
                if let Some(b) = latest_backup(path) {
                    std::fs::copy(&b, path)?;
                }
                Self::open_checked(path)?
            }
        };
        migrations::migrate(&conn)?;
        Ok(Self { conn: Mutex::new(conn), path: path.to_path_buf() })
    }

    pub fn open_in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys=ON;")?;
        migrations::migrate(&conn)?;
        Ok(Self { conn: Mutex::new(conn), path: PathBuf::from(":memory:") })
    }

    fn open_checked(path: &Path) -> AppResult<Connection> {
        let conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;")?;
        let ok: String = conn.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
        if ok != "ok" {
            return Err(crate::error::AppError::Msg(format!("quick_check: {ok}")));
        }
        Ok(conn)
    }

    /// Cria um backup consistente (API de backup online do SQLite) e mantém os `keep` mais recentes.
    pub fn backup(&self, keep: usize) -> AppResult<PathBuf> {
        let dir = backup_dir(&self.path);
        std::fs::create_dir_all(&dir)?;
        let target = dir.join(format!("avm-{}.sqlite", chrono::Local::now().format("%Y%m%d-%H%M%S")));
        {
            let conn = self.conn.lock().unwrap();
            let mut dst = Connection::open(&target)?;
            let b = rusqlite::backup::Backup::new(&conn, &mut dst)?;
            b.run_to_completion(256, std::time::Duration::from_millis(5), None)?;
        }
        let mut all = list_backups(&self.path);
        all.sort();
        while all.len() > keep {
            let _ = std::fs::remove_file(all.remove(0));
        }
        Ok(target)
    }

    /// Faz backup se o último tiver mais de 24 h.
    pub fn backup_if_due(&self) -> AppResult<()> {
        let due = match latest_backup(&self.path).and_then(|p| std::fs::metadata(p).ok()?.modified().ok()) {
            Some(t) => t.elapsed().map(|e| e.as_secs() > 86_400).unwrap_or(true),
            None => true,
        };
        if due && self.path.to_str() != Some(":memory:") {
            self.backup(7)?;
        }
        Ok(())
    }
}

fn backup_dir(db: &Path) -> PathBuf {
    db.parent().unwrap_or(Path::new(".")).join("backups")
}
fn list_backups(db: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(backup_dir(db))
        .map(|rd| rd.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.extension().map(|x| x == "sqlite").unwrap_or(false)).collect())
        .unwrap_or_default()
}
fn latest_backup(db: &Path) -> Option<PathBuf> {
    let mut all = list_backups(db);
    all.sort();
    all.pop()
}
