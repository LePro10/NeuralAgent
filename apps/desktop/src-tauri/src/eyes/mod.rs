//! Eyes and hands for agents in the real window: screenshots, frame bursts, native input events
//! and `eval`, over a unix socket in the test home (`scripts/dev/eyes.mjs`, scripts/dev/README.md).
//!
//! Debug builds for macOS only (`lib.rs` does not compile the module otherwise), and on only when
//! all of this holds: a bundle identifier other than the release one, `NEURALAGENT_EYES=1`, and a
//! test home (`test_instance::check_home`). No network port is opened.

mod mac;
mod proto;

use std::io::{BufRead, BufReader, Write};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::net::{UnixListener, UnixStream};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use tauri::plugin::TauriPlugin;
use tauri::{AppHandle, Manager, WebviewWindow, Wry};

use crate::test_instance;

pub const SOCKET: &str = "eyes.sock";
static ON: OnceLock<bool> = OnceLock::new();

/// May the harness run? Never with the release identifier, whatever the environment says.
pub fn decide(identifier: &str, flag: Option<&str>, home_ok: bool) -> bool {
    identifier != crate::daemon::APP_ID && flag == Some("1") && home_ok
}

/// Called once, first thing in `run`.
pub fn init(identifier: &str) -> bool {
    *ON.get_or_init(|| decide(identifier, std::env::var("NEURALAGENT_EYES").ok().as_deref(), test_instance::home().is_ok()))
}

pub fn enabled() -> bool {
    ON.get().copied().unwrap_or(false)
}

/// Before the app is built: the window takes no focus, and it is made by `open`, not by Tauri.
pub fn configure(config: &mut tauri::Config) {
    if let Some(w) = config.app.windows.first_mut() {
        w.focus = false;
        w.create = false;
    }
}

/// The window, with a web storage of its own for each home (else all instances, and every "first
/// run", would share one, and one's Settings would change another's window). Tauri drops the
/// config's `dataStoreIdentifier` on the way to the web view, so it has to be said here.
pub fn open(app: &tauri::App) -> anyhow::Result<()> {
    let home = test_instance::home().map_err(|e| anyhow::anyhow!("{e}"))?;
    // `store.id` in the home: a random value the script writes, so a new home is a first run.
    let seed = std::fs::read_to_string(home.join("store.id")).unwrap_or_else(|_| home.display().to_string());
    let config = app.config().app.windows.first().ok_or_else(|| anyhow::anyhow!("no window in the config"))?;
    tauri::WebviewWindowBuilder::from_config(app.handle(), config)?.data_store_identifier(store_id(seed.trim())).build()?;
    Ok(())
}

/// The page from a folder instead of the one inside the binary (`NEURALAGENT_EYES_DIST`): a UI
/// change then needs only `vite build` and a reload, on the same origin, CSP and lazy chunks.
pub fn dist(context: &mut tauri::Context<Wry>) {
    let Some(dir) = std::env::var_os("NEURALAGENT_EYES_DIST").map(std::path::PathBuf::from).filter(|d| d.join("index.html").is_file())
    else {
        return;
    };
    // (A placeholder while the two change places.)
    let built = context.set_assets(Box::new(Disk { dir: std::path::PathBuf::new(), built: None }));
    context.set_assets(Box::new(Disk { dir, built: Some(built) }));
}

struct Disk {
    dir: std::path::PathBuf,
    built: Option<Box<dyn tauri::Assets<Wry>>>,
}

impl tauri::Assets<Wry> for Disk {
    fn get(&self, key: &tauri::utils::assets::AssetKey) -> Option<std::borrow::Cow<'_, [u8]>> {
        let rel = key.as_ref().trim_start_matches('/');
        if rel.split('/').any(|p| p == "..") {
            return None;
        }
        std::fs::read(self.dir.join(rel)).ok().map(Into::into)
    }

    fn iter(&self) -> Box<tauri::utils::assets::AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }

    /// The hashes of the page's own inline scripts, as the build inside the binary had them.
    fn csp_hashes(&self, path: &tauri::utils::assets::AssetKey) -> Box<dyn Iterator<Item = tauri::utils::assets::CspHash<'_>> + '_> {
        match &self.built {
            Some(b) => b.csp_hashes(path),
            None => Box::new(std::iter::empty()),
        }
    }
}

/// 16 bytes from a name (FNV-1a twice).
pub fn store_id(name: &str) -> [u8; 16] {
    let fnv = |start: u64| name.bytes().fold(start, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    let mut out = [0; 16];
    out[..8].copy_from_slice(&fnv(0xcbf2_9ce4_8422_2325).to_be_bytes());
    out[8..].copy_from_slice(&fnv(0x8422_2325_cbf2_9ce4).to_be_bytes());
    out
}

/// The script every page of an eyes instance starts with.
pub fn plugin() -> TauriPlugin<Wry> {
    let mut p = tauri::plugin::Builder::new("eyes");
    if enabled() {
        p = p.js_init_script(include_str!("init.js"));
    }
    p.build()
}

/// `WxH` in points.
pub fn parse_size(s: &str) -> Option<(f64, f64)> {
    let (w, h) = s.split_once('x')?;
    let (w, h) = (w.parse().ok()?, h.parse().ok()?);
    (w >= 100.0 && h >= 100.0).then_some((w, h))
}

/// Sets the window up (behind everything, drawing even when covered, looking active) and listens.
pub fn start(app: &AppHandle, data: &std::path::Path) -> anyhow::Result<()> {
    let window = app.get_webview_window("main").ok_or_else(|| anyhow::anyhow!("no main window"))?;
    if let Some((w, h)) = std::env::var("NEURALAGENT_EYES_SIZE").ok().as_deref().and_then(parse_size) {
        window.set_size(tauri::LogicalSize::new(w, h))?;
    }
    window.set_position(tauri::LogicalPosition::new(40.0, 40.0))?;
    let front = std::env::var("NEURALAGENT_EYES_FRONT").as_deref() == Ok("1");
    let target = Target { app: app.clone(), window };
    mac::prepare(&target, front)?;

    let path = data.join(SOCKET);
    let _ = std::fs::remove_file(&path);
    let listener = UnixListener::bind(&path)?;
    std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))?;

    // A film of the start itself: from now on, before the page has painted.
    if let Ok(spec) = std::env::var("NEURALAGENT_EYES_BOOT")
        && let Ok(req) = serde_json::from_str::<serde_json::Value>(&spec)
    {
        let t = target.clone();
        std::thread::spawn(move || {
            if let Err(e) = proto::film(&t, &req) {
                tracing::warn!("eyes boot film: {e:#}");
            }
        });
    }
    std::thread::Builder::new().name("eyes".into()).spawn(move || {
        for stream in listener.incoming().flatten() {
            let t = target.clone();
            std::thread::spawn(move || serve(t, stream));
        }
    })?;
    tracing::info!("eyes: listening in the test home");
    Ok(())
}

/// The window the harness looks at.
#[derive(Clone)]
pub struct Target {
    pub app: AppHandle,
    pub window: WebviewWindow,
}

impl Target {
    /// Runs `f` on the main thread with the WKWebView and NSWindow and waits for what it returns.
    pub fn main<T: Send + 'static>(&self, f: impl FnOnce(mac::Views) -> T + Send + 'static) -> anyhow::Result<T> {
        let (tx, rx) = std::sync::mpsc::channel();
        self.window.with_webview(move |w| {
            let _ = tx.send(f(mac::Views::new(w.inner(), w.ns_window())));
        })?;
        rx.recv_timeout(Duration::from_secs(10)).map_err(|_| anyhow::anyhow!("the main thread did not answer in 10 s"))
    }
}

/// One JSON request per line, one JSON answer per line.
fn serve(t: Target, stream: UnixStream) {
    let Ok(read) = stream.try_clone() else { return };
    let mut write = stream;
    for line in BufReader::new(read).lines() {
        let Ok(line) = line else { return };
        let t0 = Instant::now();
        let out = serde_json::from_str::<serde_json::Value>(&line).map_err(anyhow::Error::from).and_then(|req| proto::handle(&t, &req));
        let mut v = match out {
            Ok(r) => serde_json::json!({ "ok": true, "r": r }),
            Err(e) => serde_json::json!({ "ok": false, "err": format!("{e:#}") }),
        };
        v["ms"] = serde_json::json!(t0.elapsed().as_secs_f64() * 1000.0);
        if writeln!(write, "{v}").is_err() {
            return;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_in_the_installed_app() {
        assert!(!decide("dev.neuralhub.neuralagent", Some("1"), true));
        assert!(!decide("dev.neuralhub.neuralagent.eyes", None, true));
        assert!(!decide("dev.neuralhub.neuralagent.eyes", Some("0"), true));
        assert!(!decide("dev.neuralhub.neuralagent.eyes", Some("1"), false));
        assert!(decide("dev.neuralhub.neuralagent.eyes", Some("1"), true));
    }

    #[test]
    fn every_home_has_its_own_web_storage() {
        assert_eq!(store_id("/tmp/na-eyes-a"), store_id("/tmp/na-eyes-a"));
        assert_ne!(store_id("/tmp/na-eyes-a"), store_id("/tmp/na-eyes-b"));
    }

    #[test]
    fn sizes() {
        assert_eq!(parse_size("1440x900"), Some((1440.0, 900.0)));
        assert_eq!(parse_size("1440"), None);
        assert_eq!(parse_size("10x900"), None);
    }
}
