//! What the service keeps for the person on disk, and what happens when that goes wrong (D128).
//!
//! - `state.json` that cannot be read is put aside (`state.unreadable-<time>.json`), never replaced.
//!   What still fits is taken from it; else the copy of the last start that went well is used
//!   (`state.last.json`; a day old at most).
//! - The small files with keys and the sign-in are looked at once, at the start. After that nothing
//!   is written over a file that cannot be read.
//! - A save that fails is tried again until it works.
//! - The person is told in plain words (`State::trouble`). The first sentence is the headline of a note:
//!   it has room for about 35 characters.

use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use na_protocol::Event;
use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

use crate::core::Core;
use crate::paths::write_private;

/// The copy made at every start that could read the state, and once a day after that.
const LAST: &str = "state.last.json";
const A_DAY: Duration = Duration::from_secs(24 * 3600);

/// The files with keys and the sign-in, and what the person calls them.
const KEYS: [(&str, &str); 3] =
    [("mcp-secrets.json", "keys of your MCP servers"), ("keys.json", "API keys"), ("remote-credentials.json", "sign-in for remote access")];

/// The saved state, and what to tell the person when it was not all there.
pub fn state<T: Default + Serialize + DeserializeOwned>(root: &Path) -> (T, Option<String>) {
    let path = root.join("state.json");
    let bytes = match read(&path) {
        Ok(Some(b)) => b,
        // The very first start. (The state is never missing after one, unless somebody took it away.)
        Ok(None) if !root.join(LAST).exists() => return (T::default(), None),
        Ok(None) => vec![],
        Err(e) => {
            tracing::error!("state.json cannot be read: {e}");
            vec![]
        }
    };
    let e = match serde_json::from_slice(&bytes) {
        Ok(state) => {
            if let Err(e) = write_private(&root.join(LAST), &bytes) {
                tracing::warn!("no copy of the state: {e:#}");
            }
            return (state, None);
        }
        Err(e) => e,
    };
    tracing::error!("state.json is not what it should be: {e}");
    let kept = if put_aside(&path) { " The old file is kept." } else { "" };
    // Written by a newer version, or one value is off.
    if let Ok(v @ Value::Object(_)) = serde_json::from_slice(&bytes) {
        let (state, left_out) = what_fits(v);
        tracing::warn!("left out: {}", left_out.join(", "));
        return (
            state,
            Some(format!("Some saved data could not be read. It was left out; the rest of your workspaces and settings is here.{kept}")),
        );
    }
    let last = root.join(LAST);
    let when = std::fs::metadata(&last).and_then(|m| m.modified()).ok();
    if let Ok(Some(b)) = read(&last)
        && let Ok(v @ Value::Object(_)) = serde_json::from_slice(&b)
    {
        let when = when.map(|t| chrono::DateTime::<chrono::Local>::from(t).format(" as of %b %-d, %H:%M").to_string()).unwrap_or_default();
        return (what_fits(v).0, Some(format!("Saved data could not be read. Your workspaces and settings are back{when}.{kept}")));
    }
    (T::default(), Some(format!("Saved data could not be read. NeuralAgent started without your workspaces and settings.{kept}")))
}

/// The service runs for weeks: a copy older than a day is replaced by what was just saved.
pub fn copy(root: &Path, state: &[u8]) {
    let last = root.join(LAST);
    let fresh = std::fs::metadata(&last).and_then(|m| m.modified()).is_ok_and(|t| t.elapsed().is_ok_and(|age| age < A_DAY));
    if !fresh && let Err(e) = write_private(&last, state) {
        tracing::warn!("no copy of the state: {e:#}");
    }
}

/// Looks at the other files once. One that is no JSON is put aside, so that nothing replaces it.
pub fn keys(root: &Path) -> Option<String> {
    let broken = |name: &str| {
        let path = root.join(name);
        let bytes = read(&path).ok().flatten()?;
        serde_json::from_slice::<Value>(&bytes).is_err().then(|| {
            tracing::error!("{name} is not what it should be");
            put_aside(&path);
        })
    };
    broken("neural.json");
    let lost: Vec<&str> = KEYS.iter().filter(|(name, _)| broken(name).is_some()).map(|(_, what)| *what).collect();
    (!lost.is_empty()).then(|| format!("Saved keys could not be read. Please enter again: {}. The old file is kept.", lost.join(", ")))
}

/// A JSON file that is about to be changed: empty when there is none, an error when it is there and
/// cannot be read (it would be replaced).
pub fn to_change<T: Default + DeserializeOwned>(path: &Path) -> Result<T> {
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let Some(bytes) = read(path).with_context(|| format!("{name} cannot be read"))? else { return Ok(T::default()) };
    serde_json::from_slice(&bytes).with_context(|| format!("{name} cannot be read"))
}

/// `None`: there is no such file. Tries again for a moment: a computer that has just started is busy.
fn read(path: &Path) -> std::io::Result<Option<Vec<u8>>> {
    let mut tries = 0;
    loop {
        match std::fs::read(path) {
            Ok(b) => return Ok(Some(b)),
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            Err(e) if tries >= 3 => return Err(e),
            Err(_) => tries += 1,
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

/// Renames `name.json` to `name.unreadable-<time>.json`. Whether there is one now.
fn put_aside(path: &Path) -> bool {
    let stem = path.file_stem().unwrap_or_default().to_string_lossy();
    let time = chrono::Local::now().format("%Y%m%d-%H%M%S-%3f");
    let r = std::fs::rename(path, path.with_file_name(format!("{stem}.unreadable-{time}.json")));
    if let Err(e) = &r
        && e.kind() != ErrorKind::NotFound
    {
        tracing::error!("could not put {} aside: {e}", path.display());
    }
    r.is_ok()
}

/// As much of `v` as a `T` takes, on top of an empty one, and the names of what it does not take.
fn what_fits<T: Default + Serialize + DeserializeOwned>(v: Value) -> (T, Vec<String>) {
    let mut all = serde_json::to_value(T::default()).unwrap_or_else(|_| json!({}));
    let mut left_out = vec![];
    fit(&mut all, &mut String::new(), v, &|v| T::deserialize(v).is_ok(), &mut left_out);
    (serde_json::from_value(all).unwrap_or_default(), left_out)
}

/// Puts `v` at `at` (a JSON pointer) in `all` if the whole still reads; else its parts, one by one.
fn fit(all: &mut Value, at: &mut String, v: Value, reads: &dyn Fn(&Value) -> bool, left_out: &mut Vec<String>) {
    let before = all.pointer(at).cloned();
    if put(all, at, Some(v.clone())) && reads(all) {
        return;
    }
    put(all, at, before.clone());
    let len = at.len();
    match v {
        Value::Object(m) if before.as_ref().is_some_and(Value::is_object) => {
            for (k, v) in m {
                at.push('/');
                at.push_str(&k.replace('~', "~0").replace('/', "~1"));
                fit(all, at, v, reads, left_out);
                at.truncate(len);
            }
        }
        Value::Array(list) if before.as_ref().is_some_and(Value::is_array) => {
            let mut good = vec![];
            for (i, v) in list.into_iter().enumerate() {
                good.push(v);
                put(all, at, Some(json!(good)));
                if !reads(all) {
                    good.pop();
                    left_out.push(format!("{at}/{i}"));
                }
            }
            put(all, at, Some(json!(good)));
        }
        _ => left_out.push(at.clone()),
    }
}

/// Sets (`None`: removes) what is at `at`.
fn put(all: &mut Value, at: &str, v: Option<Value>) -> bool {
    let Some((parent, key)) = at.rsplit_once('/') else {
        if let Some(v) = v {
            *all = v;
        }
        return true;
    };
    let Some(Value::Object(m)) = all.pointer_mut(parent) else { return false };
    let key = key.replace("~1", "/").replace("~0", "~");
    match v {
        Some(v) => m.insert(key, v),
        None => m.remove(&key),
    };
    true
}

/// A save that fails is tried again this often, and the person hears of it once it has failed this long.
const AGAIN: Duration = Duration::from_secs(5);
const PATIENCE: Duration = Duration::from_secs(10);

/// How saving goes, and what the person should know.
#[derive(Default)]
pub struct Saving {
    /// Since when it fails, and the last try.
    failing: Option<(Instant, Instant)>,
    /// What went wrong at the start.
    start: Option<String>,
    /// What cannot be saved right now.
    now: Option<String>,
}

impl Saving {
    pub fn new(start: Option<String>) -> Self {
        Saving { start, ..Default::default() }
    }

    /// What the person should know: the most pressing.
    pub fn trouble(&self) -> Option<String> {
        self.now.clone().or_else(|| self.start.clone())
    }
}

impl Core {
    /// Saves what changed; for the service's clock (about once a second).
    pub fn keep_saved(&self) {
        let now = Instant::now();
        if self.saving.lock().failing.is_some_and(|(_, last)| now.duration_since(last) < AGAIN) {
            return;
        }
        let r = self.save_if_dirty().and_then(|_| crate::remote::save_again(self));
        self.saved(now, r);
    }

    fn saved(&self, now: Instant, r: Result<()>) {
        let trouble = {
            let mut s = self.saving.lock();
            match r {
                Ok(()) => (s.failing, s.now) = (None, None),
                Err(e) => {
                    let since = s.failing.map_or(now, |(since, _)| since);
                    if s.failing.is_none() {
                        tracing::error!("saving: {e:#}; trying again");
                    }
                    s.failing = Some((since, now));
                    if now.duration_since(since) >= PATIENCE {
                        s.now = Some(format!("Changes are not being saved.{} NeuralAgent keeps trying.", why(&e)));
                    }
                }
            }
            s.trouble()
        };
        if self.read(|s| s.trouble != trouble) {
            self.emit(Event::HostNotice { topic: "trouble".into(), data: json!(trouble) });
        }
    }
}

fn why(e: &anyhow::Error) -> &'static str {
    match e.chain().find_map(|c| c.downcast_ref::<std::io::Error>()).map(|e| e.kind()) {
        Some(ErrorKind::StorageFull | ErrorKind::QuotaExceeded) => " The disk is full.",
        Some(ErrorKind::PermissionDenied | ErrorKind::ReadOnlyFilesystem) => " Its folder cannot be written to.",
        _ => "",
    }
}

/// Where the state is.
pub fn path(root: &Path) -> PathBuf {
    root.join("state.json")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::test_core;

    #[test]
    fn what_does_not_fit_is_left_out_and_nothing_else() {
        #[derive(Serialize, serde::Deserialize, Debug, PartialEq)]
        struct Part {
            a: u32,
            b: String,
        }
        #[derive(Serialize, serde::Deserialize, Debug, PartialEq)]
        struct All {
            list: Vec<Part>,
            by_name: std::collections::BTreeMap<String, Part>,
            one: Part,
            #[serde(default)]
            new: bool,
        }
        impl Default for All {
            fn default() -> Self {
                All { list: vec![], by_name: Default::default(), one: Part { a: 1, b: "default".into() }, new: false }
            }
        }
        let v = json!({
            "list": [{ "a": 1, "b": "x" }, { "a": -1, "b": "y" }, { "a": 3, "b": "z" }],
            "by_name": { "p/q": { "a": 1, "b": "x" }, "r": { "a": "?" } },
            "one": { "a": "?", "b": "mine" },
            "unknown": 5,
        });
        let (got, left_out) = what_fits::<All>(v);
        let part = |a, b: &str| Part { a, b: b.into() };
        assert_eq!(got.list, [part(1, "x"), part(3, "z")]);
        assert_eq!(got.by_name.into_iter().collect::<Vec<_>>(), [("p/q".to_string(), part(1, "x"))]);
        assert_eq!(got.one, part(1, "mine"));
        assert_eq!(left_out, ["/by_name/r", "/list/1", "/one/a"]);
    }

    #[test]
    fn a_file_that_cannot_be_read_is_not_replaced() {
        let root = std::env::temp_dir().join(format!("na-saved-{}-{}", std::process::id(), rand::random::<u32>()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("keys.json"), "{\"llm:openai\": \"k").unwrap();
        assert!(crate::secrets::set(&root, "llm:anthropic", Some("new")).is_err());
        assert_eq!(std::fs::read(root.join("keys.json")).unwrap(), b"{\"llm:openai\": \"k");
        // The next start puts it aside and says so; then there is a place for a new one.
        assert!(keys(&root).unwrap().contains("API keys"));
        crate::secrets::set(&root, "llm:anthropic", Some("new")).unwrap();
        assert_eq!(crate::secrets::get(&root, "llm:anthropic").as_deref(), Some("new"));
        assert_eq!(keys(&root), None);
        assert_eq!(
            std::fs::read_dir(&root).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().contains("unreadable")).count(),
            1
        );
        std::fs::remove_dir_all(&root).ok();
    }

    #[tokio::test]
    async fn the_person_hears_of_a_save_that_keeps_failing_and_that_it_works_again() {
        let core = test_core();
        let trouble = || core.read(|s| s.trouble.clone());
        let full = || Err(anyhow::Error::from(std::io::Error::from(ErrorKind::StorageFull)).context("open state.tmp"));
        let t = Instant::now();
        core.saved(t, full());
        assert_eq!(trouble(), None, "once is no news");
        core.saved(t + Duration::from_secs(12), full());
        assert_eq!(trouble().as_deref(), Some("Changes are not being saved. The disk is full. NeuralAgent keeps trying."));
        core.saved(t + Duration::from_secs(17), Ok(()));
        assert_eq!(trouble(), None);
        std::fs::remove_dir_all(&core.paths.root).ok();
    }
}
