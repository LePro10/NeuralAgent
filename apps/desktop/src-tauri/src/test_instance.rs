//! A test app: a second NeuralAgent next to the installed one, to try a build with real agents
//! (`scripts/dev/test-app.sh`). It is one when its bundle identifier is not the release one (built
//! with `--config '{"identifier": …}'`) or `NEURALAGENT_TEST_INSTANCE=1`. The installed app, its
//! service and its agents must not notice it, so a test app:
//!
//! - starts only with its own `NEURALAGENT_HOME`, never the installed app's data dir or one around
//!   it ([`check_home`]; `daemon::data_dir` fails instead). Without that it would find the
//!   installed service and stop it on Cmd+Q.
//! - never touches autostart (LaunchAgents, the LaunchDaemon, `launchctl`): `autostart::Ctx` keeps
//!   it in a sandbox under its home and `autostart::set` refuses.
//! - signals only the service of its own home, never one the installed app lists ([`may_signal`]).
//! - registers no global hotkey, no wake word and no ducking (`voice.rs`).
//! - never updates itself (`update.rs`) and never resets permissions (`tccutil` takes the release
//!   identifier, `permissions.rs`).
//! - says "TEST" in the menu bar (`tray.rs`) and leaves `testapp.json` (pid, identifier, home) in
//!   its home for the script.
//!
//! Tests here are pure: `cargo test` may run in a shell that carries the real daemon's variables.

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use crate::daemon::APP_ID as RELEASE_ID;

const FLAG: &str = "NEURALAGENT_TEST_INSTANCE";
/// Written into the test app's home at start: `{ pid, identifier, home }`.
pub const MARKER: &str = "testapp.json";

static ACTIVE: OnceLock<bool> = OnceLock::new();
static IDENTIFIER: OnceLock<String> = OnceLock::new();

fn flag() -> Option<String> {
    std::env::var(FLAG).ok()
}

/// Is an app with this identifier (and this `NEURALAGENT_TEST_INSTANCE`) a test app?
pub fn decide(identifier: &str, flag: Option<&str>) -> bool {
    identifier != RELEASE_ID || flag == Some("1")
}

/// Called first thing in `run` and `run_service`, with the identifier compiled into this build.
pub fn init(identifier: &str) {
    let _ = IDENTIFIER.set(identifier.to_string());
    let _ = ACTIVE.set(decide(identifier, flag().as_deref()));
}

/// Is this process a test app (or its service host)?
pub fn active() -> bool {
    ACTIVE.get().copied().unwrap_or_else(|| flag().as_deref() == Some("1"))
}

/// "NeuralAgent Test" in a test app, else "NeuralAgent" (menu bar).
pub fn name() -> &'static str {
    if active() { "NeuralAgent Test" } else { "NeuralAgent" }
}

/// The installed app's data dir (the default when `NEURALAGENT_HOME` is not set).
pub fn installed_data_dir() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(RELEASE_ID))
}

/// `p` with symlinks resolved as far as it exists (`/tmp` is `/private/tmp` on macOS).
fn norm(p: &Path) -> PathBuf {
    if let Ok(c) = p.canonicalize() {
        return c;
    }
    match (p.parent(), p.file_name()) {
        (Some(parent), Some(name)) => norm(parent).join(name),
        _ => p.to_path_buf(),
    }
}

/// The home a test app may use: set, absolute, and neither the installed app's data dir, nor
/// inside it, nor around it.
pub fn check_home(home: Option<&OsStr>, installed: Option<&Path>) -> Result<PathBuf, String> {
    let Some(h) = home.filter(|h| !h.is_empty()) else {
        return Err("a test app needs its own NEURALAGENT_HOME (start it with scripts/dev/test-app.sh start)".into());
    };
    let h = PathBuf::from(h);
    if !h.is_absolute() {
        return Err(format!("NEURALAGENT_HOME must be an absolute path, not {}", h.display()));
    }
    if let Some(inst) = installed {
        let (a, b) = (norm(&h), norm(inst));
        if a.starts_with(&b) || b.starts_with(&a) {
            return Err(format!("NEURALAGENT_HOME {} is (or holds) the installed app's data dir; use a /tmp folder", h.display()));
        }
    }
    Ok(h)
}

/// The test app's home, or why it may not start.
pub fn home() -> Result<PathBuf, String> {
    check_home(std::env::var_os("NEURALAGENT_HOME").as_deref(), installed_data_dir().as_deref())
}

/// A test app without a home of its own does not start: the reason, else Ok.
pub fn check_start() -> Result<(), String> {
    if !active() {
        return Ok(());
    }
    home().map(|_| ())
}

/// Tells someone who opened the test app from Finder or the Dock why nothing happens.
pub fn refuse(why: &str) {
    eprintln!("NeuralAgent test app: {why}");
    #[cfg(target_os = "macos")]
    {
        let msg = why.replace('\\', "\\\\").replace('"', "\\\"");
        let _ = std::process::Command::new("/usr/bin/osascript")
            .args(["-e", &format!("display alert \"NeuralAgent Test does not start\" message \"{msg}\"")])
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .status();
    }
}

/// Leaves `testapp.json` in the home: the script waits for it and checks it before it trusts the pid.
pub fn write_marker(data: &Path) {
    let v = serde_json::json!({
        "pid": std::process::id(),
        "identifier": IDENTIFIER.get().map(String::as_str).unwrap_or(""),
        "home": data,
    });
    let _ = std::fs::write(data.join(MARKER), serde_json::to_vec_pretty(&v).unwrap_or_default());
}

/// May a test app send a signal to `pid`, the service its own home lists? Only one that answers
/// there, never one the installed app's data dir lists, never one running from the installed
/// app's files or bundle, never itself, and never a process it cannot identify.
pub fn may_signal(pid: u32, answers: bool, protected: &[u32], exe: Option<&Path>, installed: Option<&Path>, me: u32) -> bool {
    if pid <= 1 || pid == me || !answers || protected.contains(&pid) {
        return false;
    }
    let Some(exe) = exe else { return false };
    if installed.is_some_and(|d| exe.starts_with(d) || norm(exe).starts_with(norm(d))) {
        return false;
    }
    !exe.components().any(|c| c.as_os_str() == "NeuralAgent.app")
}

/// Pids the installed app's data dir lists (its service and its host).
fn protected_pids() -> Vec<u32> {
    let Some(dir) = installed_data_dir() else { return vec![] };
    ["daemon.json", "host.json"]
        .iter()
        .filter_map(|f| {
            let v: serde_json::Value = serde_json::from_slice(&std::fs::read(dir.join(f)).ok()?).ok()?;
            v.get("pid")?.as_u64().map(|p| p as u32)
        })
        .collect()
}

/// The executable of `pid` (`ps -o comm=` prints its full path on macOS).
fn exe_of(pid: u32) -> Option<PathBuf> {
    if !cfg!(unix) {
        return None;
    }
    let out = std::process::Command::new("ps").args(["-o", "comm=", "-p", &pid.to_string()]).output().ok()?;
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (out.status.success() && !s.is_empty()).then(|| PathBuf::from(s))
}

/// [`may_signal`] for a live pid.
pub fn may_stop(pid: u32, answers: bool) -> bool {
    may_signal(pid, answers, &protected_pids(), exe_of(pid).as_deref(), installed_data_dir().as_deref(), std::process::id())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn who_is_a_test_app() {
        assert!(!decide("dev.neuralhub.neuralagent", None));
        assert!(!decide("dev.neuralhub.neuralagent", Some("0")));
        assert!(decide("dev.neuralhub.neuralagent", Some("1")));
        // Another identifier is a test app even without the variable (opened from Finder).
        assert!(decide("dev.neuralhub.neuralagent.test", None));
        assert!(decide("dev.neuralhub.neuralagent.test", Some("0")));
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("na-testinst-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d.canonicalize().unwrap()
    }

    #[test]
    fn a_test_app_needs_its_own_home() {
        let root = tmp("home");
        let installed = root.join("Library/Application Support/dev.neuralhub.neuralagent");
        std::fs::create_dir_all(&installed).unwrap();
        let inst = Some(installed.as_path());
        let os = |p: &Path| p.as_os_str().to_owned();
        // Unset, empty, relative: no.
        assert!(check_home(None, inst).is_err());
        assert!(check_home(Some(OsStr::new("")), inst).is_err());
        assert!(check_home(Some(OsStr::new("na-test")), inst).is_err());
        // The installed app's data dir, a folder in it, or one that holds it: no.
        assert!(check_home(Some(&os(&installed)), inst).is_err());
        assert!(check_home(Some(&os(&installed.join("sub"))), inst).is_err());
        assert!(check_home(Some(&os(&root)), inst).is_err());
        assert!(check_home(Some(OsStr::new("/")), inst).is_err());
        // Also through a symlink.
        let link = root.join("link");
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&installed, &link).unwrap();
            assert!(check_home(Some(&os(&link)), inst).is_err());
        }
        // A folder of its own (existing or not): yes, as given.
        let own = root.join("na-testapp");
        assert_eq!(check_home(Some(&os(&own)), inst).unwrap(), own);
        std::fs::create_dir_all(&own).unwrap();
        assert_eq!(check_home(Some(&os(&own)), inst).unwrap(), own);
        #[cfg(unix)]
        assert!(check_home(Some(OsStr::new("/tmp/na-testapp")), inst).is_ok());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_test_app_signals_only_its_own_service() {
        let installed = Path::new("/Users/me/Library/Application Support/dev.neuralhub.neuralagent");
        let own = Path::new("/repo/target/na-testapp/neuralagentd");
        let ok = |pid, answers, protected: &[u32], exe: Option<&Path>| may_signal(pid, answers, protected, exe, Some(installed), 4242);
        assert!(ok(500, true, &[348], Some(own)));
        // Not when its own home's service does not answer (stale daemon.json, pid reused).
        assert!(!ok(500, false, &[348], Some(own)));
        // Never a pid the installed app lists, nor itself, init or a process it cannot see.
        assert!(!ok(348, true, &[348], Some(own)));
        assert!(!ok(4242, true, &[], Some(own)));
        assert!(!ok(1, true, &[], Some(own)));
        assert!(!ok(0, true, &[], Some(own)));
        assert!(!ok(500, true, &[], None));
        // Never one running from the installed app's files or bundle.
        assert!(!ok(500, true, &[], Some(&installed.join("bin/neuralagentd-0.6.0"))));
        assert!(!ok(500, true, &[], Some(Path::new("/Applications/NeuralAgent.app/Contents/MacOS/neuralagent"))));
        // The test bundle itself is fine.
        assert!(ok(500, true, &[], Some(Path::new("/repo/target/debug/bundle/macos/NeuralAgent Test.app/Contents/MacOS/neuralagent"))));
    }
}
