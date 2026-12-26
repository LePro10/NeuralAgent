//! Remote access: sign-in with the relay, the connection to it, and phones/browsers of the same
//! account served exactly like local clients — the same protocol, sealed end to end
//! (`na-crypto`). The relay only sees opaque envelopes.
//!
//! Sign-in runs in the system browser and comes back to this daemon's loopback port
//! (`/auth/callback`, RFC 8252). Tokens and this computer's device key are kept in the Windows
//! Credential Manager (release builds) or a file readable only by the user (D43).

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use axum::extract::{Query, State as AxState};
use axum::response::Html;
use futures_util::{SinkExt, StreamExt};
use na_crypto::{StaticKey, b64, fingerprint, host_accept, unb64};
use na_protocol::*;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::{Notify, mpsc};
use tokio_tungstenite::tungstenite::Message;

use crate::core::{Core, err};

pub const DEFAULT_RELAY: &str = "https://agent.neuralhub.dev";
const KEYCHAIN_SERVICE: &str = "dev.neuralhub.neuralagent.remote";

/// What this computer needs to talk to the relay. Secret: never part of the shared state.
#[derive(Clone, Serialize, Deserialize)]
struct Creds {
    relay: String,
    device_id: String,
    refresh: String,
    /// X25519 device key (base64url).
    key: String,
}

struct SignIn {
    verifier: String,
    redirect: String,
    message: Option<String>,
    started: Instant,
}

#[derive(Default)]
pub struct Remote {
    creds: Mutex<Option<Creds>>,
    flows: Mutex<HashMap<String, SignIn>>,
    access: Mutex<Option<(String, Instant)>>,
    /// Rotating refresh tokens must never be used twice at once.
    refreshing: tokio::sync::Mutex<()>,
    /// Restarts the connection loop (signed in/out, switched on/off).
    wake: Notify,
    http: reqwest::Client,
    /// The newest credentials are not on the disk (it was full): see `save_again`.
    unsaved: std::sync::atomic::AtomicBool,
    /// Questions of agents the relay knows of.
    told: Mutex<crate::waiting::Told>,
    /// Public keys of the account's devices, from the relay (device id → key).
    keys: Mutex<HashMap<String, (String, String, String)>>,
}

fn relay_default() -> String {
    std::env::var("NEURALAGENT_RELAY")
        .ok()
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| DEFAULT_RELAY.into())
        .trim_end_matches('/')
        .to_string()
}

fn platform() -> &'static str {
    match std::env::consts::OS {
        "macos" => "macos",
        "windows" => "windows",
        _ => "linux",
    }
}

fn off_flag(core: &Core) -> std::path::PathBuf {
    core.paths.root.join("remote-off")
}

// ───────────── credential storage ─────────────

#[cfg(all(not(debug_assertions), target_os = "windows"))]
mod store {
    pub fn get(_: &std::path::Path) -> Option<String> {
        keyring::Entry::new(super::KEYCHAIN_SERVICE, "device").ok()?.get_password().ok()
    }
    pub fn set(_: &std::path::Path, v: Option<&str>) -> anyhow::Result<()> {
        let e = keyring::Entry::new(super::KEYCHAIN_SERVICE, "device")?;
        match v {
            Some(v) => e.set_password(v)?,
            None => {
                let _ = e.delete_credential();
            }
        }
        Ok(())
    }
}

#[cfg(not(all(not(debug_assertions), target_os = "windows")))]
mod store {
    //! A file only the user can read. Not the macOS keychain: it ties an item to the exact
    //! binary, every update is a new unsigned one, and each update stopped the daemon at a
    //! keychain prompt (D43).
    fn path(root: &std::path::Path) -> std::path::PathBuf {
        root.join("remote-credentials.json")
    }
    pub fn get(root: &std::path::Path) -> Option<String> {
        std::fs::read_to_string(path(root)).ok().or_else(|| legacy(root))
    }
    /// 0.2.0 and older kept the credentials in the keychain: move them to the file once.
    #[cfg(all(not(debug_assertions), target_os = "macos"))]
    fn legacy(root: &std::path::Path) -> Option<String> {
        let e = keyring::Entry::new(super::KEYCHAIN_SERVICE, "device").ok()?;
        let v = e.get_password().ok()?;
        if crate::paths::write_private(&path(root), v.as_bytes()).is_ok() {
            let _ = e.delete_credential();
        }
        Some(v)
    }
    #[cfg(not(all(not(debug_assertions), target_os = "macos")))]
    fn legacy(_: &std::path::Path) -> Option<String> {
        let _ = super::KEYCHAIN_SERVICE;
        None
    }
    pub fn set(root: &std::path::Path, v: Option<&str>) -> anyhow::Result<()> {
        match v {
            Some(v) => crate::paths::write_private(&path(root), v.as_bytes()),
            None => {
                let _ = std::fs::remove_file(path(root));
                Ok(())
            }
        }
    }
}

fn save(core: &Core, creds: Option<Creds>) {
    let text = creds.as_ref().and_then(|c| serde_json::to_string(c).ok());
    if creds.is_none() {
        *core.remote.access.lock() = None;
    }
    let woke = {
        let mut now = core.remote.creds.lock();
        // A renewed token alone changes nothing about the line: hanging up would throw every phone out.
        let same = matches!((&*now, &creds), (Some(a), Some(b)) if (&a.relay, &a.device_id, &a.key) == (&b.relay, &b.device_id, &b.key));
        let saved = store::set(&core.paths.root, text.as_deref());
        if let Err(e) = &saved {
            tracing::error!("saving remote credentials: {e:#}");
        }
        core.remote.unsaved.store(saved.is_err(), Ordering::SeqCst);
        *now = creds;
        !same
    };
    if woke {
        core.remote.wake.notify_one();
    }
}

/// Credentials that could not be saved: the relay takes each of them only once, so with the ones
/// before them this computer would be signed out at the next start.
pub fn save_again(core: &Core) -> anyhow::Result<()> {
    if !core.remote.unsaved.load(Ordering::SeqCst) {
        return Ok(());
    }
    let creds = core.remote.creds.lock();
    if let Some(text) = creds.as_ref().map(serde_json::to_string).transpose()? {
        store::set(&core.paths.root, Some(&text))?;
    }
    core.remote.unsaved.store(false, Ordering::SeqCst);
    Ok(())
}

/// Loads saved credentials and starts the connection loop.
pub fn start(core: &Arc<Core>) {
    update(core, |r| {
        r.relay = relay_default();
        r.paused = off_flag(core).exists();
        r.status = RemoteStatus::Connecting;
        r.devices.clear();
    });
    let core = core.clone();
    tokio::spawn(async move {
        // Off the startup path: moving an old keychain item can wait on a macOS prompt.
        let root = core.paths.root.clone();
        let creds: Option<Creds> =
            tokio::task::spawn_blocking(move || store::get(&root)).await.ok().flatten().and_then(|s| serde_json::from_str(&s).ok());
        let fp = creds.as_ref().and_then(|c| device_key(c).ok()).map(|k| fingerprint(&k.public()));
        {
            // A sign-in that finished meanwhile wins.
            let mut g = core.remote.creds.lock();
            if g.is_none() {
                *g = creds.clone();
            }
        }
        if let Some(c) = &creds {
            update(&core, |r| {
                r.relay = c.relay.clone();
                r.fingerprint = fp;
            });
        } else if core.remote.creds.lock().is_none() {
            update(&core, |r| r.status = RemoteStatus::SignedOut);
        }
        // A crash in the loop must not leave remote access dead behind a stale "online".
        loop {
            match tokio::spawn(run(core.clone())).await {
                Err(e) if e.is_panic() => {
                    tracing::error!("relay connection loop crashed; restarting");
                    update(&core, |r| {
                        r.status = RemoteStatus::Offline;
                        r.error = Some("The connection to the relay crashed; retrying.".into());
                        r.devices.iter_mut().for_each(|d| d.online = false);
                    });
                    tokio::time::sleep(Duration::from_secs(5)).await;
                }
                _ => return,
            }
        }
    });
}

fn device_key(c: &Creds) -> anyhow::Result<StaticKey> {
    let b: [u8; 32] = unb64(&c.key)?.try_into().map_err(|_| anyhow::anyhow!("bad key"))?;
    Ok(StaticKey::from_bytes(b))
}

fn update(core: &Core, f: impl FnOnce(&mut RemoteState)) {
    let mut r = core.read(|s| s.remote.clone());
    let before = r.clone();
    f(&mut r);
    if r != before {
        core.emit(Event::RemoteSet { remote: r });
    }
}

/// Status from the account as the relay reports it.
fn account_status(core: &Core, user: &Value) {
    let status = match (user["status"].as_str(), user["remote"].as_bool()) {
        (Some("approved"), Some(false)) => RemoteStatus::Off,
        (Some("approved"), _) => RemoteStatus::Online,
        (Some("denied"), _) => RemoteStatus::Denied,
        (Some("blocked"), _) => RemoteStatus::Blocked,
        _ => RemoteStatus::Pending,
    };
    update(core, |r| {
        r.status = status;
        r.error = (user["remote"].as_bool() == Some(false)).then(|| "Remote access was switched off for this account.".into());
        r.account = Some(RemoteAccount {
            email: user["email"].as_str().unwrap_or_default().into(),
            name: user["name"].as_str().unwrap_or_default().into(),
            avatar: user["avatar"].as_str().map(str::to_string),
        });
    });
}

// ───────────── relay REST ─────────────

/// The relay this computer talks to (its signed-in one, else the default).
pub fn relay_url(core: &Core) -> String {
    core.remote.creds.lock().as_ref().map(|c| c.relay.clone()).unwrap_or_else(relay_default)
}

/// A fresh access token when signed in (problem reports then name the account).
pub async fn access_token(core: &Arc<Core>) -> Option<String> {
    if core.remote.creds.lock().is_none() {
        return None;
    }
    refresh(core).await.ok()
}

/// The shared HTTP client (rustls, sane timeouts).
pub fn http(core: &Core) -> &reqwest::Client {
    &core.remote.http
}

enum Fail {
    /// The relay no longer knows this device: signed out.
    SignedOut,
    Blocked,
    Other(String),
}

async fn refresh(core: &Arc<Core>) -> Result<String, Fail> {
    let _guard = core.remote.refreshing.lock().await;
    if let Some((t, exp)) = core.remote.access.lock().clone()
        && exp > Instant::now()
    {
        return Ok(t);
    }
    let Some(c) = core.remote.creds.lock().clone() else { return Err(Fail::SignedOut) };
    let res = core
        .remote
        .http
        .post(format!("{}/api/auth/refresh", c.relay))
        .json(&json!({ "refresh": c.refresh, "version": env!("CARGO_PKG_VERSION"), "os": crate::telemetry::os_label() }))
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(|e| Fail::Other(format!("relay unreachable ({})", e.without_url())))?;
    match res.status().as_u16() {
        200 => {}
        401 => return Err(Fail::SignedOut),
        403 => return Err(Fail::Blocked),
        s => return Err(Fail::Other(format!("relay answered {s}"))),
    }
    let v: Value = res.json().await.map_err(|e| Fail::Other(e.to_string()))?;
    let (Some(access), Some(new_refresh)) = (v["access"].as_str(), v["refresh"].as_str()) else {
        return Err(Fail::Other("unexpected answer from relay".into()));
    };
    let exp = Instant::now() + Duration::from_secs(v["expires_in"].as_u64().unwrap_or(900).saturating_sub(60));
    save(core, Some(Creds { refresh: new_refresh.into(), ..c }));
    *core.remote.access.lock() = Some((access.into(), exp));
    account_status(core, &v["user"]);
    Ok(access.into())
}

async fn api(core: &Arc<Core>, method: reqwest::Method, path: &str, body: Option<Value>) -> Result<Value, ApiError> {
    let relay = core.remote.creds.lock().as_ref().map(|c| c.relay.clone()).ok_or_else(|| err(ErrorCode::BadRequest, "not signed in"))?;
    // Twice at most: after a relay restart the cached access token is unknown there.
    for attempt in 0..2 {
        let access = match refresh(core).await {
            Ok(a) => a,
            Err(f) => return Err(fail(core, f)),
        };
        let mut req =
            core.remote.http.request(method.clone(), format!("{relay}{path}")).bearer_auth(access).timeout(Duration::from_secs(15));
        if let Some(b) = &body {
            req = req.json(b);
        }
        let res = req.send().await.map_err(|e| err(ErrorCode::Unavailable, format!("relay unreachable ({})", e.without_url())))?;
        let status = res.status();
        if status == reqwest::StatusCode::UNAUTHORIZED && attempt == 0 {
            *core.remote.access.lock() = None;
            continue;
        }
        let v: Value = res.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            return Err(err(ErrorCode::BadRequest, v["error"].as_str().unwrap_or("the relay refused this").to_string()));
        }
        return Ok(v);
    }
    Err(err(ErrorCode::Unavailable, "the relay did not accept this computer's sign-in"))
}

fn fail(core: &Core, f: Fail) -> ApiError {
    match f {
        Fail::SignedOut => {
            save(core, None);
            update(core, |r| {
                r.status = RemoteStatus::SignedOut;
                r.devices.clear();
                r.account = None;
                r.error = Some("Signed out. Sign in again to use remote access.".into());
            });
            err(ErrorCode::BadRequest, "signed out")
        }
        Fail::Blocked => {
            update(core, |r| r.status = RemoteStatus::Blocked);
            err(ErrorCode::Forbidden, "this account is blocked")
        }
        Fail::Other(m) => err(ErrorCode::Unavailable, m),
    }
}

// ───────────── requests from the desktop ─────────────

/// Every way to sign in that a relay can offer (`providers` in its /api/config).
const SIGN_IN: [&str; 4] = ["github", "google", "neural", "test"];

pub async fn handle(core: &Arc<Core>, req: Request) -> Result<Value, ApiError> {
    match req {
        Request::RemoteSignIn { provider, message } => {
            if !SIGN_IN.contains(&provider.as_str()) {
                return Err(err(ErrorCode::BadRequest, "unknown sign-in provider"));
            }
            let relay = relay_default();
            let port = *core.port.lock();
            let redirect = format!("http://127.0.0.1:{port}/auth/callback");
            let verifier = b64(&rand::random::<[u8; 32]>());
            let state = b64(&rand::random::<[u8; 24]>());
            let challenge = b64(&Sha256::digest(verifier.as_bytes()));
            let mut url =
                url::Url::parse(&format!("{relay}/auth/{provider}/start")).map_err(|e| err(ErrorCode::BadRequest, e.to_string()))?;
            url.query_pairs_mut()
                .append_pair("redirect_uri", &redirect)
                .append_pair("state", &state)
                .append_pair("code_challenge", &challenge)
                .append_pair("code_challenge_method", "S256");
            let mut flows = core.remote.flows.lock();
            flows.retain(|_, f| f.started.elapsed() < Duration::from_secs(600));
            flows.insert(state, SignIn { verifier, redirect, message: message.filter(|m| !m.trim().is_empty()), started: Instant::now() });
            update(core, |r| {
                r.relay = relay;
                r.error = None;
            });
            Ok(json!({ "url": url.as_str() }))
        }
        Request::RemoteSignOut => {
            let _ = api(core, reqwest::Method::POST, "/api/auth/logout", None).await;
            signed_out(core);
            Ok(Value::Null)
        }
        Request::RemoteSignOutEverywhere => {
            api(core, reqwest::Method::POST, "/api/devices/signout-all", None).await?;
            signed_out(core);
            Ok(Value::Null)
        }
        Request::RemoteEnable { enabled } => {
            let flag = off_flag(core);
            if enabled {
                let _ = std::fs::remove_file(&flag);
            } else {
                std::fs::write(&flag, b"").map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
            }
            tracing::info!(enabled, "remote access switched");
            update(core, |r| r.paused = !enabled);
            // A phone that pulled the switch still gets its answer before the line drops.
            let core = core.clone();
            tokio::spawn(async move {
                tokio::time::sleep(Duration::from_millis(if enabled { 0 } else { 300 })).await;
                core.remote.wake.notify_one();
            });
            Ok(Value::Null)
        }
        Request::RemotePair => {
            let v = api(core, reqwest::Method::POST, "/api/pair", None).await?;
            let creds = core.remote.creds.lock().clone().ok_or_else(|| err(ErrorCode::BadRequest, "not signed in"))?;
            let fp = device_key(&creds).map(|k| fingerprint(&k.public())).map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
            let code = v["code"].as_str().unwrap_or_default();
            let url = format!("{}/app/pair#c={code}&h={}&f={fp}", creds.relay, creds.device_id);
            let svg = qr_svg(&url).map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
            Ok(json!(RemotePairCode { url, expires_in: v["expires_in"].as_u64().unwrap_or(120) as u32, svg }))
        }
        Request::RemoteRevoke { device_id } => {
            api(core, reqwest::Method::DELETE, &format!("/api/devices/{device_id}"), None).await?;
            Ok(Value::Null)
        }
        _ => Err(err(ErrorCode::BadRequest, "not a remote request")),
    }
}

fn qr_svg(url: &str) -> anyhow::Result<String> {
    use qrcode::render::svg;
    let code = qrcode::QrCode::with_error_correction_level(url, qrcode::EcLevel::M)?;
    Ok(code
        .render::<svg::Color>()
        .min_dimensions(240, 240)
        .quiet_zone(true)
        .dark_color(svg::Color("black"))
        .light_color(svg::Color("white"))
        .build())
}

fn signed_out(core: &Core) {
    save(core, None);
    update(core, |r| {
        r.status = RemoteStatus::SignedOut;
        r.account = None;
        r.devices.clear();
        r.fingerprint = None;
        r.error = None;
    });
}

// ───────────── browser comes back from sign-in ─────────────

#[derive(Deserialize)]
pub struct Callback {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

fn page(title: &str, text: &str) -> Html<String> {
    Html(format!(
        "<!doctype html><meta charset=utf-8><title>NeuralAgent</title><body style='font-family:system-ui;display:grid;place-items:center;height:90vh;margin:0'>\
         <main style='text-align:center;max-width:28rem'><h2 style='font-weight:500'>{title}</h2><p>{text}</p></main>"
    ))
}

pub async fn callback(AxState(app): AxState<crate::server::App>, Query(q): Query<Callback>) -> Html<String> {
    let core = app.core;
    let flow = q.state.as_ref().and_then(|s| core.remote.flows.lock().remove(s));
    let Some(flow) = flow else {
        return page("This sign-in link expired", "Start again from NeuralAgent → Remote.");
    };
    if let Some(e) = q.error {
        update(&core, |r| r.error = Some(format!("Sign-in failed: {e}")));
        return page("Sign-in did not finish", "You can close this tab and try again in NeuralAgent.");
    }
    let Some(code) = q.code else { return page("Sign-in did not finish", "No code came back.") };
    match exchange(&core, &code, flow).await {
        Ok(()) => page("You're signed in", "You can close this tab and go back to NeuralAgent."),
        Err(e) => {
            tracing::warn!("sign-in exchange failed: {e}");
            update(&core, |r| r.error = Some(format!("Sign-in failed: {e}")));
            page("Sign-in failed", "You can close this tab and try again in NeuralAgent.")
        }
    }
}

async fn exchange(core: &Arc<Core>, code: &str, flow: SignIn) -> Result<(), String> {
    let relay = relay_default();
    // Keep the key of an earlier sign-in so phones paired before still trust this computer.
    let key = core.remote.creds.lock().as_ref().and_then(|c| device_key(c).ok()).unwrap_or_else(StaticKey::generate);
    let body = json!({
        "code": code,
        "verifier": flow.verifier,
        "redirect_uri": flow.redirect,
        "message": flow.message,
        "device": { "name": core.host.name, "platform": platform(), "kind": "host", "pubkey": b64(&key.public()) },
    });
    let res =
        core.remote.http.post(format!("{relay}/api/auth/exchange")).json(&body).send().await.map_err(|e| e.without_url().to_string())?;
    let ok = res.status().is_success();
    let v: Value = res.json().await.map_err(|e| e.to_string())?;
    if !ok {
        return Err(v["error"].as_str().unwrap_or("refused").to_string());
    }
    let (Some(access), Some(refresh), Some(device)) = (v["access"].as_str(), v["refresh"].as_str(), v["device_id"].as_str()) else {
        return Err("unexpected answer".into());
    };
    save(core, Some(Creds { relay: relay.clone(), device_id: device.into(), refresh: refresh.into(), key: b64(&key.to_bytes()) }));
    *core.remote.access.lock() = Some((access.into(), Instant::now() + Duration::from_secs(840)));
    update(core, |r| {
        r.relay = relay;
        r.fingerprint = Some(fingerprint(&key.public()));
        r.error = None;
    });
    account_status(core, &v["user"]);
    tracing::info!("signed in to the relay");
    Ok(())
}

// ───────────── the relay connection ─────────────

enum End {
    /// Something changed locally (switched off, signed out): look again right away.
    Wake,
    Retry(String),
    /// Stop until something changes locally.
    Park,
}

async fn run(core: Arc<Core>) {
    let mut backoff = 1u64;
    loop {
        let wake = core.remote.wake.notified();
        tokio::pin!(wake);
        wake.as_mut().enable();
        let creds = core.remote.creds.lock().clone();
        let end = match creds {
            None => End::Park,
            Some(_) if off_flag(&core).exists() => {
                update(&core, |r| {
                    r.status = RemoteStatus::Off;
                    r.devices.iter_mut().for_each(|d| d.online = false);
                });
                End::Park
            }
            Some(c) => {
                let began = Instant::now();
                let end = connect(&core, &c, wake.as_mut()).await;
                // It held for a while: this is a new drop, not the next failed try.
                if began.elapsed() > Duration::from_secs(60) {
                    backoff = 1;
                }
                end
            }
        };
        match end {
            End::Wake => backoff = 1,
            End::Park => {
                wake.await;
                backoff = 1;
            }
            End::Retry(why) => {
                tracing::info!("relay connection: {why}; retrying in {backoff}s");
                update(&core, |r| {
                    if matches!(r.status, RemoteStatus::Online | RemoteStatus::Connecting | RemoteStatus::Offline) {
                        r.status = RemoteStatus::Offline;
                        // The cause is in the log; the person reads what it means.
                        r.error = Some("This computer cannot reach the relay. It keeps trying.".into());
                    }
                });
                tokio::select! {
                    _ = tokio::time::sleep(Duration::from_secs(backoff)) => {}
                    _ = wake => {}
                }
                backoff = (backoff * 2).min(30);
            }
        }
    }
}

/// One end-to-end session with a phone or browser.
struct Sess {
    e2e: Arc<Mutex<na_crypto::Session>>,
    tx: mpsc::Sender<ClientMsg>,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Sess {
    fn drop(&mut self) {
        self.task.abort();
    }
}

/// How often the relay is asked whether it is there, and how long it may say nothing at all.
const PING: Duration = if cfg!(test) { Duration::from_millis(500) } else { Duration::from_secs(30) };
const QUIET: Duration = if cfg!(test) { Duration::from_secs(4) } else { Duration::from_secs(75) };

async fn connect(core: &Arc<Core>, c: &Creds, mut wake: std::pin::Pin<&mut tokio::sync::futures::Notified<'_>>) -> End {
    update(core, |r| {
        if !matches!(r.status, RemoteStatus::Pending | RemoteStatus::Denied) {
            r.status = RemoteStatus::Connecting;
        }
    });
    let access = match refresh(core).await {
        Ok(a) => a,
        Err(Fail::Other(m)) => return End::Retry(m),
        Err(f) => {
            fail(core, f);
            return End::Park;
        }
    };
    let Ok(key) = device_key(c) else { return End::Park };
    let ws_url = format!("{}/ws", c.relay.replacen("http", "ws", 1));
    let (ws, _) = match tokio::time::timeout(Duration::from_secs(15), tokio_tungstenite::connect_async(&ws_url)).await {
        Ok(Ok(x)) => x,
        Ok(Err(e)) => return End::Retry(format!("relay unreachable ({e})")),
        Err(_) => return End::Retry("relay did not answer".into()),
    };
    let (mut sink, mut stream) = ws.split();
    if sink.send(Message::Text(json!({ "t": "auth", "token": access }).to_string().into())).await.is_err() {
        return End::Retry("connection closed".into());
    }
    let (out_tx, mut out_rx) = mpsc::channel::<String>(1024);
    let mut sessions: HashMap<String, Sess> = HashMap::new();
    let mut ping = tokio::time::interval(PING);
    // Anything from the relay, pongs too: a line can be dead while sends still go into its buffer.
    let mut heard = Instant::now();
    let mut events = core.subscribe(None).rx;
    // The relay listens once it knows the account (`ready`). Then it hears of every question that is
    // still open and that it has not heard of, also of those from before this connection.
    let (mut ready, mut look) = (false, false);
    let mut way = crate::waiting::OnTheWay::default();
    // Home-screen widgets (glance.rs): a silent summary when the agents changed, at most once a minute.
    let mut glance_dirty = true;
    let mut glance_tick = tokio::time::interval(crate::glance::TICK);
    glance_tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let end = 'line: loop {
        if ready && std::mem::take(&mut look) {
            let due = core.read(|s| core.remote.told.lock().due(s, &mut way, |id| core.drivers.by(id)));
            for ask in due {
                if !sent(sink.send(Message::Text(ask.frame.into()))).await || !sent(sink.send(Message::Ping(ask.ping.into()))).await {
                    break 'line End::Retry("connection lost".into());
                }
            }
        }
        tokio::select! {
            _ = &mut wake => break End::Wake,
            ev = events.recv() => match ev {
                Ok((_, Event::Attention { session_id, kind: AttentionKind::Waiting, .. }))
                    if core.read(|s| s.sessions.contains_key(&session_id)) => look = true,
                Ok((_, Event::Attention { session_id, kind, by, .. })) => {
                    let kind = match kind {
                        AttentionKind::Done => "done",
                        AttentionKind::Waiting => "waiting",
                        AttentionKind::Error => "error",
                    };
                    let _ = out_tx.try_send(crate::waiting::notice(&session_id, kind, by.as_deref()));
                }
                // Too many events at once: a question may have been among those that were skipped.
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => (look, glance_dirty) = (true, true),
                Err(tokio::sync::broadcast::error::RecvError::Closed) => break End::Park,
                Ok((_, ev)) if crate::glance::touches(&ev) => glance_dirty = true,
                _ => {}
            },
            _ = glance_tick.tick(), if glance_dirty => match crate::glance::poll(&core) {
                crate::glance::Poll::Send(frame) => glance_dirty = out_tx.try_send(frame).is_err(),
                crate::glance::Poll::Same => glance_dirty = false,
                crate::glance::Poll::Wait => {}
            },
            _ = ping.tick() => {
                if heard.elapsed() > QUIET {
                    break End::Retry("relay went quiet".into());
                }
                if !sent(sink.send(Message::Ping(Default::default()))).await {
                    break End::Retry("connection lost".into());
                }
            },
            Some(text) = out_rx.recv() => if !sent(sink.send(Message::Text(text.into()))).await { break End::Retry("connection lost".into()) },
            m = stream.next() => {
                heard = Instant::now();
                let text = match m {
                    Some(Ok(Message::Text(t))) => t,
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break End::Retry("connection closed".into()),
                    Some(Ok(Message::Pong(p))) => {
                        core.remote.told.lock().heard(&p, &mut way);
                        continue;
                    }
                    Some(Ok(_)) => continue,
                };
                let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
                match v["t"].as_str() {
                    Some("ready") | Some("account") => {
                        account_status(core, &v["user"]);
                        ready = v["user"]["status"] == "approved" && v["user"]["remote"] == true;
                        look = true;
                        if ready {
                            update(core, |r| r.error = None);
                        } else {
                            sessions.clear();
                        }
                    }
                    Some("presence") => presence(core, c, &v["devices"], &mut sessions),
                    Some("route") => {
                        let (Some(from), Some(env)) = (v["from"].as_str(), v["env"].as_str()) else { continue };
                        envelope(core, &key, from, env, &mut sessions, &out_tx);
                    }
                    Some("revoked") => {
                        let reason = v["reason"].as_str().unwrap_or_default().to_string();
                        tracing::info!(reason, "relay closed the connection");
                        if reason.contains("blocked") {
                            update(core, |r| r.status = RemoteStatus::Blocked);
                            break End::Park;
                        }
                        // The relay restarted and forgot access tokens: get a new one, stay signed in.
                        if reason == "sign in again" {
                            *core.remote.access.lock() = None;
                            break End::Wake;
                        }
                        if reason.contains("signed out") || reason.contains("deleted") {
                            fail(core, Fail::SignedOut);
                            break End::Park;
                        }
                        break End::Retry(reason);
                    }
                    _ => {}
                }
            }
        }
    };
    let _ = tokio::time::timeout(Duration::from_secs(2), sink.send(Message::Close(None))).await;
    end
}

/// A send to the relay that cannot hang the loop on a stalled connection.
async fn sent<E>(f: impl std::future::Future<Output = Result<(), E>>) -> bool {
    matches!(tokio::time::timeout(Duration::from_secs(20), f).await, Ok(Ok(())))
}

fn presence(core: &Core, c: &Creds, devices: &Value, sessions: &mut HashMap<String, Sess>) {
    let list = devices.as_array().cloned().unwrap_or_default();
    let mut keys = HashMap::new();
    let mut out = vec![];
    for d in &list {
        let id = d["id"].as_str().unwrap_or_default().to_string();
        let platform = d["platform"].as_str().unwrap_or_default().to_string();
        let name = d["name"].as_str().unwrap_or_default().to_string();
        if d["online"] == true
            && let Some(k) = d["pubkey"].as_str()
        {
            keys.insert(id.clone(), (k.to_string(), platform.clone(), name.clone()));
        }
        out.push(RemoteDevice {
            this: id == c.device_id,
            id,
            name,
            platform,
            online: d["online"] == true,
            last_seen: d["last_seen"].as_i64().unwrap_or(0),
        });
    }
    // Sessions of devices that went away (offline or signed out) end here too.
    sessions.retain(|k, _| k.split_once(':').is_some_and(|(dev, _)| keys.contains_key(dev)));
    *core.remote.keys.lock() = keys;
    update(core, |r| r.devices = out);
}

fn route(to: &str, env: Value) -> String {
    json!({ "t": "route", "to": to, "env": env.to_string() }).to_string()
}

fn envelope(core: &Arc<Core>, key: &StaticKey, from: &str, env: &str, sessions: &mut HashMap<String, Sess>, out: &mpsc::Sender<String>) {
    let Ok(e) = serde_json::from_str::<Value>(env) else { return };
    let Some(sid) = e["sid"].as_str().filter(|s| !s.is_empty() && s.len() <= 64) else { return };
    let skey = format!("{from}:{sid}");
    match e["k"].as_str() {
        Some("hs1") => {
            // The client's key must be the one this account registered for that device.
            let Some((pubkey, platform, name)) = core.remote.keys.lock().get(from).cloned() else { return };
            if e["c"].as_str() != Some(pubkey.as_str()) {
                tracing::warn!(device = from, "handshake with a key that is not this device's: refused");
                return;
            }
            let (Some(ep), Some(cp)) = (e["e"].as_str().and_then(|s| unb64(s).ok()), unb64(&pubkey).ok()) else { return };
            let (Ok(ep), Ok(cp)) = (<[u8; 32]>::try_from(ep), <[u8; 32]>::try_from(cp)) else { return };
            let Ok((f, session)) = host_accept(key, ep, cp) else { return };
            if sessions.len() >= 64 {
                return;
            }
            let client = ClientInfo {
                kind: if platform == "android" { ClientKind::Android } else { ClientKind::Web },
                name,
                device_id: Some(from.to_string()),
            };
            let e2e = Arc::new(Mutex::new(session));
            let (tx, rx) = mpsc::channel::<ClientMsg>(256);
            let task = tokio::spawn(serve_session(core.clone(), client, rx, e2e.clone(), from.to_string(), sid.to_string(), out.clone()));
            sessions.insert(skey, Sess { e2e, tx, task });
            let _ = out.try_send(route(from, json!({ "k": "hs2", "sid": sid, "f": b64(&f) })));
            tracing::info!(device = from, "remote client connected (end-to-end)");
        }
        Some("d") => {
            let Some(s) = sessions.get(&skey) else {
                let _ = out.try_send(route(from, json!({ "k": "bye", "sid": sid })));
                return;
            };
            let opened = e["ct"].as_str().and_then(|c| unb64(c).ok()).map(|frame| s.e2e.lock().open(&frame));
            let msg = match opened {
                Some(Ok(pt)) => match serde_json::from_slice::<ClientMsg>(&pt) {
                    Ok(m) => Some(m),
                    // Sealed by the client (so authenticated) but not understood: a newer client
                    // (see `na_protocol::DAEMON_FEATURES`). Skip it, like a local connection does.
                    // Log only its type: serde's message can quote field values.
                    Err(err) => {
                        let (kind, id) = crate::server::not_understood(&String::from_utf8_lossy(&pt));
                        tracing::warn!(
                            device = from,
                            kind = %kind,
                            line = err.line(),
                            col = err.column(),
                            "remote client message not understood (newer client?): skipped"
                        );
                        // A request still gets its answer (like a local connection), so the client
                        // does not wait forever.
                        if let Some(id) = id
                            && let Ok(res) = serde_json::to_vec(&crate::server::not_understood_res(&kind, id))
                        {
                            // Sealed frames are counted: seal only what is sent, in one step.
                            if let Ok(slot) = out.try_reserve() {
                                let mut e2e = s.e2e.lock();
                                slot.send(route(from, json!({ "k": "d", "sid": sid, "ct": b64(&e2e.seal(&res)) })));
                            }
                        }
                        return;
                    }
                },
                _ => None,
            };
            match msg {
                // Never wait here: the session may itself wait on this loop to send its output.
                Some(m) => match s.tx.try_send(m) {
                    Ok(()) => {}
                    Err(mpsc::error::TrySendError::Full(_)) => {
                        tracing::warn!(device = from, "remote client sends faster than it is served: session closed");
                        sessions.remove(&skey);
                        let _ = out.try_send(route(from, json!({ "k": "bye", "sid": sid })));
                    }
                    Err(mpsc::error::TrySendError::Closed(_)) => {
                        sessions.remove(&skey);
                    }
                },
                None => {
                    tracing::warn!(device = from, "undecryptable or invalid frame: session closed");
                    sessions.remove(&skey);
                    let _ = out.try_send(route(from, json!({ "k": "bye", "sid": sid })));
                }
            }
        }
        Some("bye") => {
            sessions.remove(&skey);
        }
        _ => {}
    }
}

/// Runs one remote client like a local one: hello first, then the normal client loop. The
/// client's kind comes from its device on the relay, never from what it claims.
async fn serve_session(
    core: Arc<Core>,
    client: ClientInfo,
    mut rx: mpsc::Receiver<ClientMsg>,
    e2e: Arc<Mutex<na_crypto::Session>>,
    to: String,
    sid: String,
    relay: mpsc::Sender<String>,
) {
    let (out, mut out_rx) = mpsc::channel::<ServerMsg>(512);
    let writer = {
        let (e2e, to, sid) = (e2e.clone(), to.clone(), sid.clone());
        tokio::spawn(async move {
            while let Some(m) = out_rx.recv().await {
                let Ok(pt) = serde_json::to_vec(&m) else { continue };
                // Sealed frames are counted, and this session has two senders (see `envelope`):
                // wait for the slot first, then seal and send in one step.
                let Ok(slot) = relay.reserve().await else { break };
                let mut e2e = e2e.lock();
                slot.send(route(&to, json!({ "k": "d", "sid": sid, "ct": b64(&e2e.seal(&pt)) })));
            }
        })
    };
    match tokio::time::timeout(Duration::from_secs(15), rx.recv()).await {
        Ok(Some(ClientMsg::Hello { v, .. })) if v == PROTOCOL_VERSION => {
            let _ = out
                .send(ServerMsg::HelloOk {
                    v: PROTOCOL_VERSION,
                    daemon_version: env!("CARGO_PKG_VERSION").into(),
                    host: core.host.clone(),
                    features: crate::neuralcore::features(&core.paths.root),
                    run: Some(core.run.clone()),
                })
                .await;
            crate::server::run_channel(core, client, out, &mut rx).await;
        }
        _ => tracing::info!(device = %to, "remote client sent no valid hello"),
    }
    writer.abort();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tls_backend_is_chosen() {
        // Panicked in 0.2.0 ("Could not automatically determine the process-level CryptoProvider").
        crate::tls_init();
        let _ = rustls::ClientConfig::builder();
    }

    /// Phones are on that line: it must not end because the token behind it was renewed.
    #[tokio::test]
    async fn a_renewed_token_keeps_the_line() {
        let core = crate::core::test_core();
        let creds = |device: &str, refresh: &str| Creds {
            relay: "https://relay.invalid".into(),
            device_id: device.into(),
            refresh: refresh.into(),
            key: "k".into(),
        };
        let woke = async || tokio::time::timeout(Duration::from_millis(50), core.remote.wake.notified()).await.is_ok();
        save(&core, Some(creds("d", "1")));
        assert!(woke().await, "signed in");
        save(&core, Some(creds("d", "2")));
        assert!(!woke().await, "only renewed");
        assert_eq!(core.remote.creds.lock().as_ref().map(|c| c.refresh.clone()).as_deref(), Some("2"));
        save(&core, Some(creds("e", "3")));
        assert!(woke().await, "another sign-in");
        save(&core, None);
        assert!(woke().await, "signed out");
        std::fs::remove_dir_all(&core.paths.root).ok();
    }

    #[test]
    fn pairing_qr_is_svg() {
        let svg = qr_svg("https://agent.neuralhub.dev/app/pair#c=abc&h=def&f=0123").unwrap();
        assert!(svg.contains("<svg") && svg.contains("black"));
    }

    /// "Sign in with NeuralHub" is offered by the relay and was refused here.
    #[test]
    fn every_provider_of_the_relay_can_sign_in() {
        for p in ["github", "google", "neural"] {
            assert!(SIGN_IN.contains(&p), "{p}");
        }
    }

    #[test]
    fn status_from_account() {
        let v = |s: &str, remote: bool| json!({ "status": s, "remote": remote, "email": "a@b.c", "name": "A" });
        let cases = [
            (v("pending", true), RemoteStatus::Pending),
            (v("approved", true), RemoteStatus::Online),
            (v("approved", false), RemoteStatus::Off),
            (v("denied", true), RemoteStatus::Denied),
            (v("blocked", true), RemoteStatus::Blocked),
        ];
        for (user, want) in cases {
            let status = match (user["status"].as_str(), user["remote"].as_bool()) {
                (Some("approved"), Some(false)) => RemoteStatus::Off,
                (Some("approved"), _) => RemoteStatus::Online,
                (Some("denied"), _) => RemoteStatus::Denied,
                (Some("blocked"), _) => RemoteStatus::Blocked,
                _ => RemoteStatus::Pending,
            };
            assert_eq!(status, want);
        }
    }
}
