//! "Needs your input" for the phones, through the relay: every question gets there once.
//!
//! The relay answers nothing when it was told, and a line can be dead for a minute before anybody
//! notices (another Wi-Fi, a computer that slept). So a ping goes out behind every message: its
//! answer says that the relay has read what came before it. What was not confirmed when the line
//! ends is sent again on the next one, unless it was answered meanwhile.

use std::collections::HashMap;

use na_protocol::{AgentStatus, Id, Millis, State};
use serde_json::json;

/// A question: which session waits, and since when.
type Ask = (Id, Millis);

/// The questions the relay knows of, across connections.
#[derive(Default)]
pub struct Told(HashMap<Id, Millis>);

/// What went out on one connection and is not confirmed yet, by the number of the ping behind it.
#[derive(Default)]
pub struct OnTheWay {
    asks: Vec<(u64, Ask)>,
    pings: u64,
}

/// One question to send: the message, and what the ping behind it carries.
pub struct Send {
    pub frame: String,
    pub ping: Vec<u8>,
}

impl Told {
    /// What the relay has to hear now. `by`: who drove the agent (see `drivers`).
    pub fn due(&mut self, state: &State, way: &mut OnTheWay, by: impl Fn(&str) -> Option<String>) -> Vec<Send> {
        let waits =
            |id: &Id, since: Millis| state.sessions.get(id).is_some_and(|s| s.status == AgentStatus::Waiting && s.status_since == since);
        self.0.retain(|id, since| waits(id, *since));
        let mut out = vec![];
        let mut waiting: Vec<_> = state.sessions.values().filter(|s| s.status == AgentStatus::Waiting).collect();
        waiting.sort_by_key(|s| s.status_since);
        for s in waiting {
            let ask = (s.id.clone(), s.status_since);
            if self.0.contains_key(&s.id) || way.asks.iter().any(|(_, a)| *a == ask) {
                continue;
            }
            way.pings += 1;
            way.asks.push((way.pings, ask));
            out.push(Send { frame: notice(&s.id, "waiting", by(&s.id).as_deref()), ping: way.pings.to_be_bytes().into() });
        }
        out
    }

    /// The relay answered a ping: it has read everything before it.
    pub fn heard(&mut self, pong: &[u8], way: &mut OnTheWay) {
        let Ok(n) = pong.try_into().map(u64::from_be_bytes) else { return };
        for (_, (id, since)) in way.asks.extract_if(.., |(ping, _)| *ping <= n) {
            self.0.insert(id, since);
        }
    }
}

/// What the relay turns into a push for the phones that are not looking and want it: by default only
/// the one that drove this turn (`by`; "host": this computer, R24).
pub fn notice(sid: &str, kind: &str, by: Option<&str>) -> String {
    json!({ "t": "notify", "kind": kind, "sid": sid, "by": by.unwrap_or("host") }).to_string()
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;
    use std::time::Duration;

    use axum::Json;
    use axum::extract::ws::{Message, WebSocketUpgrade};
    use axum::http::StatusCode;
    use axum::response::IntoResponse;
    use axum::routing::{get, post};
    use na_protocol::*;
    use parking_lot::Mutex;
    use serde_json::{Value, json};
    use tokio::sync::watch;

    use crate::core::{Core, test_core};

    #[derive(Clone, Copy, Debug, PartialEq)]
    enum Line {
        Up,
        /// Connected, but nothing gets through any more (another Wi-Fi, a computer that slept).
        Dead,
        Down,
    }

    /// A stand-in relay that writes down which agent it was told about.
    struct Relay {
        line: watch::Sender<Line>,
        told: Arc<Mutex<Vec<String>>>,
        opened: Arc<Mutex<u32>>,
    }

    impl Relay {
        async fn start(core: &Arc<Core>) -> Relay {
            let user = json!({ "status": "approved", "remote": true, "email": "a@example.invalid", "name": "A" });
            let (line, state) = watch::channel(Line::Up);
            let (told, opened) = (Arc::new(Mutex::new(vec![])), Arc::new(Mutex::new(0)));
            let (u, t, o) = (user.clone(), told.clone(), opened.clone());
            let ws = move |ws: WebSocketUpgrade| async move {
                if *state.borrow() == Line::Down {
                    return StatusCode::SERVICE_UNAVAILABLE.into_response();
                }
                let mut state = state.clone();
                ws.on_upgrade(move |mut s| async move {
                    let _ = s.recv().await; // the sign-in
                    let _ = s.send(Message::Text(json!({ "t": "ready", "user": u }).to_string().into())).await;
                    *o.lock() += 1;
                    loop {
                        let now = *state.borrow_and_update();
                        tokio::select! {
                            r = state.changed() => if r.is_err() { return },
                            _ = std::future::ready(()), if now == Line::Down => return,
                            m = s.recv(), if now == Line::Up => {
                                let Some(Ok(m)) = m else { return };
                                let Message::Text(m) = m else { continue };
                                let v: Value = serde_json::from_str(&m).unwrap();
                                if v["t"] == "notify" {
                                    t.lock().push(format!("{} {}", v["sid"].as_str().unwrap(), v["kind"].as_str().unwrap()));
                                }
                            }
                        }
                    }
                })
            };
            let refresh = json!({ "access": "a", "refresh": "r", "expires_in": 900, "user": user });
            let app = axum::Router::new().route("/api/auth/refresh", post(move || async move { Json(refresh) })).route("/ws", get(ws));
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            let relay = format!("http://{}", listener.local_addr().unwrap());
            tokio::spawn(async move { axum::serve(listener, app).await });
            let creds = json!({ "relay": relay, "device_id": "d", "refresh": "r", "key": na_crypto::b64(&[7; 32]) });
            std::fs::write(core.paths.root.join("remote-credentials.json"), creds.to_string()).unwrap();
            crate::remote::start(core);
            let r = Relay { line, told, opened };
            r.connected(1).await;
            r
        }

        async fn connected(&self, times: u32) {
            // (Every new try waits twice as long as the one before: 1, 2, 4, 8, 16 seconds.)
            for _ in 0..2000 {
                if *self.opened.lock() >= times {
                    return;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
            panic!("the daemon did not connect");
        }

        async fn heard(&self, want: &[&str]) {
            for _ in 0..100 {
                if *self.told.lock() == want {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
            // And nothing after it.
            tokio::time::sleep(Duration::from_millis(300)).await;
            assert_eq!(*self.told.lock(), want);
        }
    }

    fn agent(core: &Core, id: &str) {
        let s = json!({ "id": id, "workspace_id": "w", "profile_id": "claude", "title": id, "cwd": "/", "status": "working",
            "status_since": 0, "started_at": 0, "busy_ms": 0, "cols": 80, "rows": 24, "alive": true, "status_source": "hooks" });
        core.emit(Event::SessionUpsert { session: serde_json::from_value(s).unwrap() });
    }

    fn asks(core: &Core, id: &str) {
        core.transition(&id.to_string(), AgentStatus::Waiting, Some("?".into()), |_| {});
    }

    fn works(core: &Core, id: &str) {
        core.transition(&id.to_string(), AgentStatus::Working, None, |_| {});
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_question_reaches_the_relay_once_whatever_the_line_does() {
        crate::tls_init();
        let core = test_core();
        for id in ["before", "during", "answered", "again", "void", "done"] {
            agent(&core, id);
        }
        let relay = Relay::start(&core).await;
        asks(&core, "before");
        tokio::time::sleep(Duration::from_millis(5)).await;
        asks(&core, "again");
        relay.heard(&["before waiting", "again waiting"]).await;

        // The line is cut: one question comes, one comes and is answered, one is answered and asks anew.
        relay.line.send(Line::Down).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        asks(&core, "answered");
        works(&core, "answered");
        works(&core, "again");
        tokio::time::sleep(Duration::from_millis(5)).await;
        asks(&core, "again");
        tokio::time::sleep(Duration::from_millis(5)).await;
        asks(&core, "during");
        core.transition(&"done".to_string(), AgentStatus::Done, None, |_| {});
        relay.line.send(Line::Up).unwrap();
        relay.connected(2).await;
        let mut want = vec!["before waiting", "again waiting", "again waiting", "during waiting"];
        relay.heard(&want).await;

        // Sent into a line that is dead without anybody knowing: it was not heard, so it is sent again.
        relay.line.send(Line::Dead).unwrap();
        tokio::time::sleep(Duration::from_millis(100)).await;
        asks(&core, "void");
        tokio::time::sleep(Duration::from_millis(300)).await;
        relay.line.send(Line::Down).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        relay.line.send(Line::Up).unwrap();
        relay.connected(3).await;
        want.push("void waiting");
        relay.heard(&want).await;

        // Another cut, and nothing new: nobody is told twice.
        relay.line.send(Line::Down).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        relay.line.send(Line::Up).unwrap();
        relay.connected(4).await;
        relay.heard(&want).await;

        // The line dies and nobody ever cuts it: the silence alone brings a new one.
        relay.line.send(Line::Dead).unwrap();
        tokio::time::sleep(Duration::from_millis(100)).await;
        asks(&core, "done");
        tokio::time::sleep(Duration::from_millis(300)).await;
        relay.connected(5).await;
        // (What lies in that line is lost, as it would be; here it would be read after all.)
        relay.line.send(Line::Down).unwrap();
        tokio::time::sleep(Duration::from_millis(300)).await;
        let so_far = *relay.opened.lock();
        relay.line.send(Line::Up).unwrap();
        relay.connected(so_far + 1).await;
        want.push("done waiting");
        relay.heard(&want).await;
        std::fs::remove_dir_all(&core.paths.root).ok();
    }
}
