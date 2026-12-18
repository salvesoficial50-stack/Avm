//! Armazenamento seguro de segredos: Cofre de Credenciais do Windows (Keychain no macOS,
//! keyring do kernel no Linux). Nada disso vai para o SQLite, para logs ou para a interface.

use crate::error::{AppError, AppResult};

pub trait SecretStore: Send + Sync {
    fn get(&self, key: &str) -> AppResult<Option<String>>;
    fn set(&self, key: &str, value: &str) -> AppResult<()>;
    fn delete(&self, key: &str) -> AppResult<()>;
}

pub struct OsKeyring;

const SERVICE: &str = "app.avm.player";

impl SecretStore for OsKeyring {
    fn get(&self, key: &str) -> AppResult<Option<String>> {
        let e = keyring::Entry::new(SERVICE, key).map_err(|e| AppError::Msg(format!("cofre de credenciais: {e}")))?;
        match e.get_password() {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(AppError::Msg(format!("cofre de credenciais: {e}"))),
        }
    }
    fn set(&self, key: &str, value: &str) -> AppResult<()> {
        keyring::Entry::new(SERVICE, key)
            .and_then(|e| e.set_password(value))
            .map_err(|e| AppError::Msg(format!("cofre de credenciais: {e}")))
    }
    fn delete(&self, key: &str) -> AppResult<()> {
        match keyring::Entry::new(SERVICE, key).and_then(|e| e.delete_credential()) {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(AppError::Msg(format!("cofre de credenciais: {e}"))),
        }
    }
}

#[cfg(test)]
pub struct MemoryStore(pub std::sync::Mutex<std::collections::HashMap<String, String>>);
#[cfg(test)]
impl SecretStore for MemoryStore {
    fn get(&self, k: &str) -> AppResult<Option<String>> { Ok(self.0.lock().unwrap().get(k).cloned()) }
    fn set(&self, k: &str, v: &str) -> AppResult<()> { self.0.lock().unwrap().insert(k.into(), v.into()); Ok(()) }
    fn delete(&self, k: &str) -> AppResult<()> { self.0.lock().unwrap().remove(k); Ok(()) }
}
