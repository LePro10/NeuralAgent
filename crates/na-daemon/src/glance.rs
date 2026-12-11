//! Widget glance: a tiny summary of the agents for the phone's home-screen widgets while the app
//! is closed. The relay forwards it as a silent, collapsible FCM data message (na-relay
//! `glance.rs`). It holds only session ids, a status letter, when that status began, the engine
//! and the plan-limit percentages: no titles, prompts, folders or output. The phone fills the
//! names in from what it saw itself.
//!
//! Frame: `{"t":"glance","a":"<sid>|<s>|<since s>|<engine>;…","l":"<engine>|<window>|<pct>|<resets s>;…","at":<ms>}`.
//! Status letters: `n` needs you, `e` failed, `w` working, `d` done, `i` ready. Engine letters:
//! `c` Claude, `o` Codex/OpenAI, `g` Gemini, `p` OpenCode, `x` other.
//!
//! Sent when it changed, at most once per [`MIN_GAP`]; the "needs you" push itself stays instant.

use std::time::{Duration, Instant};

use na_protocol::{AgentStatus, Event, State};
use parking_lot::Mutex;
use serde_json::json;

/// The least time between two glances from this computer.
pub const MIN_GAP: Duration = Duration::from_secs(60);
/// How often a pending change is looked at again while it waits for the gap.
pub const TICK: Duration = Duration::from_secs(10);
const MAX_AGENTS: usize = 12;

/// Whether an event can change the glance.
pub fn touches(ev: &Event) -> bool {
    matches!(ev, Event::SessionUpsert { .. } | Event::SessionRemoved { .. } | Event::LimitsSet { .. } | Event::ProfilesSet { .. })
}

fn status_letter(s: AgentStatus) -> Option<char> {
    Some(match s {
        AgentStatus::Waiting => 'n',
        AgentStatus::Error => 'e',
        AgentStatus::Working | AgentStatus::Starting => 'w',
        AgentStatus::Done => 'd',
        AgentStatus::Idle => 'i',
        AgentStatus::Exited => return None,
    })
}

fn rank(c: char) -> u8 {
    match c {
        'n' => 0,
        'e' => 1,
        'w' => 2,
        'd' => 3,
        _ => 4,
    }
}

fn engine_letter(engine: &str) -> char {
    match engine {
        "claude" => 'c',
        "codex" | "openai" => 'o',
        "gemini" => 'g',
        "opencode" => 'p',
        _ => 'x',
    }
}

/// Ids and window names are safe in the frame (no separators); anything else is left out.
fn plain(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// The agents part and the limits part. The same agents the phone lists: alive, not a shell,
/// not an installer.
pub fn compose(st: &State) -> (String, String) {
    let engine = |pid: &str| st.profiles.iter().find(|p| p.id == pid).map(|p| p.engine.as_str()).unwrap_or("shell");
    let mut agents: Vec<(char, i64, &str, char)> = st
        .sessions
        .values()
        .filter(|s| s.alive && !s.profile_id.starts_with("install:") && plain(&s.id))
        .filter_map(|s| {
            let e = engine(&s.profile_id);
            if e == "shell" {
                return None;
            }
            Some((status_letter(s.status)?, s.status_since, s.id.as_str(), engine_letter(e)))
        })
        .collect();
    agents.sort_by(|a, b| rank(a.0).cmp(&rank(b.0)).then(b.1.cmp(&a.1)).then(a.2.cmp(b.2)));
    agents.truncate(MAX_AGENTS);
    let a = agents.iter().map(|(s, since, id, e)| format!("{id}|{s}|{}|{e}", since / 1000)).collect::<Vec<_>>().join(";");
    let l = st
        .limits
        .iter()
        .filter(|l| plain(&l.window))
        .take(6)
        .map(|l| {
            let pct = l.used_percent.clamp(0.0, 100.0).round() as i64;
            format!("{}|{}|{pct}|{}", engine_letter(&l.engine), l.window, l.resets_at.unwrap_or(0) / 1000)
        })
        .collect::<Vec<_>>()
        .join(";");
    (a, l)
}

/// What [`Throttle::poll`] decided.
#[derive(Debug, PartialEq)]
pub enum Poll {
    /// Send this frame now.
    Send(String),
    /// Changed, but the last one went out less than [`MIN_GAP`] ago: look again later.
    Wait,
    /// Nothing new.
    Same,
}

/// The last glance sent, kept across relay reconnects so an unchanged state is not sent again.
#[derive(Default)]
pub struct Throttle {
    last: Option<(String, Instant)>,
}

impl Throttle {
    pub fn poll(&mut self, parts: (String, String), now: Instant, at_ms: i64) -> Poll {
        let key = format!("{}\n{}", parts.0, parts.1);
        if let Some((k, when)) = &self.last {
            if *k == key {
                return Poll::Same;
            }
            if now.duration_since(*when) < MIN_GAP {
                return Poll::Wait;
            }
        }
        self.last = Some((key, now));
        Poll::Send(json!({ "t": "glance", "a": parts.0, "l": parts.1, "at": at_ms }).to_string())
    }
}

static THROTTLE: Mutex<Throttle> = Mutex::new(Throttle { last: None });

/// The frame to send now, if any (`Wait`: keep the change pending).
pub fn poll(core: &crate::core::Core) -> Poll {
    let parts = core.read(compose);
    THROTTLE.lock().poll(parts, Instant::now(), crate::core::now_ms())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn throttle_sends_changes_at_most_once_a_minute() {
        let mut t = Throttle::default();
        let t0 = Instant::now();
        let p = |a: &str| (a.to_string(), String::new());
        assert!(matches!(t.poll(p("x|w|1|c"), t0, 1), Poll::Send(_)));
        assert_eq!(t.poll(p("x|w|1|c"), t0 + Duration::from_secs(5), 2), Poll::Same);
        assert_eq!(t.poll(p("x|n|2|c"), t0 + Duration::from_secs(30), 3), Poll::Wait);
        let Poll::Send(f) = t.poll(p("x|n|2|c"), t0 + Duration::from_secs(61), 4) else { panic!("not sent") };
        let v: serde_json::Value = serde_json::from_str(&f).unwrap();
        assert_eq!(v["t"], "glance");
        assert_eq!(v["a"], "x|n|2|c");
        assert_eq!(v["at"], 4);
    }

    #[test]
    fn compose_keeps_only_ids_status_and_engine() {
        let profile = |id: &str, engine: &str| {
            serde_json::from_value::<na_protocol::Profile>(json!({
                "id": id, "name": id, "engine": engine, "command": engine, "args": [], "env": {}, "icon": "", "builtin": true
            }))
            .unwrap()
        };
        let session = |id: &str, profile: &str, status: &str, since: i64| {
            serde_json::from_value::<na_protocol::Session>(json!({
                "id": id, "workspace_id": "w", "profile_id": profile, "title": "Secret title", "cwd": "/secret",
                "status": status, "status_since": since, "started_at": 0, "busy_ms": 0, "cols": 80, "rows": 24,
                "alive": true, "last_message": "secret", "status_source": "hooks"
            }))
            .unwrap()
        };
        let mut st = State::default();
        st.profiles = vec![profile("p-claude", "claude"), profile("p-sh", "shell")];
        st.sessions.insert("a".into(), session("a", "p-claude", "working", 5_000));
        st.sessions.insert("b".into(), session("b", "p-claude", "waiting", 2_000));
        st.sessions.insert("c".into(), session("c", "p-sh", "working", 1_000));
        st.sessions.insert("d".into(), session("d", "install:x", "working", 1_000));
        st.limits = vec![
            serde_json::from_value(
                json!({ "engine": "claude", "window": "5h", "used_percent": 41.6, "resets_at": 9_000, "updated_at": 0 }),
            )
            .unwrap(),
        ];
        let (a, l) = compose(&st);
        assert_eq!(a, "b|n|2|c;a|w|5|c");
        assert_eq!(l, "c|5h|42|9");
        assert!(!a.contains("ecret") && !l.contains("ecret"));
    }
}
