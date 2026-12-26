//! Local WebSocket server (127.0.0.1 only, token + Origin check).

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use axum::Router;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State as AxState};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use na_protocol::*;
use parking_lot::Mutex;
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{broadcast, mpsc};
use tokio::task::JoinHandle;

use crate::core::Core;

/// Origins of our own webviews. Requests without an Origin come from native code.
const ALLOWED_ORIGINS: &[&str] =
    &["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost", "http://localhost:1420", "http://127.0.0.1:1420"];

pub fn random_token() -> String {
    let bytes: [u8; 32] = rand::random();
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[derive(Clone)]
pub struct App {
    pub core: Arc<Core>,
    pub token: Arc<String>,
}

pub fn router(app: App) -> Router {
    Router::new()
        .route(
            "/health",
            get(|| async { axum::Json(json!({"ok": true, "version": env!("CARGO_PKG_VERSION"), "protocol": PROTOCOL_VERSION})) }),
        )
        .route("/ws", get(ws_upgrade))
        .route("/hook", post(crate::hooks::receive))
        .route("/auth/callback", get(crate::remote::callback))
        .with_state(app)
}

#[derive(Deserialize)]
struct WsQuery {
    token: String,
}

async fn ws_upgrade(AxState(app): AxState<App>, Query(q): Query<WsQuery>, headers: HeaderMap, ws: WebSocketUpgrade) -> Response {
    if let Some(origin) = headers.get("origin").and_then(|o| o.to_str().ok())
        && !ALLOWED_ORIGINS.contains(&origin)
        && !(cfg!(debug_assertions) && std::env::var("NEURALAGENT_DEV_ORIGIN").is_ok_and(|o| o == origin))
    {
        return (StatusCode::FORBIDDEN, "origin not allowed").into_response();
    }
    if !ct_eq(q.token.as_bytes(), app.token.as_bytes()) {
        return (StatusCode::UNAUTHORIZED, "bad token").into_response();
    }
    ws.max_message_size(16 << 20).on_upgrade(move |socket| serve_socket(app.core, socket))
}

async fn serve_socket(core: Arc<Core>, socket: WebSocket) {
    let (mut sink, mut stream) = socket.split();
    let (out, mut out_rx) = mpsc::channel::<ServerMsg>(512);
    let writer = tokio::spawn(async move {
        while let Some(m) = out_rx.recv().await {
            let Ok(text) = serde_json::to_string(&m) else { continue };
            if sink.send(Message::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    // Hello first.
    let client = match tokio::time::timeout(Duration::from_secs(10), next_msg(&mut stream, &out)).await {
        Ok(Some(ClientMsg::Hello { v, client })) if v == PROTOCOL_VERSION => client,
        _ => {
            writer.abort();
            return;
        }
    };
    tracing::info!(kind = ?client.kind, name = %client.name, "client connected");
    let _ = out
        .send(ServerMsg::HelloOk {
            v: PROTOCOL_VERSION,
            daemon_version: env!("CARGO_PKG_VERSION").into(),
            host: core.host.clone(),
            features: crate::neuralcore::features(&core.paths.root),
            run: Some(core.run.clone()),
        })
        .await;
    run_client(core, client, out, &mut stream).await;
    writer.abort();
}

async fn next_msg(
    stream: &mut (impl StreamExt<Item = Result<Message, axum::Error>> + Unpin),
    out: &mpsc::Sender<ServerMsg>,
) -> Option<ClientMsg> {
    while let Some(Ok(m)) = stream.next().await {
        match m {
            Message::Text(t) => match serde_json::from_str(&t) {
                Ok(m) => return Some(m),
                Err(e) => {
                    // Log only what kind of message it was: serde's text can quote field values.
                    let (kind, id) = not_understood(&t);
                    tracing::warn!(kind = %kind, line = e.line(), col = e.column(), "client message not understood: skipped");
                    // A request still gets its answer, so the client does not wait forever.
                    if let Some(id) = id {
                        let _ = out.send(not_understood_res(&kind, id)).await;
                    }
                }
            },
            Message::Close(_) => return None,
            _ => {}
        }
    }
    None
}

/// Transport-independent client loop; the relay client reuses it for remote devices.
pub async fn run_client(
    core: Arc<Core>,
    client: ClientInfo,
    out: mpsc::Sender<ServerMsg>,
    stream: &mut (impl StreamExt<Item = Result<Message, axum::Error>> + Unpin),
) {
    let mut conn = Conn {
        core,
        client,
        out,
        state_task: None,
        attached: Arc::new(Mutex::new(HashMap::new())),
        cv: Arc::new(Mutex::new(HashMap::new())),
        call: None,
        lanes: HashMap::new(),
        prompting: HashSet::new(),
        id: next_conn_id(),
    };
    while let Some(msg) = next_msg(stream, &conn.out).await {
        conn.on_msg(msg).await;
    }
    conn.close();
}

/// The same loop for clients that arrive over another channel (remote devices via the relay).
pub async fn run_channel(core: Arc<Core>, client: ClientInfo, out: mpsc::Sender<ServerMsg>, rx: &mut mpsc::Receiver<ClientMsg>) {
    match client.kind {
        ClientKind::Android => core.telemetry.count("remote_sessions.android", 1),
        ClientKind::Web => core.telemetry.count("remote_sessions.web", 1),
        _ => {}
    }
    let mut conn = Conn {
        core,
        client,
        out,
        state_task: None,
        attached: Arc::new(Mutex::new(HashMap::new())),
        cv: Arc::new(Mutex::new(HashMap::new())),
        call: None,
        lanes: HashMap::new(),
        prompting: HashSet::new(),
        id: next_conn_id(),
    };
    while let Some(msg) = rx.recv().await {
        conn.on_msg(msg).await;
    }
    conn.close();
}

/// Claude view streams by (session, subagent).
type CvStreams = HashMap<(Id, Option<String>), JoinHandle<()>>;

pub struct Conn {
    pub core: Arc<Core>,
    pub client: ClientInfo,
    pub out: mpsc::Sender<ServerMsg>,
    state_task: Option<JoinHandle<()>>,
    attached: Arc<Mutex<HashMap<Id, JoinHandle<()>>>>,
    /// Claude view streams by (session, subagent).
    cv: Arc<Mutex<CvStreams>>,
    call: Option<crate::call::CallHandle>,
    /// The last request of each lane still running (see `lane`).
    lanes: HashMap<String, JoinHandle<()>>,
    /// Claude agents with a message on its way in: keys that come after it wait behind it.
    prompting: HashSet<Id>,
    id: u64,
}

/// Requests that must not overtake each other share a lane: each waits for the one before it.
/// Everything else runs side by side. Terminal input is hardly ever here: it does not wait, so the
/// client loop does it itself (`at_once`).
fn lane(req: &Request) -> Option<String> {
    use Request::*;
    Some(match req {
        // A prompt sent right after a switch of mode or model belongs after it.
        SessionPrompt { id, .. } | CvAction { sid: id, .. } | TermWrite { sid: id, .. } => format!("agent {id}"),
        TermResize { sid, .. } => format!("size {sid}"),
        SessionStop { id } | SessionRestart { id } | SessionClose { id } => format!("life {id}"),
        CvAttach { sid, agent, .. } | CvDetach { sid, agent } => format!("chat {sid} {}", agent.as_deref().unwrap_or_default()),
        Upload { id: Some(id), .. } | UploadCancel { id, .. } | FileUpload { id, .. } | FileUploadCancel { id, .. } => {
            format!("upload {id}")
        }
        FileSave { path, .. } => format!("file {path}"),
        WorkspaceUpdate { id, .. } | WorkspaceRemove { id } => format!("workspace {id}"),
        LayoutSet { workspace_id, .. } => format!("layout {workspace_id}"),
        SettingsSet { .. } | ProfileSave { .. } | ProfileDelete { .. } | McpSave { .. } | McpDelete { .. } => "settings".into(),
        RemoteEnable { .. } => "remote".into(),
        OrchSend { .. } | OrchStop | OrchClear => "neural".into(),
        _ => return None,
    })
}

fn answer(id: u64, r: Result<serde_json::Value, ApiError>) -> ServerMsg {
    match r {
        Ok(r) => ServerMsg::Res { id, ok: true, r: Some(r), err: None },
        Err(e) => ServerMsg::Res { id, ok: false, r: None, err: Some(e) },
    }
}

fn next_conn_id() -> u64 {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
}

impl Conn {
    pub async fn on_msg(&mut self, msg: ClientMsg) {
        match msg {
            ClientMsg::Hello { .. } => {}
            ClientMsg::CallStart => {
                if self.client.kind == ClientKind::Orchestrator {
                    return;
                }
                self.call = None;
                self.call = Some(self.core.call_start(self.out.clone()));
            }
            ClientMsg::CallAudio { d } => {
                if let Some(c) = &self.call {
                    c.audio(&d);
                }
            }
            ClientMsg::CallWarm => {
                if self.client.kind != ClientKind::Orchestrator {
                    self.core.call_warm();
                }
            }
            ClientMsg::CallEnd => self.call = None,
            ClientMsg::HostUiRegister { on } => {
                if self.client.kind == ClientKind::Desktop {
                    self.core.host_ctl.register(self.id, self.out.clone(), on);
                }
            }
            ClientMsg::HostUiReply { call, ok, r, error } => {
                if self.client.kind == ClientKind::Desktop {
                    let reply = if ok { Ok(r.unwrap_or(serde_json::Value::Null)) } else { Err(error.unwrap_or_else(|| "failed".into())) };
                    self.core.host_ctl.reply(call, reply);
                }
            }
            ClientMsg::Ping { at } => {
                let _ = self.out.send(ServerMsg::Pong { at }).await;
            }
            ClientMsg::Sub { since } => {
                if let Some(t) = self.state_task.take() {
                    t.abort();
                }
                let sub = self.core.subscribe(since);
                // A snapshot, or (resuming with nothing to replay) a pong after the replay: either
                // tells the client it is live again. Without it a quiet daemon left the client
                // "reconnecting" until the next event.
                let pong = match sub.first {
                    snap @ ServerMsg::Snapshot { .. } => {
                        let _ = self.out.send(snap).await;
                        None
                    }
                    other => Some(other),
                };
                for m in sub.replay {
                    let _ = self.out.send(m).await;
                }
                if let Some(p) = pong {
                    let _ = self.out.send(p).await;
                }
                self.state_task = Some(tokio::spawn(forward_state(self.core.clone(), sub.rx, self.out.clone())));
            }
            ClientMsg::Req { id, req } => match req {
                Request::TermAttach { sid } => {
                    let res = match self.core.pty(&sid) {
                        Ok(pty) => {
                            let (snapshot, seq, (cols, rows), rx) = pty.attach();
                            let _ = self
                                .out
                                .send(ServerMsg::Res {
                                    id,
                                    ok: true,
                                    r: Some(json!(AttachResult { snapshot, seq, cols, rows })),
                                    err: None,
                                })
                                .await;
                            let task = tokio::spawn(forward_term(sid.clone(), pty, rx, self.out.clone()));
                            if let Some(old) = self.attached.lock().insert(sid, task) {
                                old.abort();
                            }
                            return;
                        }
                        Err(e) => e,
                    };
                    let _ = self.out.send(ServerMsg::Res { id, ok: false, r: None, err: Some(res) }).await;
                }
                Request::TermDetach { sid } => {
                    if let Some(t) = self.attached.lock().remove(&sid) {
                        t.abort();
                    }
                    let _ = self.out.send(ServerMsg::Res { id, ok: true, r: None, err: None }).await;
                }
                req if self.at_once(&req) => {
                    let msg = answer(id, self.core.handle(&self.client, req).await);
                    // A slow reader of the output must not hold up the next key.
                    if let Err(mpsc::error::TrySendError::Full(msg)) = self.out.try_send(msg) {
                        let out = self.out.clone();
                        tokio::spawn(async move { out.send(msg).await });
                    }
                }
                req => {
                    if let Request::TermResize { sid, cols, rows } = &req
                        && let Ok(pty) = self.core.pty(sid)
                    {
                        pty.want_size(*cols, *rows);
                    }
                    match &req {
                        Request::SessionPrompt { id, .. } => _ = self.prompting.insert(id.clone()),
                        Request::CvAction { sid, .. } if self.lane_free(&req) => _ = self.prompting.remove(sid),
                        _ => {}
                    }
                    let lane = lane(&req);
                    let before = lane.as_ref().and_then(|l| self.lanes.remove(l));
                    let run = self.run(id, req);
                    let task = tokio::spawn(async move {
                        if let Some(b) = before {
                            let _ = b.await;
                        }
                        run.await;
                    });
                    if let Some(l) = lane {
                        self.lanes.retain(|_, t| !t.is_finished());
                        self.lanes.insert(l, task);
                    }
                }
            },
        }
    }

    /// Done in the client loop, one after the other: quick, never waiting, and in order.
    fn at_once(&self, req: &Request) -> bool {
        match req {
            Request::SessionRename { .. } | Request::SessionSeen { .. } => true,
            // Keys sent after a prompt (Esc to stop it) stay after it.
            Request::TermWrite { sid, .. } => !self.prompting.contains(sid) || self.lane_free(req),
            // While the agent's keys are being pressed for something else, the prompt waits in its
            // lane; so does one for Claude, whose text field is looked at before Enter (`cv_send`).
            Request::SessionPrompt { id, .. } => {
                !self.core.cv.has_tail(id) && self.lane_free(req) && self.core.acting(id).try_lock().is_ok()
            }
            _ => false,
        }
    }

    fn lane_free(&self, req: &Request) -> bool {
        lane(req).and_then(|l| self.lanes.get(&l)).is_none_or(|t| t.is_finished())
    }

    /// Does one request and answers it.
    fn run(&self, id: u64, req: Request) -> impl Future<Output = ()> + Send + 'static {
        let (core, client, out, cv) = (self.core.clone(), self.client.clone(), self.out.clone(), self.cv.clone());
        async move {
            let msg = match req {
                Request::CvAttach { sid, agent, features } => {
                    // Reading the transcript is file IO: off the async workers.
                    let attached = {
                        let (core, sid, agent) = (core.clone(), sid.clone(), agent.clone());
                        tokio::task::spawn_blocking(move || core.cv_attach(&sid, agent.as_deref())).await
                    };
                    match attached.unwrap_or_else(|e| Err(crate::core::err(ErrorCode::Internal, e.to_string()))) {
                        Ok((res, rx)) => {
                            let key = (sid.clone(), agent.clone());
                            if let Some(old) = cv.lock().remove(&key) {
                                old.abort();
                            }
                            // The answer goes first: the events that follow build on it.
                            let _ = out.send(answer(id, Ok(json!(res)))).await;
                            let tasks = features.iter().any(|f| f == "tasks");
                            cv.lock().insert(key, tokio::spawn(forward_cv(core, sid, agent, rx, out, tasks)));
                            return;
                        }
                        Err(e) => answer(id, Err(e)),
                    }
                }
                Request::CvDetach { sid, agent } => {
                    if let Some(t) = cv.lock().remove(&(sid, agent)) {
                        t.abort();
                    }
                    ServerMsg::Res { id, ok: true, r: None, err: None }
                }
                req => answer(id, core.handle(&client, req).await),
            };
            let _ = out.send(msg).await;
        }
    }

    pub fn close(&mut self) {
        self.call = None;
        self.core.host_ctl.register(self.id, self.out.clone(), false);
        if let Some(t) = self.state_task.take() {
            t.abort();
        }
        for (_, t) in self.attached.lock().drain() {
            t.abort();
        }
        for (_, t) in self.cv.lock().drain() {
            t.abort();
        }
    }
}

async fn forward_state(core: Arc<Core>, mut rx: broadcast::Receiver<(u64, Event)>, out: mpsc::Sender<ServerMsg>) {
    loop {
        match rx.recv().await {
            Ok((seq, ev)) => {
                if out.send(ServerMsg::Ev { seq, ev }).await.is_err() {
                    return;
                }
            }
            Err(broadcast::error::RecvError::Lagged(_)) => {
                let sub = core.subscribe(None);
                rx = sub.rx;
                if out.send(sub.first).await.is_err() {
                    return;
                }
            }
            Err(broadcast::error::RecvError::Closed) => return,
        }
    }
}

async fn forward_term(sid: Id, pty: Arc<crate::pty::Pty>, mut rx: broadcast::Receiver<crate::pty::Chunk>, out: mpsc::Sender<ServerMsg>) {
    let b64 = base64::engine::general_purpose::STANDARD;
    loop {
        let first = match rx.recv().await {
            Ok(c) => c,
            Err(broadcast::error::RecvError::Lagged(_)) => {
                // Too slow to keep up: start over from a fresh snapshot.
                let (snapshot, seq, (cols, rows), new_rx) = pty.attach();
                rx = new_rx;
                if out.send(ServerMsg::TermReset { sid: sid.clone(), snapshot, seq, cols, rows }).await.is_err() {
                    return;
                }
                continue;
            }
            Err(broadcast::error::RecvError::Closed) => return,
        };
        // Coalesce whatever else is already queued into one frame.
        let mut buf = first.data.to_vec();
        let mut seq = first.seq;
        let mut lagged = false;
        while buf.len() < 256 * 1024 {
            match rx.try_recv() {
                Ok(c) => {
                    buf.extend_from_slice(&c.data);
                    seq = c.seq;
                }
                Err(broadcast::error::TryRecvError::Lagged(_)) => {
                    lagged = true;
                    break;
                }
                Err(_) => break,
            }
        }
        if out.send(ServerMsg::Term { sid: sid.clone(), seq, d: b64.encode(&buf) }).await.is_err() {
            return;
        }
        if lagged {
            let (snapshot, seq, (cols, rows), new_rx) = pty.attach();
            rx = new_rx;
            if out.send(ServerMsg::TermReset { sid: sid.clone(), snapshot, seq, cols, rows }).await.is_err() {
                return;
            }
        }
    }
}

/// Claude view events of one session. A client that falls behind gets a fresh attach result as a
/// reset (plus the prompt and the task list). `tasks`: the client announced the `tasks` event (an
/// older web remote would break on an event kind it does not know).
async fn forward_cv(
    core: Arc<Core>,
    sid: Id,
    agent: Option<String>,
    mut rx: broadcast::Receiver<CvEvent>,
    out: mpsc::Sender<ServerMsg>,
    tasks: bool,
) {
    loop {
        let evs = match rx.recv().await {
            Ok(ev) => vec![ev],
            Err(broadcast::error::RecvError::Lagged(_)) => {
                let (c, s, a) = (core.clone(), sid.clone(), agent.clone());
                match tokio::task::spawn_blocking(move || c.cv_attach(&s, a.as_deref())).await {
                    Ok(Ok((res, new_rx))) => {
                        rx = new_rx;
                        let mut evs = vec![CvEvent::Reset { messages: res.messages, more: res.more, meta: res.meta }];
                        if agent.is_none() {
                            evs.push(CvEvent::Prompt { prompt: res.prompt });
                            evs.push(CvEvent::Tasks { tasks: res.tasks });
                        }
                        evs
                    }
                    _ => return,
                }
            }
            Err(broadcast::error::RecvError::Closed) => return,
        };
        for ev in evs {
            if matches!(ev, CvEvent::Tasks { .. }) && !tasks {
                continue;
            }
            if out.send(ServerMsg::Cv { sid: sid.clone(), ev, agent: agent.clone() }).await.is_err() {
                return;
            }
        }
    }
}

/// The kind of a message that did not parse (`t`, plus the request method for `req`) and, for a
/// request, its id. Only these names are taken (short, plain characters), never field values.
/// The error answer for a request this daemon cannot parse (a newer client), so it never waits.
pub(crate) fn not_understood_res(kind: &str, id: u64) -> ServerMsg {
    let message = format!("This NeuralAgent does not understand the request \"{kind}\" (update NeuralAgent).");
    ServerMsg::Res { id, ok: false, r: None, err: Some(ApiError { code: ErrorCode::BadRequest, message }) }
}

pub(crate) fn not_understood(text: &str) -> (String, Option<u64>) {
    let v: serde_json::Value = serde_json::from_str(text).unwrap_or_default();
    let name = |x: &serde_json::Value| {
        x.as_str().map(|s| s.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_').take(40).collect::<String>())
    };
    let t = name(&v["t"]).unwrap_or_else(|| "?".into());
    match name(&v["req"]["m"]) {
        Some(m) if t == "req" => (m, v["id"].as_u64()),
        _ => (t, None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bad_messages_are_named_by_kind_only() {
        let (kind, id) = not_understood(r#"{"t":"req","id":7,"req":{"m":"session_start","p":{"cwd":"/secret/path"}}}"#);
        assert_eq!((kind.as_str(), id), ("session_start", Some(7)));
        assert_eq!(not_understood(r#"{"t":"term_in","sid":"x","data":"hunter2"}"#), ("term_in".into(), None));
        assert_eq!(not_understood("not json at all"), ("?".into(), None));
        assert_eq!(not_understood(r#"{"t":"a\"b c<d>"}"#).0, "abcd", "only plain characters");
    }

    /// A connected client with a workspace; what it receives is collected in the background.
    #[cfg(unix)]
    struct Client {
        conn: Conn,
        got: Arc<Mutex<Vec<ServerMsg>>>,
        ws: String,
        id: u64,
    }

    #[cfg(unix)]
    impl Client {
        async fn new(core: &Arc<Core>) -> Self {
            let (out, mut rx) = mpsc::channel(512);
            let got = Arc::new(Mutex::new(vec![]));
            let sink = got.clone();
            tokio::spawn(async move {
                while let Some(m) = rx.recv().await {
                    sink.lock().push(m);
                }
            });
            let conn = Conn {
                core: core.clone(),
                client: ClientInfo { kind: ClientKind::Desktop, name: "t".into(), device_id: None },
                out,
                state_task: None,
                attached: Default::default(),
                cv: Default::default(),
                call: None,
                lanes: HashMap::new(),
                prompting: HashSet::new(),
                id: next_conn_id(),
            };
            let mut c = Client { conn, got, ws: String::new(), id: 0 };
            let path = core.paths.root.to_string_lossy().into_owned();
            c.ws = c.ask(Request::WorkspaceAdd { path, name: None, ssh: None, unchecked: None }).await["id"].as_str().unwrap().into();
            c
        }

        async fn send(&mut self, req: Request) -> u64 {
            self.id += 1;
            self.conn.on_msg(ClientMsg::Req { id: self.id, req }).await;
            self.id
        }

        async fn answer(&self, want: u64) -> serde_json::Value {
            for _ in 0..500 {
                for m in self.got.lock().iter() {
                    if let ServerMsg::Res { id, ok, r, err } = m
                        && *id == want
                    {
                        assert!(ok, "{err:?}");
                        return r.clone().unwrap_or_default();
                    }
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
            panic!("no answer to request {want}");
        }

        async fn ask(&mut self, req: Request) -> serde_json::Value {
            let id = self.send(req).await;
            self.answer(id).await
        }

        async fn terminal(&mut self) -> String {
            let start = serde_json::from_value(json!({ "workspace_id": self.ws, "profile_id": "shell", "cols": 100, "rows": 30 })).unwrap();
            let s = self.ask(Request::SessionStart(start)).await;
            s["id"].as_str().unwrap().into()
        }

        fn write(sid: &str, data: &str) -> Request {
            Request::TermWrite { sid: sid.into(), data: data.into(), typist: None, n: None }
        }
    }

    #[cfg(unix)]
    async fn until(what: &str, mut f: impl FnMut() -> bool) {
        for _ in 0..500 {
            if f() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        panic!("timeout: {what}");
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn keys_arrive_in_order_and_resent_ones_once() {
        let core = crate::core::test_core();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        let file = core.paths.root.join("typed.txt");
        c.ask(Client::write(&sid, &format!("stty -echo; cat > '{}'; echo over\r", file.display()))).await;
        until("cat runs", || file.exists()).await;
        let keys: String = (0..200u8).map(|i| char::from(b'a' + i % 26)).collect();
        for (i, k) in keys.chars().enumerate() {
            let typed =
                |n: usize| Request::TermWrite { sid: sid.clone(), data: k.into(), typist: Some("one".into()), n: Some(n as u64 + 1) };
            c.send(typed(i)).await;
            // As after a lost connection, on another one: some of it again.
            if i % 7 == 0 {
                Client::new(&core).await.send(typed(i)).await;
            }
        }
        c.send(Client::write(&sid, "\r")).await;
        c.send(Client::write(&sid, "\x04")).await;
        until("the typed text", || std::fs::read_to_string(&file).is_ok_and(|t| t.trim_end() == keys)).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    /// A message to an agent takes a moment to be typed in: what is typed after it (Esc to stop it) comes after it.
    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn keys_after_a_message_wait_until_it_is_in() {
        let core = crate::core::test_core();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        let file = core.paths.root.join("typed.txt");
        c.ask(Client::write(&sid, &format!("stty -echo; cat > '{}'\r", file.display()))).await;
        until("cat runs", || file.exists()).await;
        let acting = core.acting(&sid);
        let busy = acting.lock().await;
        c.send(Request::SessionPrompt { id: sid.clone(), text: "message".into() }).await;
        for k in ["a", "b", "c", "\r"] {
            c.send(Client::write(&sid, k)).await;
        }
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "", "keys came before the message");
        drop(busy);
        until("both in their order", || std::fs::read_to_string(&file).is_ok_and(|t| t == "\x1b[200~message\x1b[201~\nabc\n")).await;
        // Then keys are at once again.
        c.ask(Client::write(&sid, "x\r")).await;
        until("the next line", || std::fs::read_to_string(&file).is_ok_and(|t| t.ends_with("abc\nx\n"))).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn a_program_that_reads_nothing_holds_up_nobody() {
        let core = crate::core::test_core();
        let mut c = Client::new(&core).await;
        let stuck: Vec<String> = [c.terminal().await, c.terminal().await, c.terminal().await].into();
        let sid = c.terminal().await;
        for s in &stuck {
            c.ask(Client::write(s, "stty raw -echo; sleep 60\r")).await;
        }
        tokio::time::sleep(Duration::from_millis(800)).await;
        let file = core.paths.root.join("typed.txt");
        let work = async {
            for s in &stuck {
                c.send(Client::write(s, &"x".repeat(300_000))).await;
            }
            c.ask(Client::write(&sid, &format!("echo hi > '{}'\r", file.display()))).await;
            until("the other terminal works", || file.exists()).await;
        };
        tokio::time::timeout(Duration::from_secs(8), work).await.expect("keys wait for a program that does not read");
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn the_last_size_layout_and_setting_win() {
        let core = crate::core::test_core();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        for round in 0..20u16 {
            for cols in 40..60 {
                c.send(Request::TermResize { sid: sid.clone(), cols: cols + round, rows: 30 }).await;
            }
            let mut settings = core.read(|s| s.settings.clone());
            let sized = c.id;
            let mut last = 0;
            for i in 0..20 {
                settings.resume_on_start = i % 2 == 0;
                c.send(Request::SettingsSet { settings: settings.clone() }).await;
                last = c
                    .send(Request::WorkspaceUpdate {
                        id: c.ws.clone(),
                        name: Some(format!("w{i}")),
                        approved: None,
                        pinned: None,
                        order: None,
                        path: None,
                    })
                    .await;
            }
            c.answer(last).await;
            c.answer(last - 1).await;
            c.answer(sized).await;
            assert_eq!(core.pty(&sid).unwrap().size().0, 59 + round);
            assert_eq!(core.read(|s| s.workspaces[0].name.clone()), "w19");
            assert!(!core.read(|s| s.settings.resume_on_start));
        }
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_terminal_says_what_it_does() {
        let core = crate::core::test_core();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        let status = || core.read(|s| s.sessions[&sid].status);
        let watch = |ms: u64| {
            let core = core.clone();
            let sid = sid.clone();
            async move {
                let mut seen = vec![];
                for _ in 0..ms / 100 {
                    core.tick();
                    seen.push(core.read(|s| s.sessions[&sid].status));
                    tokio::time::sleep(Duration::from_millis(100)).await;
                }
                seen
            }
        };
        watch(2500).await;
        assert_eq!(status(), AgentStatus::Idle, "a fresh terminal");
        // Opening it on another screen makes the shell draw its prompt again.
        c.ask(Request::TermResize { sid: sid.clone(), cols: 60, rows: 20 }).await;
        assert!(!watch(2000).await.contains(&AgentStatus::Working), "a new size is not work");
        // Something that runs without printing is.
        c.ask(Client::write(&sid, "sleep 4\r")).await;
        watch(1000).await;
        assert!(watch(2000).await.iter().all(|s| *s == AgentStatus::Working), "a silent command works");
        watch(2500).await;
        assert_eq!(status(), AgentStatus::Idle, "and then it is over");
        c.ask(Request::SessionClose { id: sid.clone() }).await;
    }

    /// A core whose terminals run `shell`.
    #[cfg(unix)]
    fn core_with(shell: &str) -> Arc<Core> {
        crate::core::test_core_with(std::env::temp_dir().join(format!("na-core-test-{}-{}", std::process::id(), next_conn_id())), shell)
    }

    #[cfg(unix)]
    async fn runs(core: &Arc<Core>, sid: &str, want: &[&str]) {
        let want: Vec<String> = want.iter().map(|s| s.to_string()).collect();
        for _ in 0..80 {
            core.tick();
            if core.read(|s| s.sessions[sid].running.clone()) == Some(want.clone()) {
                return;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        panic!("{want:?} should run, but {:?} does", core.read(|s| s.sessions[sid].running.clone()));
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_terminal_names_what_runs_in_it() {
        for shell in ["/bin/bash", "/bin/zsh", "/usr/bin/zsh", "/usr/bin/fish"].into_iter().filter(|s| std::path::Path::new(s).exists()) {
            let name = shell.rsplit('/').next().unwrap();
            let core = core_with(shell);
            let mut c = Client::new(&core).await;
            let sid = c.terminal().await;
            // Empty at its prompt, and it stays so.
            runs(&core, &sid, &[]).await;
            tokio::time::sleep(Duration::from_millis(500)).await;
            runs(&core, &sid, &[]).await;
            c.ask(Client::write(&sid, "sleep 60 &\r")).await;
            runs(&core, &sid, &["sleep"]).await;
            c.ask(Client::write(&sid, "cat\r")).await;
            runs(&core, &sid, &["sleep", "cat"]).await;
            // Stopped (Ctrl-Z) is not over.
            c.ask(Client::write(&sid, "\x1a")).await;
            tokio::time::sleep(Duration::from_millis(500)).await;
            runs(&core, &sid, &["sleep", "cat"]).await;
            c.ask(Client::write(&sid, "kill -9 %1 %2\r")).await;
            runs(&core, &sid, &[]).await;
            // A loop of short commands: at every look something runs.
            let looped = if name == "fish" { "while true; sleep 0.1; date > d; end\r" } else { "while :; do sleep 0.1; date > d; done\r" };
            c.ask(Client::write(&sid, looped)).await;
            tokio::time::sleep(Duration::from_millis(1500)).await;
            for i in 0..30 {
                core.tick();
                let now = core.read(|s| s.sessions[&sid].running.clone()).unwrap();
                assert!(i < 6 || now.len() == 1, "{name}, look {i}: {now:?}");
                tokio::time::sleep(Duration::from_millis(77)).await;
            }
            // bash itself loses a Ctrl-C now and then, between two commands: press it until the loop ends.
            for _ in 0..8 {
                c.ask(Client::write(&sid, "\x03")).await;
                tokio::time::sleep(Duration::from_millis(700)).await;
                core.tick();
                if core.read(|s| s.sessions[&sid].running.clone()) == Some(vec![]) {
                    break;
                }
            }
            runs(&core, &sid, &[]).await;
            if name != "fish" {
                // The shell itself waits, computes …
                c.ask(Client::write(&sid, "read x\r")).await;
                runs(&core, &sid, &[name]).await;
                c.ask(Client::write(&sid, "y\r")).await;
                runs(&core, &sid, &[]).await;
                // … and starts something without job control.
                c.ask(Client::write(&sid, "set +m; sleep 61 &\r")).await;
                runs(&core, &sid, &["sleep"]).await;
                c.ask(Client::write(&sid, "kill $!\r")).await;
                runs(&core, &sid, &[]).await;
            }
            // Another program in the shell's place.
            c.ask(Client::write(&sid, "exec cat\r")).await;
            runs(&core, &sid, &["cat"]).await;
            c.ask(Request::SessionClose { id: sid }).await;
        }
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_shell_that_asks_something_at_its_start_is_not_at_its_prompt() {
        let core = core_with("/bin/bash");
        // As zsh does for a new user.
        std::fs::write(core.paths.root.join("shell-home/.bash_profile"), "read -n1 -p 'Set up now? ' answer\n").unwrap();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        runs(&core, &sid, &["bash"]).await;
        c.ask(Client::write(&sid, "n")).await;
        runs(&core, &sid, &[]).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_program_in_the_shells_place_is_named_however_fast_it_came() {
        let core = core_with("/bin/bash");
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        // It takes keys like a prompt (as vim does), and it is there before anyone looks.
        c.ask(Client::write(&sid, "stty raw -echo; exec cat\r")).await;
        tokio::time::sleep(Duration::from_millis(1500)).await;
        runs(&core, &sid, &["cat"]).await;
        tokio::time::sleep(Duration::from_millis(2500)).await;
        runs(&core, &sid, &["cat"]).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn what_an_agent_left_running_is_named() {
        use std::os::unix::fs::PermissionsExt;
        let core = core_with("/bin/bash");
        let mut c = Client::new(&core).await;
        // A stand-in agent: starts a server of its own (as for MCP), then takes commands.
        let cli = core.paths.root.join("agent.sh");
        std::fs::write(&cli, "#!/bin/sh\nsleep 600 &\nexec /bin/bash --norc --noprofile -i\n").unwrap();
        std::fs::set_permissions(&cli, std::fs::Permissions::from_mode(0o755)).unwrap();
        let profile = json!({ "id": "stand-in", "name": "Agent", "engine": "claude", "command": cli, "args": [], "env": {}, "icon": "claude", "builtin": false });
        c.ask(Request::ProfileSave { profile: serde_json::from_value(profile).unwrap() }).await;
        let start = json!({ "workspace_id": c.ws, "profile_id": "stand-in", "cols": 100, "rows": 30 });
        let sid: String = c.ask(Request::SessionStart(serde_json::from_value(start).unwrap())).await["id"].as_str().unwrap().into();
        tokio::time::sleep(Duration::from_millis(1500)).await;
        runs(&core, &sid, &[]).await;
        core.on_hook(&sid, "UserPromptSubmit", &json!({ "session_id": "s", "prompt": "Start the dev server" }));
        tokio::time::sleep(Duration::from_millis(500)).await;
        c.ask(Client::write(&sid, "tail -f /dev/null &\r")).await;
        runs(&core, &sid, &["tail"]).await;
        core.on_hook(&sid, "Stop", &json!({ "session_id": "s" }));
        tokio::time::sleep(Duration::from_millis(500)).await;
        runs(&core, &sid, &["tail"]).await;
        c.ask(Client::write(&sid, "kill %1\r")).await;
        runs(&core, &sid, &[]).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    /// An agent with a server of its own (as for MCP) that then does `script`.
    #[cfg(unix)]
    async fn stand_in(core: &Arc<Core>, c: &mut Client, script: &str, prompt: Option<&str>) -> String {
        use std::os::unix::fs::PermissionsExt;
        let cli = core.paths.root.join("agent.sh");
        std::fs::write(&cli, format!("#!/bin/bash\nsleep 600 &\n{script}\nexec tail -f /dev/null\n")).unwrap();
        std::fs::set_permissions(&cli, std::fs::Permissions::from_mode(0o755)).unwrap();
        let profile = json!({ "id": "stand-in", "name": "Agent", "engine": "claude", "command": cli, "args": [], "env": {}, "icon": "claude", "builtin": false });
        c.ask(Request::ProfileSave { profile: serde_json::from_value(profile).unwrap() }).await;
        let start = json!({ "workspace_id": c.ws, "profile_id": "stand-in", "cols": 100, "rows": 30, "prompt": prompt });
        c.ask(Request::SessionStart(serde_json::from_value(start).unwrap())).await["id"].as_str().unwrap().into()
    }

    // `setsid` is a Linux command; `running::tests` has the same for every system.
    #[cfg(target_os = "linux")]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn a_server_from_the_first_seconds_of_a_task_is_named() {
        let core = core_with("/bin/bash");
        let mut c = Client::new(&core).await;
        // As Claude Code runs a command: in a session of its own, where bash makes way for it.
        let sid = stand_in(&core, &mut c, "setsid bash -c 'sleep 700' &", Some("Start the dev server")).await;
        core.on_hook(&sid, "UserPromptSubmit", &json!({ "session_id": "s", "prompt": "Start the dev server" }));
        core.on_hook(&sid, "Stop", &json!({ "session_id": "s" }));
        runs(&core, &sid, &["sleep"]).await;
        c.ask(Request::SessionClose { id: sid }).await;
        // The same before the first message.
        let sid = stand_in(&core, &mut c, "setsid bash -c 'sleep 700' &", None).await;
        core.on_hook(&sid, "SessionStart", &json!({ "session_id": "s" }));
        runs(&core, &sid, &["sleep"]).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn an_agent_with_a_task_is_busy_until_its_turn_says_more() {
        let core = core_with("/bin/bash");
        let mut c = Client::new(&core).await;
        let sid = stand_in(&core, &mut c, "", Some("Fix the cart")).await;
        // Ready, and the task not taken up yet: a switch would lose it.
        core.on_hook(&sid, "SessionStart", &json!({ "session_id": "s" }));
        tokio::time::sleep(Duration::from_millis(1500)).await;
        runs(&core, &sid, &["tail"]).await;
        core.on_hook(&sid, "UserPromptSubmit", &json!({ "session_id": "s", "prompt": "Fix the cart" }));
        runs(&core, &sid, &[]).await;
        core.on_hook(&sid, "Stop", &json!({ "session_id": "s" }));
        runs(&core, &sid, &[]).await;
        c.ask(Request::SessionClose { id: sid }).await;
        // Without one it rests at its prompt.
        let sid = stand_in(&core, &mut c, "", None).await;
        core.on_hook(&sid, "SessionStart", &json!({ "session_id": "s" }));
        tokio::time::sleep(Duration::from_millis(1500)).await;
        runs(&core, &sid, &[]).await;
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn an_agent_whose_start_ends_with_the_user_is_at_rest() {
        let core = core_with("/bin/bash");
        let mut c = Client::new(&core).await;
        // `/cost`: no turn ever begins. And a sign-in screen, which sends no hook at all.
        let cost = stand_in(&core, &mut c, "echo 'Total cost: $0'", Some("/cost")).await;
        core.on_hook(&cost, "SessionStart", &json!({ "session_id": "s" }));
        let sign_in = stand_in(&core, &mut c, "echo 'Sign in to go on'", Some("Fix the cart")).await;
        for _ in 0..4 {
            tokio::time::sleep(Duration::from_secs(3)).await;
            runs(&core, &cost, &["tail"]).await;
            runs(&core, &sign_in, &["tail"]).await;
        }
        tokio::time::sleep(Duration::from_secs(8)).await;
        runs(&core, &cost, &[]).await;
        runs(&core, &sign_in, &[]).await;
        c.ask(Request::SessionClose { id: cost }).await;
        c.ask(Request::SessionClose { id: sign_in }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 4)]
    async fn long_lines_of_a_terminal_survive_a_narrow_screen() {
        let core = crate::core::test_core();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        let lines: Vec<String> = (0..60).map(|i| format!("{i:02}{}END", "abcdefghij".repeat(8))).collect();
        let file = core.paths.root.join("long.txt");
        std::fs::write(&file, lines.join("\n") + "\n").unwrap();
        c.ask(Client::write(&sid, &format!("cat '{}'\r", file.display()))).await;
        // What a client that opens the terminal now sees, scrolled all the way.
        let missing = |core: &Arc<Core>| {
            let (snap, _, (cols, rows), _) = core.pty(&sid).unwrap().attach();
            let mut p = vt100::Parser::new(rows.try_into().unwrap(), cols.try_into().unwrap(), 5000);
            p.process(snap.as_bytes());
            let mut text = String::new();
            for back in (0..=p.screen().scrollback_len()).rev() {
                p.screen_mut().set_scrollback(back);
                text += &p.screen().contents();
                text += "\n";
            }
            lines.iter().filter(|l| !text.contains(l.as_str())).count()
        };
        until("the text is there", || missing(&core) == 0).await;
        for (cols, rows) in [(40, 30), (100, 30), (33, 12), (100, 30)] {
            c.ask(Request::TermResize { sid: sid.clone(), cols, rows }).await;
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
        assert_eq!(missing(&core), 0, "lines were cut off");
        c.ask(Request::SessionClose { id: sid }).await;
    }

    #[cfg(unix)]
    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    async fn after_a_restart_that_was_asked_for_sessions_go_on() {
        let core = crate::core::test_core();
        let root = core.paths.root.clone();
        let mut c = Client::new(&core).await;
        let sid = c.terminal().await;
        let settings = na_protocol::Settings { resume_on_start: false, ..core.read(|s| s.settings.clone()) };
        c.ask(Request::SettingsSet { settings }).await;
        core.save_if_dirty().unwrap();
        // The setting is off: a crash or a reboot does not start it again …
        let again = crate::core::test_core_in(root.clone());
        again.resume_after_restart();
        assert!(!again.read(|s| s.sessions[&sid].alive));
        // … a restart for an update, which says "your agents carry on", does. Once.
        core.save_if_dirty().unwrap();
        std::fs::write(root.join(crate::service::RESUME), b"").unwrap();
        let again = crate::core::test_core_in(root.clone());
        again.resume_after_restart();
        assert!(again.read(|s| s.sessions[&sid].alive));
        assert!(!root.join(crate::service::RESUME).exists());
        let _ = again.pty(&sid).map(|p| p.kill());
        c.ask(Request::SessionClose { id: sid }).await;
    }
}
