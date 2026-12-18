//! Login com o Google para aplicativos desktop (OAuth 2.0 "installed app"):
//! navegador do sistema + redirecionamento para 127.0.0.1 (loopback) + PKCE (S256) + parâmetro `state`.
//! Escopo único: youtube.readonly. O AVM nunca altera nem remove likes.
//!
//! Segurança: refresh token e client secret ficam só no cofre do sistema; o access token fica só em memória.
//! Nenhum token é registrado em log nem enviado à interface.

use crate::error::{AppError, AppResult};
use crate::secrets::SecretStore;
use base64::Engine;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::Mutex;

pub const SCOPE: &str = "https://www.googleapis.com/auth/youtube.readonly";
const AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
const REVOKE_ENDPOINT: &str = "https://oauth2.googleapis.com/revoke";

const K_REFRESH: &str = "google-refresh-token";
const K_SECRET: &str = "google-client-secret";
pub const SETTING_CLIENT_ID: &str = "google.clientId";

pub struct Pkce {
    pub verifier: String,
    pub challenge: String,
}

fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

pub fn random_token(n: usize) -> String {
    let mut b = vec![0u8; n];
    rand::rng().fill_bytes(&mut b);
    b64(&b)
}

pub fn pkce() -> Pkce {
    let verifier = random_token(48); // 64 caracteres, dentro de 43..128
    let challenge = b64(&Sha256::digest(verifier.as_bytes()));
    Pkce { verifier, challenge }
}

pub fn auth_url(client_id: &str, redirect: &str, challenge: &str, state: &str) -> String {
    let mut u = url::Url::parse(AUTH_ENDPOINT).unwrap();
    u.query_pairs_mut()
        .append_pair("client_id", client_id)
        .append_pair("redirect_uri", redirect)
        .append_pair("response_type", "code")
        .append_pair("scope", SCOPE)
        .append_pair("code_challenge", challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", state)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent");
    u.into()
}

/// Lê a primeira linha da requisição HTTP do redirecionamento e extrai `code` (validando `state`).
pub fn parse_redirect(request_line: &str, expected_state: &str) -> AppResult<String> {
    let path = request_line.split_whitespace().nth(1).ok_or_else(|| AppError::Msg("redirecionamento inválido".into()))?;
    let u = url::Url::parse(&format!("http://127.0.0.1{path}")).map_err(|_| AppError::Msg("redirecionamento inválido".into()))?;
    let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
    if let Some(e) = q.get("error") {
        return Err(AppError::Msg(if e == "access_denied" { "Autorização negada no Google.".into() } else { format!("Google retornou erro: {e}") }));
    }
    if q.get("state").map(String::as_str) != Some(expected_state) {
        return Err(AppError::Msg("Resposta de login não corresponde a esta sessão (state).".into()));
    }
    q.get("code").cloned().ok_or_else(|| AppError::Msg("Resposta de login sem código.".into()))
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: u64,
    refresh_token: Option<String>,
}

#[derive(Deserialize)]
struct TokenError {
    error: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    /// Client ID e secret do seu projeto no Google Cloud estão configurados
    pub configured: bool,
    /// há um refresh token válido no cofre
    pub connected: bool,
    /// o Google recusou o token salvo (expirou, foi revogado ou o app está em modo Teste há mais de 7 dias)
    pub needs_reconnect: bool,
}

struct Session {
    access_token: String,
    expires_at: Instant,
}

pub struct Auth {
    secrets: Arc<dyn SecretStore>,
    http: reqwest::Client,
    session: Mutex<Option<Session>>,
    needs_reconnect: std::sync::atomic::AtomicBool,
}

impl Auth {
    pub fn new(secrets: Arc<dyn SecretStore>, http: reqwest::Client) -> Self {
        Self { secrets, http, session: Mutex::new(None), needs_reconnect: false.into() }
    }

    pub fn status(&self, client_id: Option<&str>) -> AppResult<AuthStatus> {
        let configured = client_id.map(|c| !c.is_empty()).unwrap_or(false) && self.secrets.get(K_SECRET)?.is_some();
        let connected = self.secrets.get(K_REFRESH)?.is_some();
        Ok(AuthStatus { configured, connected, needs_reconnect: self.needs_reconnect.load(std::sync::atomic::Ordering::Relaxed) })
    }

    pub fn configure(&self, client_secret: &str) -> AppResult<()> {
        if client_secret.trim().is_empty() {
            return Err(AppError::Msg("Client secret vazio.".into()));
        }
        self.secrets.set(K_SECRET, client_secret.trim())
    }

    /// Fluxo completo de login. `open` abre a URL no navegador padrão do sistema.
    pub async fn connect(&self, client_id: &str, open: impl FnOnce(&str) -> AppResult<()>) -> AppResult<()> {
        let secret = self.secrets.get(K_SECRET)?.ok_or_else(|| AppError::Msg("Configure o client secret primeiro.".into()))?;
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let redirect = format!("http://127.0.0.1:{}", listener.local_addr()?.port());
        let p = pkce();
        let state = random_token(24);
        open(&auth_url(client_id, &redirect, &p.challenge, &state))?;

        let code = tokio::time::timeout(Duration::from_secs(300), async {
            loop {
                let (mut sock, _) = listener.accept().await?;
                let mut buf = vec![0u8; 8192];
                let n = sock.read(&mut buf).await?;
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let line = req.lines().next().unwrap_or_default().to_string();
                if line.starts_with("GET /favicon") {
                    let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n").await;
                    continue;
                }
                let result = parse_redirect(&line, &state);
                let body = match &result {
                    Ok(_) => "<h2 style='font-family:sans-serif'>AVM conectado. Pode fechar esta aba.</h2>".to_string(),
                    Err(e) => format!("<h2 style='font-family:sans-serif'>Falha no login do AVM: {e}</h2>"),
                };
                let resp = format!("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}", body.len(), body);
                let _ = sock.write_all(resp.as_bytes()).await;
                return result;
            }
        })
        .await
        .map_err(|_| AppError::Msg("Tempo de login esgotado (5 min).".into()))??;

        let resp = self
            .http
            .post(TOKEN_ENDPOINT)
            .form(&[
                ("code", code.as_str()),
                ("client_id", client_id),
                ("client_secret", secret.as_str()),
                ("code_verifier", p.verifier.as_str()),
                ("grant_type", "authorization_code"),
                ("redirect_uri", redirect.as_str()),
            ])
            .send()
            .await
            .map_err(net)?;
        let tok = parse_token(resp).await?;
        let refresh = tok.refresh_token.clone().ok_or_else(|| AppError::Msg("O Google não devolveu refresh token.".into()))?;
        self.secrets.set(K_REFRESH, &refresh)?;
        self.needs_reconnect.store(false, std::sync::atomic::Ordering::Relaxed);
        *self.session.lock().await = Some(Session { access_token: tok.access_token, expires_at: Instant::now() + Duration::from_secs(tok.expires_in.saturating_sub(60)) });
        Ok(())
    }

    /// Access token válido (renova com o refresh token quando necessário).
    pub async fn access_token(&self, client_id: &str) -> AppResult<String> {
        let mut s = self.session.lock().await;
        if let Some(sess) = s.as_ref() {
            if Instant::now() < sess.expires_at {
                return Ok(sess.access_token.clone());
            }
        }
        let refresh = self.secrets.get(K_REFRESH)?.ok_or(AppError::NotConnected)?;
        let secret = self.secrets.get(K_SECRET)?.unwrap_or_default();
        let resp = self
            .http
            .post(TOKEN_ENDPOINT)
            .form(&[("client_id", client_id), ("client_secret", secret.as_str()), ("refresh_token", refresh.as_str()), ("grant_type", "refresh_token")])
            .send()
            .await
            .map_err(net)?;
        match parse_token(resp).await {
            Ok(tok) => {
                if let Some(r) = tok.refresh_token.as_deref() {
                    self.secrets.set(K_REFRESH, r)?;
                }
                let at = tok.access_token.clone();
                *s = Some(Session { access_token: tok.access_token, expires_at: Instant::now() + Duration::from_secs(tok.expires_in.saturating_sub(60)) });
                Ok(at)
            }
            Err(AppError::InvalidGrant) => {
                self.needs_reconnect.store(true, std::sync::atomic::Ordering::Relaxed);
                Err(AppError::InvalidGrant)
            }
            Err(e) => Err(e),
        }
    }

    pub async fn invalidate_session(&self) {
        *self.session.lock().await = None;
    }

    pub async fn disconnect(&self) -> AppResult<()> {
        if let Some(r) = self.secrets.get(K_REFRESH)? {
            let _ = self.http.post(REVOKE_ENDPOINT).form(&[("token", r.as_str())]).send().await;
        }
        self.secrets.delete(K_REFRESH)?;
        *self.session.lock().await = None;
        self.needs_reconnect.store(false, std::sync::atomic::Ordering::Relaxed);
        Ok(())
    }
}

fn net(e: reqwest::Error) -> AppError {
    AppError::Msg(format!("Falha de rede: {}", e.without_url()))
}

async fn parse_token(resp: reqwest::Response) -> AppResult<TokenResponse> {
    let status = resp.status();
    let text = resp.text().await.map_err(net)?;
    if status.is_success() {
        return serde_json::from_str(&text).map_err(|_| AppError::Msg("Resposta de token inválida.".into()));
    }
    let err = serde_json::from_str::<TokenError>(&text).map(|e| e.error).unwrap_or_else(|_| status.to_string());
    if err == "invalid_grant" {
        Err(AppError::InvalidGrant)
    } else {
        Err(AppError::Msg(format!("Google recusou o login: {err}")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_is_s256_of_verifier() {
        let p = pkce();
        assert!(p.verifier.len() >= 43 && p.verifier.len() <= 128);
        assert_eq!(p.challenge, b64(&Sha256::digest(p.verifier.as_bytes())));
        assert_ne!(pkce().verifier, p.verifier);
    }

    #[test]
    fn auth_url_requests_only_readonly_scope_with_pkce() {
        let u = url::Url::parse(&auth_url("cid", "http://127.0.0.1:5000", "chal", "st")).unwrap();
        let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
        assert_eq!(q["scope"], SCOPE);
        assert_eq!(q["code_challenge_method"], "S256");
        assert_eq!(q["code_challenge"], "chal");
        assert_eq!(q["state"], "st");
        assert_eq!(q["redirect_uri"], "http://127.0.0.1:5000");
        assert_eq!(q["access_type"], "offline");
    }

    #[test]
    fn redirect_validates_state_and_errors() {
        assert_eq!(parse_redirect("GET /?state=abc&code=4%2F0xyz HTTP/1.1", "abc").unwrap(), "4/0xyz");
        assert!(parse_redirect("GET /?state=evil&code=x HTTP/1.1", "abc").is_err());
        assert!(parse_redirect("GET /?error=access_denied&state=abc HTTP/1.1", "abc").unwrap_err().to_string().contains("negada"));
    }

    #[tokio::test]
    async fn status_reflects_secret_store_without_exposing_values() {
        let store = Arc::new(crate::secrets::MemoryStore(Default::default()));
        let a = Auth::new(store.clone(), reqwest::Client::new());
        assert_eq!(a.status(Some("cid")).unwrap(), AuthStatus { configured: false, connected: false, needs_reconnect: false });
        a.configure("sekret").unwrap();
        assert!(a.status(Some("cid")).unwrap().configured);
        assert!(!a.status(None).unwrap().configured);
        store.set(K_REFRESH, "rt").unwrap();
        assert!(a.status(Some("cid")).unwrap().connected);
        let json = serde_json::to_string(&a.status(Some("cid")).unwrap()).unwrap();
        assert!(!json.contains("rt\"") && !json.contains("sekret"));
    }
}
