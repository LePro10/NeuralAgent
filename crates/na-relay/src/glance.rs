//! Widget glances: a computer's tiny summary of its agents, forwarded to the account's Android
//! phones so their home-screen widgets stay current while the app is closed (the daemon's
//! `glance.rs` writes it). It carries session ids, status letters, times, engine letters and
//! plan-limit percentages only; names stay on the phone.
//!
//! Battery: a silent FCM data message at normal priority (it waits for the phone's next
//! maintenance window instead of waking it) with a collapse key (only the newest waits), never to
//! a phone that has the app on screen (it has the live state), never as Web Push (browsers must
//! show a notification for every push). The computer sends at most one a minute; the relay drops
//! anything faster per computer.
use crate::{Relay, push::Target, util::now};
use parking_lot::Mutex;
use serde::Deserialize;
use serde_json::{Value, json};
use std::collections::HashMap;
use std::sync::LazyLock;

/// Least seconds between two glances of one computer.
const GAP: i64 = 20;

#[derive(Debug, Clone, Deserialize)]
pub struct Glance {
    /// Agents: `sid|status|since|engine;…`.
    pub a: String,
    /// Plan limits: `engine|window|pct|resets;…`.
    #[serde(default)]
    pub l: String,
    /// When the computer composed it (ms).
    pub at: i64,
}

fn safe(s: &str, max: usize) -> bool {
    s.len() <= max && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '|' | ';'))
}

impl Glance {
    /// Only the frame's own alphabet, and small: it is forwarded as is.
    pub fn valid(&self) -> bool {
        safe(&self.a, 1200) && safe(&self.l, 300) && self.at > 0
    }

    fn fields(&self, host: &str) -> Value {
        json!({ "t": "glance", "host": host, "a": self.a, "l": self.l, "at": self.at.to_string() })
    }
}

static LAST: LazyLock<Mutex<HashMap<String, i64>>> = LazyLock::new(Default::default);

/// At most one glance per [`GAP`] per computer.
pub fn allow(host: &str) -> bool {
    let t = now();
    let mut last = LAST.lock();
    if last.len() > 10_000 {
        last.retain(|_, at| t - *at < 3600);
    }
    match last.get(host) {
        Some(at) if t - at < GAP => false,
        _ => {
            last.insert(host.to_string(), t);
            true
        }
    }
}

/// Sends the glance to every Android phone of `user` that registered for push and is not on screen.
pub async fn forward(r: &Relay, user: &str, host: &str, g: &Glance) {
    if !r.push.fcm_ready() {
        return;
    }
    let fields = g.fields(host);
    let android = json!({ "priority": "normal", "ttl": "3600s", "collapse_key": "glance" });
    let Ok(targets) = r.db.push_targets(user) else { return };
    for (device, target, _) in targets {
        let Target::Fcm(token) = target else { continue };
        if r.hub.on_screen(&device) {
            continue;
        }
        match r.push.send_fcm_as(r, &token, &fields, android.clone()).await {
            Ok(true) => {}
            Ok(false) => {
                tracing::info!(%device, "push registration gone, dropped");
                let _ = r.db.set_push(&device, None);
            }
            Err(e) => tracing::warn!(%device, "glance push failed: {e:#}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn glances_are_checked_and_throttled() {
        let ok = Glance { a: "s-1|n|1700000000|c;s_2|w|1700000001|o".into(), l: "c|5h|42|1700003600".into(), at: 1 };
        assert!(ok.valid());
        assert!(!Glance { a: "s-1|n|1|c<script>".into(), l: String::new(), at: 1 }.valid());
        assert!(!Glance { a: "x".repeat(1300), l: String::new(), at: 1 }.valid());
        assert!(!Glance { a: String::new(), l: "c 5h".into(), at: 1 }.valid());
        let f = ok.fields("h-1");
        assert_eq!(f["t"], "glance");
        assert_eq!(f["at"], "1", "FCM data values are strings");
        assert!(allow("glance-test-host"));
        assert!(!allow("glance-test-host"));
    }
}
