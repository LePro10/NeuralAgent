//! The daemon's state and everything that changes it.
//!
//! All mutations go through [`Core::emit`]: the event is applied to the state, numbered, kept in
//! a ring buffer for reconnecting clients and broadcast. Clients apply the same events to their
//! copy (see `packages/protocol/src/apply.ts`), so every window, phone and the orchestrator see
//! the same thing.

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::path::Path;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::Result;
use na_protocol::*;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::broadcast;

use crate::env::{LoginEnv, STRIP};
use crate::layout;
use crate::paths::{Paths, write_private};
use crate::pty::{Pty, PtyNote, Spawn};

const RING: usize = 2048;

/// What a person reads when something was closed or removed while they still looked at it.
pub const NO_SESSION: &str = "This agent was closed.";
pub const NO_WORKSPACE: &str = "This workspace was removed.";

pub fn now_ms() -> Millis {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

pub fn err(code: ErrorCode, message: impl Into<String>) -> ApiError {
    ApiError { code, message: message.into() }
}

type ApiResult = std::result::Result<Value, ApiError>;

#[derive(Default, Serialize, Deserialize)]
struct Persisted {
    workspaces: Vec<Workspace>,
    layouts: BTreeMap<Id, WorkspaceLayout>,
    sessions: BTreeMap<Id, Session>,
    /// User-defined profiles only; built-ins are added at startup.
    profiles: Vec<Profile>,
    settings: Settings,
    #[serde(default)]
    mcp: Vec<McpServer>,
    #[serde(default)]
    limits: Vec<UsageLimit>,
    /// Agent working time per local day (`YYYY-MM-DD` → ms), for the usage page.
    #[serde(default)]
    busy_days: BTreeMap<String, i64>,
    /// The conversation with Neural.
    #[serde(default)]
    orchestrator: Vec<OrchMessage>,
}

/// Runtime data of a live session that is not part of the shared state.
struct Live {
    pty: Arc<Pty>,
    hook_token: String,
    last_output: Option<Instant>,
    /// Until then output is the answer to a new size, not work (`redraw_until`).
    redraw_until: Option<Instant>,
    working_since: Option<Instant>,
    prompted: bool,
    /// Enter was typed in the terminal (an agent without hooks: a prompt, probably).
    entered: Option<Instant>,
    /// Stopped on request: its exit code is not an error.
    stopped: bool,
    /// What the CLI's screen says about a Claude session's status (`status_watch`).
    watch: crate::status_watch::Watch,
    /// Subagents started and not yet stopped, and when the last hook came.
    subagents: u32,
    last_hook: Option<Instant>,
    /// When the last update that only carried a new `last_line` went out (`line_due`).
    line_sent: Option<Instant>,
    /// The ask that makes a Claude session "needs you", from its hooks (`status_watch::ask_step`).
    ask: Option<crate::status_watch::Ask>,
    /// What runs in a terminal (`status_watch::ShellWork`).
    shell: crate::status_watch::ShellWork,
    running: crate::running::Running,
    /// When its work began: the first line entered in a terminal, an agent's first turn. What was
    /// there before belongs to the shell or the agent itself (`running`).
    began: Option<Instant>,
    /// It was started with a prompt, then.
    asked: Option<Instant>,
    /// When it was started with a prompt that it has not taken up yet: it is not at rest.
    pending: Option<Instant>,
}

struct Inner {
    state: State,
    seq: u64,
    ring: VecDeque<(u64, Event)>,
    dirty: bool,
    busy_days: BTreeMap<String, i64>,
}

pub struct Core {
    inner: Mutex<Inner>,
    pub(crate) saving: Mutex<crate::saved::Saving>,
    /// One save at a time.
    writing: Mutex<()>,
    events: broadcast::Sender<(u64, Event)>,
    live: Mutex<HashMap<Id, Live>>,
    pub env: LoginEnv,
    pub paths: Paths,
    pub host: HostInfo,
    /// This start of the daemon (`HelloOk.run`).
    pub run: String,
    pub port: Mutex<u16>,
    /// Sessions that were running when the previous daemon stopped (for `resume_on_start`).
    was_running: Mutex<Vec<Id>>,
    /// Set while shutting down: exits caused by the shutdown are not saved, so the next start
    /// still knows what was running.
    closing: std::sync::atomic::AtomicBool,
    history: crate::history::History,
    /// Serialises changes to the MCP list and its secrets file.
    mcp_lock: Mutex<()>,
    usage: crate::usage::Usage,
    pub remote: crate::remote::Remote,
    pub audit: crate::audit::Audit,
    pub orch: crate::orch::Orch,
    pub calls: crate::call::Calls,
    pub cv: crate::claude_view::ClaudeView,
    pub host_ctl: crate::host::Host,
    pub telemetry: crate::telemetry::Telemetry,
    /// Who drove each agent's current turn (attention `by`, R24).
    pub drivers: crate::drivers::Drivers,
}

pub struct Subscription {
    pub first: ServerMsg,
    pub replay: Vec<ServerMsg>,
    pub rx: broadcast::Receiver<(u64, Event)>,
}

impl Core {
    pub fn load(paths: Paths, env: LoginEnv) -> Arc<Core> {
        let (mut persisted, trouble): (Persisted, _) = crate::saved::state(&paths.root);
        let trouble = trouble.or(crate::saved::keys(&paths.root));
        if trouble.is_some() {
            // A pane whose session was left out.
            for l in persisted.layouts.values_mut() {
                for id in layout::sessions_in(l).into_iter().filter(|id| !persisted.sessions.contains_key(id)) {
                    layout::clear_session(l, &id);
                }
            }
        }
        let mut state = State {
            workspaces: persisted.workspaces,
            layouts: persisted.layouts,
            sessions: persisted.sessions,
            profiles: crate::profiles::builtin(),
            catalog: vec![],
            settings: persisted.settings,
            mcp: persisted.mcp,
            limits: persisted.limits,
            remote: Default::default(),
            orchestrator: OrchState { messages: persisted.orchestrator, ..Default::default() },
            // Their agents stopped with the previous daemon.
            neural: crate::neural::load(&paths.root),
            trouble: trouble.clone(),
        };
        state.profiles.extend(persisted.profiles.into_iter().filter(|p| !p.builtin));
        // Processes from a previous daemon run are gone (reboot / crash).
        let mut was_running = vec![];
        for s in state.sessions.values_mut() {
            if s.alive {
                was_running.push(s.id.clone());
                s.alive = false;
                s.asks = None;
                s.status = AgentStatus::Exited;
                s.status_since = now_ms();
            }
        }
        let host = HostInfo {
            host_id: host_id(&paths),
            name: host_name(&hostname::get().map(|h| h.to_string_lossy().into_owned()).unwrap_or_default()),
            os: std::env::consts::OS.into(),
            home: env.home.to_string_lossy().into_owned(),
        };
        let (events, _) = broadcast::channel(4096);
        let audit = crate::audit::Audit::new(paths.root.join("audit.jsonl"));
        Arc::new(Core {
            inner: Mutex::new(Inner {
                state,
                // Not from 0: a client that comes back with the number of an earlier start must not find
                // it here and put this start's events on top of that one's state. (Clients see that from
                // `HelloOk.run` too; older ones do not.) No start makes an event per microsecond.
                seq: now_ms().max(0) as u64 * 1000,
                ring: VecDeque::new(),
                // What was recovered is not on the disk yet.
                dirty: trouble.is_some(),
                busy_days: persisted.busy_days,
            }),
            saving: Mutex::new(crate::saved::Saving::new(trouble)),
            writing: Mutex::new(()),
            events,
            live: Mutex::new(HashMap::new()),
            env,
            paths,
            host,
            run: layout::new_id(),
            port: Mutex::new(0),
            was_running: Mutex::new(was_running),
            closing: std::sync::atomic::AtomicBool::new(false),
            history: Default::default(),
            mcp_lock: Mutex::new(()),
            usage: Default::default(),
            remote: Default::default(),
            audit,
            orch: Default::default(),
            calls: Default::default(),
            cv: Default::default(),
            host_ctl: Default::default(),
            telemetry: Default::default(),
            drivers: Default::default(),
        })
    }

    /// Restarts what ran before the daemon stopped (setting `resume_on_start`; always after a
    /// restart the user asked for, which promises it). Agents with a known conversation id
    /// continue that conversation; others start fresh in the same pane.
    pub fn resume_after_restart(self: &Arc<Self>) {
        let ids = std::mem::take(&mut *self.was_running.lock());
        let promised = std::fs::remove_file(self.paths.root.join(crate::service::RESUME)).is_ok();
        if ids.is_empty() || !(promised || self.read(|s| s.settings.resume_on_start)) {
            return;
        }
        for id in ids {
            let Some(s) = self.read(|st| st.sessions.get(&id).cloned()) else { continue };
            if s.profile_id.starts_with(crate::profiles::INSTALL_PREFIX) {
                continue; // an install finished or failed; running it again is not wanted
            }
            match self.spawn_into(s, None) {
                Ok(s) => tracing::info!(session = %s.id, resumed = s.engine_session.is_some(), "restarted after daemon restart"),
                Err(e) => tracing::warn!(session = %id, "could not restart: {}", e.message),
            }
        }
    }

    // ───────────── state plumbing ─────────────

    pub fn emit(&self, ev: Event) {
        self.emit_locked(&mut self.inner.lock(), ev);
    }

    /// `emit` for whoever read what the event is made of under the same lock: nobody's change gets lost between.
    fn emit_locked(&self, g: &mut Inner, ev: Event) {
        apply(&mut g.state, &ev);
        g.seq += 1;
        let seq = g.seq;
        g.ring.push_back((seq, ev.clone()));
        if g.ring.len() > RING {
            g.ring.pop_front();
        }
        if !matches!(ev, Event::Attention { .. } | Event::HostNotice { .. }) {
            g.dirty = true;
        }
        let _ = self.events.send((seq, ev));
    }

    pub fn subscribe(&self, since: Option<u64>) -> Subscription {
        let g = self.inner.lock();
        let rx = self.events.subscribe();
        if let Some(since) = since {
            let oldest = g.ring.front().map(|(s, _)| *s).unwrap_or(g.seq + 1);
            if since <= g.seq && since + 1 >= oldest {
                let replay =
                    g.ring.iter().filter(|(s, _)| *s > since).map(|(seq, ev)| ServerMsg::Ev { seq: *seq, ev: ev.clone() }).collect();
                return Subscription { first: ServerMsg::Pong { at: now_ms() }, replay, rx };
            }
        }
        Subscription { first: ServerMsg::Snapshot { seq: g.seq, state: g.state.clone() }, replay: vec![], rx }
    }

    pub fn read<R>(&self, f: impl FnOnce(&State) -> R) -> R {
        f(&self.inner.lock().state)
    }

    pub fn save_if_dirty(&self) -> Result<()> {
        let _one_at_a_time = self.writing.lock();
        let data = {
            let mut g = self.inner.lock();
            if !g.dirty || self.closing.load(std::sync::atomic::Ordering::SeqCst) {
                return Ok(());
            }
            g.dirty = false;
            let s = &g.state;
            serde_json::to_vec_pretty(&Persisted {
                workspaces: s.workspaces.clone(),
                layouts: s.layouts.clone(),
                sessions: s.sessions.clone(),
                profiles: s.profiles.iter().filter(|p| !p.builtin).cloned().collect(),
                settings: s.settings.clone(),
                mcp: s.mcp.clone(),
                limits: s.limits.clone(),
                busy_days: g.busy_days.clone(),
                orchestrator: s.orchestrator.messages.iter().filter(|m| !m.text.is_empty()).cloned().collect(),
            })?
        };
        let saved = write_private(&crate::saved::path(&self.paths.root), &data);
        match &saved {
            Ok(()) => crate::saved::copy(&self.paths.root, &data),
            Err(_) => self.inner.lock().dirty = true,
        }
        saved
    }

    /// A profile by id, including the `install:<agent>` pseudo profiles.
    fn profile(&self, id: &str) -> Option<Profile> {
        match id.strip_prefix(crate::profiles::INSTALL_PREFIX) {
            Some(agent) => crate::profiles::install_profile(agent),
            None => self.read(|s| s.profiles.iter().find(|p| p.id == id).cloned()),
        }
    }

    fn session(&self, id: &Id) -> std::result::Result<Session, ApiError> {
        self.read(|s| s.sessions.get(id).cloned()).ok_or_else(|| err(ErrorCode::NotFound, NO_SESSION))
    }

    /// `f` runs under the state's lock: it must not ask the core for anything.
    pub(crate) fn update_session(&self, id: &Id, f: impl FnOnce(&mut Session)) {
        let mut g = self.inner.lock();
        if let Some(mut s) = g.state.sessions.get(id).cloned() {
            f(&mut s);
            self.emit_locked(&mut g, Event::SessionUpsert { session: s });
        }
    }

    /// Changes a workspace as it is now, not as somebody read it a while ago. `None`: it was removed.
    fn update_workspace(&self, id: &Id, f: impl FnOnce(&mut Workspace)) -> Option<Workspace> {
        let mut g = self.inner.lock();
        let mut w = g.state.workspaces.iter().find(|w| &w.id == id).cloned()?;
        f(&mut w);
        self.emit_locked(&mut g, Event::WorkspaceUpsert { workspace: w.clone() });
        Some(w)
    }

    /// The git summary of a folder: only if the workspace is still there, and still that folder.
    fn set_git(&self, read: &Workspace, git: Option<GitSummary>) {
        let mut g = self.inner.lock();
        let Some(w) = g.state.workspaces.iter().find(|w| w.id == read.id && w.path == read.path && w.ssh == read.ssh) else { return };
        let what = |g: &Option<GitSummary>| g.as_ref().map(|g| (g.branch.clone(), g.changed, g.ahead, g.behind));
        if what(&git) != what(&w.git) {
            let workspace = Workspace { git, ..w.clone() };
            self.emit_locked(&mut g, Event::WorkspaceUpsert { workspace });
        }
    }

    pub fn pty(&self, id: &Id) -> std::result::Result<Arc<Pty>, ApiError> {
        self.live.lock().get(id).map(|l| l.pty.clone()).ok_or_else(|| err(ErrorCode::NotFound, "This agent has stopped. Restart it first."))
    }

    pub fn hook_token_ok(&self, sid: &Id, token: &str) -> bool {
        self.live.lock().get(sid).is_some_and(|l| crate::server::ct_eq(l.hook_token.as_bytes(), token.as_bytes()))
    }

    // ───────────── requests ─────────────

    pub async fn handle(self: &Arc<Self>, client: &ClientInfo, req: Request) -> ApiResult {
        let drive = crate::drivers::drive_of(&req);
        let r = if client.kind == ClientKind::Desktop {
            self.handle_checked(client, req).await
        } else {
            let logged = req.clone();
            let r = self.handle_checked(client, req).await;
            self.audit.record(self, client, &logged, r.as_ref().map(|_| ()));
            r
        };
        if let Ok(answer) = &r {
            self.drivers.note(client, drive, answer);
        }
        r
    }

    async fn handle_checked(self: &Arc<Self>, client: &ClientInfo, req: Request) -> ApiResult {
        crate::policy::check(self, client, &req)?;
        crate::permissions::check(self, client, &req)?;
        match req {
            Request::OrchSend { text } => self.orch_send(text, None, false).map(|_| json!(null)),
            Request::OrchStop => {
                self.orch_stop();
                Ok(json!(null))
            }
            r @ (Request::NeuralMode { .. }
            | Request::NeuralTaskEdit { .. }
            | Request::NeuralNoteAdd { .. }
            | Request::NeuralNoteRemove { .. }
            | Request::NeuralConfirm { .. }) => Box::pin(self.neural_handle(r)).await,
            Request::ReportsMine => crate::telemetry::reports_mine(self).await,
            Request::CoreQuery { op } => match crate::neuralcore::Config::load(&self.paths.root) {
                Some(cfg) => cfg.query(op).await,
                None => Err(err(ErrorCode::Unavailable, "no NeuralCore is set up")),
            },
            Request::OrchClear => {
                self.orch_clear();
                Ok(json!(null))
            }
            Request::LlmKeySet { provider, key } => self.llm_key_set(provider, key).map(|_| json!(null)),
            Request::LlmTest => Ok(json!(self.llm_test().await)),
            Request::CallPreview { voice, speed, lang } => {
                let core = self.clone();
                let d = blocking(move || core.call_preview(voice, speed, &lang).map_err(|e| err(ErrorCode::Unavailable, format!("{e:#}"))))
                    .await?;
                Ok(json!(CallPreviewAudio { d, rate: crate::call::OUT_RATE }))
            }
            Request::HostModels => Ok(json!(self.models_list())),
            Request::HostModelDownload { id } => self.model_download(&id).map(|_| Value::Null),
            Request::HostModelDelete { id } => self.model_delete(&id).map(|_| Value::Null),
            Request::HostUpdateCheck => Ok(json!(self.update_check().await?)),
            Request::HostSystem => Ok(json!(crate::service::system(self))),
            Request::HostRestart => {
                crate::service::restart(&self.paths.root).map_err(|e| err(ErrorCode::Unavailable, format!("{e:#}")))?;
                Ok(Value::Null)
            }
            Request::HostUi { op, args } => {
                // Installing waits for the download; the reply comes when the app is about to restart.
                let wait = std::time::Duration::from_secs(if op == "update.install" { 1800 } else { 130 });
                self.host_ctl.call(&op, args, wait).await
            }
            Request::HostNotice { topic, .. } if topic == "neural" || topic == "trouble" => {
                Err(err(ErrorCode::BadRequest, "reserved topic"))
            }
            Request::HostNotice { topic, data } => {
                self.emit(Event::HostNotice { topic, data });
                Ok(Value::Null)
            }
            Request::AuditList { limit } => Ok(json!(self.audit.list(limit.unwrap_or(200).min(2000) as usize))),
            r @ (Request::RemoteSignIn { .. }
            | Request::RemoteSignOut
            | Request::RemoteSignOutEverywhere
            | Request::RemoteEnable { .. }
            | Request::RemotePair
            | Request::RemoteRevoke { .. }) => crate::remote::handle(self, r).await,
            Request::WorkspaceAdd { path, name, ssh, unchecked } => self.workspace_add(path, name, ssh, unchecked.unwrap_or(false)).await,
            Request::WorkspaceUpdate { id, name, approved, pinned, order, path } => {
                let mut ws = self
                    .read(|s| s.workspaces.iter().find(|w| w.id == id).cloned())
                    .ok_or_else(|| err(ErrorCode::NotFound, NO_WORKSPACE))?;
                let moved = path.is_some();
                if let Some(v) = path {
                    self.workspace_move(&mut ws, &v).await?;
                }
                self.update_workspace(&id, |w| {
                    if let Some(v) = name {
                        w.name = v;
                    }
                    if let Some(v) = approved {
                        w.approved = v;
                    }
                    if let Some(v) = pinned {
                        w.pinned = v;
                    }
                    if let Some(v) = order {
                        w.order = v;
                    }
                    if moved {
                        (w.path, w.git) = (ws.path, ws.git);
                    }
                })
                .map(|w| json!(w))
                .ok_or_else(|| err(ErrorCode::NotFound, NO_WORKSPACE))
            }
            Request::WorkspaceRemove { id } => {
                let sids: Vec<Id> = self.read(|s| s.sessions.values().filter(|x| x.workspace_id == id).map(|x| x.id.clone()).collect());
                for sid in sids {
                    self.session_close(&sid);
                }
                self.emit(Event::WorkspaceRemoved { id });
                Ok(Value::Null)
            }
            Request::LayoutSet { workspace_id, layout } => {
                if !self.read(|s| s.workspaces.iter().any(|w| w.id == workspace_id)) {
                    return Err(err(ErrorCode::NotFound, NO_WORKSPACE));
                }
                self.emit(Event::LayoutSet { workspace_id, layout });
                Ok(Value::Null)
            }
            Request::SessionStart(start) if start.worktree == Some(true) => {
                // `git worktree add` checks out files; keep that off the async threads.
                let me = self.clone();
                blocking(move || me.session_start(start)).await.map(|s| json!(s))
            }
            Request::SessionStart(start) => self.session_start(start).map(|s| json!(s)),
            Request::SessionStop { id } => {
                self.pty(&id)?;
                self.kill_and_wait(&id).await?;
                Ok(Value::Null)
            }
            Request::SessionClose { id } => {
                self.session(&id)?;
                self.session_close(&id);
                Ok(Value::Null)
            }
            Request::SessionRestart { id } => {
                self.session(&id)?;
                self.kill_and_wait(&id).await?;
                let live = self.live.lock().remove(&id);
                self.book_busy(&id, live.and_then(|l| l.working_since));
                let old = self.session(&id)?;
                self.spawn_into(old, None).map(|s| json!(s)).inspect_err(|_| {
                    // The one before is gone all the same.
                    self.update_session(&id, |s| {
                        s.alive = false;
                        s.running = None;
                        s.status = AgentStatus::Exited;
                        s.status_since = now_ms();
                    });
                })
            }
            Request::SessionRename { id, title } => {
                self.session(&id)?;
                self.update_session(&id, |s| s.title = title);
                Ok(Value::Null)
            }
            Request::SessionSeen { id } => {
                if self.session(&id)?.status == AgentStatus::Done {
                    self.transition(&id, AgentStatus::Idle, None, |_| {});
                }
                Ok(Value::Null)
            }
            Request::SessionPrompt { id, text } => {
                self.session(&id)?;
                // In a Claude session the prompt ends with Enter, which would accept whatever an
                // open dialog has highlighted (often "Yes"). (It takes its turn there, `acting`.)
                if self.cv.has_tail(&id) {
                    self.cv_send(&id, &text).await?;
                    return Ok(Value::Null);
                }
                // Not into the middle of a menu another request is stepping through.
                let lock = self.acting(&id);
                let _one_at_a_time = lock.lock().await;
                // An agent without hooks: its screen is all there is to go by.
                if self.session(&id)?.status == AgentStatus::Waiting
                    && self.pty(&id).is_ok_and(|p| crate::cv_action::menu_now(&p.screen_text()).is_some())
                {
                    return Err(err(ErrorCode::Conflict, "Answer the open question in the terminal first"));
                }
                self.send_prompt(&id, &text)?;
                Ok(Value::Null)
            }
            Request::TermWrite { sid, data, typist, n } => {
                let pty = self.pty(&sid)?;
                let new = match (typist, n) {
                    (Some(who), Some(n)) => pty.type_in(data.as_bytes(), &who, n),
                    _ => pty.write(data.as_bytes()).map(|_| true),
                }
                .map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
                if !new {
                    return Ok(Value::Null);
                }
                self.ask_typed(&sid);
                if data.contains('\r')
                    && let Some(l) = self.live.lock().get_mut(&sid)
                {
                    l.entered = Some(Instant::now());
                    l.running.entered(Instant::now());
                    if l.pty.is_shell() {
                        l.began.get_or_insert_with(Instant::now);
                    }
                }
                Ok(Value::Null)
            }
            Request::TermResize { sid, cols, rows } => {
                let pty = self.pty(&sid)?;
                let before = pty.size();
                if let Some(l) = self.live.lock().get_mut(&sid) {
                    l.redraw_until = redraw_until(l.last_output, l.redraw_until, Instant::now());
                }
                let (c, r) = blocking(move || {
                    pty.resize(cols, rows).map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
                    Ok(pty.size())
                })
                .await?;
                if (c, r) == before {
                    return Ok(Value::Null);
                }
                self.update_session(&sid, |s| {
                    s.cols = c;
                    s.rows = r;
                });
                Ok(Value::Null)
            }
            // attach/detach are connection-scoped and handled in `server`
            r @ (Request::CvHistory { .. }
            | Request::CvImage { .. }
            | Request::CvCommands { .. }
            | Request::CvFiles { .. }
            | Request::CvAction { .. }
            | Request::CvTaskOutput { .. }
            | Request::CvFile { .. }
            | Request::Upload { .. }
            | Request::UploadCancel { .. }
            | Request::Transcribe { .. }) => self.cv_handle(r).await.unwrap_or(Ok(Value::Null)),
            Request::CvAttach { .. } | Request::CvDetach { .. } | Request::TermAttach { .. } | Request::TermDetach { .. } => {
                Err(err(ErrorCode::BadRequest, "connection-scoped"))
            }
            Request::ProfileSave { mut profile } => {
                if profile.builtin || self.read(|s| s.profiles.iter().any(|p| p.id == profile.id && p.builtin)) {
                    return Err(err(ErrorCode::Forbidden, "built-in profiles cannot be changed; duplicate it"));
                }
                if profile.id.is_empty() {
                    profile.id = layout::new_id();
                }
                let mut list = self.read(|s| s.profiles.clone());
                match list.iter_mut().find(|p| p.id == profile.id) {
                    Some(p) => *p = profile.clone(),
                    None => list.push(profile.clone()),
                }
                self.emit(Event::ProfilesSet { profiles: list });
                Ok(json!(profile))
            }
            Request::ProfileDelete { id } => {
                let mut list = self.read(|s| s.profiles.clone());
                let before = list.len();
                list.retain(|p| p.id != id || p.builtin);
                if list.len() == before {
                    return Err(err(ErrorCode::NotFound, "no such custom profile"));
                }
                self.emit(Event::ProfilesSet { profiles: list });
                Ok(Value::Null)
            }
            Request::CatalogRefresh => {
                let core = self.clone();
                let catalog = tokio::task::spawn_blocking(move || core.refresh_catalog())
                    .await
                    .map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
                Ok(json!(catalog))
            }
            Request::SettingsSet { mut settings } => {
                // Files (D67): letting phones browse the home folder is switched at the computer only.
                if client.kind != ClientKind::Desktop {
                    settings.remote_files_home = self.read(|s| s.settings.remote_files_home);
                }
                let voice_changed = self.read(|s| s.settings.call != settings.call);
                self.emit(Event::SettingsSet { settings });
                if voice_changed {
                    self.call_reload();
                }
                self.orch_status();
                Ok(Value::Null)
            }
            Request::FsList { path, ssh: Some(h) } => crate::ssh::list(&h, &path).await,
            Request::FsRoots { ssh: Some(h) } => crate::ssh::roots(&h).await,
            Request::FsMkdir { path, name, ssh: Some(h) } => crate::ssh::mkdir(&h, &path, &name).await,
            Request::SshHosts => Ok(json!(crate::ssh::known_hosts(&self.env.home))),
            Request::FsList { path, ssh: None } => crate::fsbrowse::list(&self.env.home, client, &path, &self.folder_gate(Some(client))),
            Request::FsRoots { ssh: None } => Ok(crate::fsbrowse::roots(&self.env.home, &self.folder_gate(Some(client)))),
            Request::FsMkdir { path, name, ssh: None } => {
                crate::fsbrowse::mkdir(&self.env.home, client, &path, &name, &self.folder_gate(Some(client)))
            }
            r @ (Request::FileList { .. }
            | Request::FileRead { .. }
            | Request::FileSave { .. }
            | Request::FileUpload { .. }
            | Request::FileUploadCancel { .. }
            | Request::FileSearch { .. }) => {
                let gate = self.folder_gate(Some(client));
                let (home, roots) = (self.env.home.clone(), self.read(|s| crate::files::roots(s, client, &self.env.home, &gate)));
                blocking(move || crate::files::handle(&home, &roots, &gate, r)).await
            }
            Request::GitChanges { workspace_id, session_id } => {
                let (dir, base) = self.git_target(&workspace_id, session_id.as_ref())?;
                blocking(move || crate::git::changes(Path::new(&dir), base.as_deref()).map_err(git_err)).await.map(|c| json!(c))
            }
            Request::GitDiff { workspace_id, session_id, path } => {
                let (dir, base) = self.git_target(&workspace_id, session_id.as_ref())?;
                blocking(move || crate::git::diff(Path::new(&dir), base.as_deref(), path.as_deref()).map_err(git_err))
                    .await
                    .map(|d| json!(d))
            }
            Request::WorktreeMerge { session_id } => {
                let (s, wt, repo) = self.worktree_of(&session_id)?;
                let message = format!("{} (NeuralAgent)", s.title);
                // The agent goes on until its work is merged: if it cannot be, the agent is the one to ask.
                let merge = {
                    let (repo, wt) = (repo.clone(), wt.clone());
                    move || crate::git::worktree_merge(Path::new(&repo), &wt, &message)
                };
                let first = merge.clone();
                blocking(move || first().map_err(git_err)).await?;
                self.kill_and_wait(&session_id).await?;
                // What it wrote in its last moment, too.
                let msg = blocking(move || {
                    let (commits, target) = merge().map_err(|e| {
                        git_err(
                            e.context(format!("The agent's work was merged, but not what it wrote last. Its folder is kept: {}", wt.path)),
                        )
                    })?;
                    if let Err(e) = crate::git::worktree_remove_clean(Path::new(&repo), &wt) {
                        tracing::warn!("merged worktree {} stays: {e:#}", wt.path);
                    }
                    Ok(match commits {
                        0 => "No changes to merge; the worktree was removed".into(),
                        1 => format!("Merged 1 commit into {target}"),
                        n => format!("Merged {n} commits into {target}"),
                    })
                })
                .await?;
                self.session_close(&session_id);
                self.refresh_git();
                Ok(json!(msg))
            }
            Request::WorktreeDiscard { session_id } => {
                let (_, wt, repo) = self.worktree_of(&session_id)?;
                self.kill_and_wait(&session_id).await?;
                blocking(move || crate::git::worktree_remove(Path::new(&repo), &wt).map_err(git_err)).await?;
                self.session_close(&session_id);
                Ok(Value::Null)
            }
            Request::McpSave { server, values } => {
                if !crate::mcp::valid_id(&server.id) {
                    return Err(err(ErrorCode::BadRequest, "use letters, digits, - and _ for the name (up to 48)"));
                }
                if let Some(bad) = server.secrets.iter().find(|n| n.is_empty() || n.contains(['=', '\0', '\n'])) {
                    return Err(err(ErrorCode::BadRequest, format!("{bad:?} is not a valid name")));
                }
                let _guard = self.mcp_lock.lock();
                let mut secrets =
                    crate::mcp::secrets_to_change(&self.paths.root).map_err(|e| err(ErrorCode::Internal, format!("{e:#}")))?;
                let vals = secrets.entry(server.id.clone()).or_default();
                vals.extend(values);
                vals.retain(|k, _| server.secrets.contains(k));
                crate::mcp::save_secrets(&self.paths.root, &secrets).map_err(|e| err(ErrorCode::Internal, format!("{e:#}")))?;
                let mut list = self.read(|s| s.mcp.clone());
                match list.iter_mut().find(|s| s.id == server.id) {
                    Some(s) => *s = server,
                    None => list.push(server),
                }
                self.emit(Event::McpSet { servers: list });
                Ok(Value::Null)
            }
            Request::McpDelete { id } => {
                let _guard = self.mcp_lock.lock();
                let mut secrets =
                    crate::mcp::secrets_to_change(&self.paths.root).map_err(|e| err(ErrorCode::Internal, format!("{e:#}")))?;
                if secrets.remove(&id).is_some() {
                    crate::mcp::save_secrets(&self.paths.root, &secrets).map_err(|e| err(ErrorCode::Internal, format!("{e:#}")))?;
                }
                let list: Vec<McpServer> = self.read(|s| s.mcp.iter().filter(|x| x.id != id).cloned().collect());
                self.emit(Event::McpSet { servers: list });
                Ok(Value::Null)
            }
            Request::McpImport => {
                let home = self.env.home.clone();
                let codex_home = self.env.vars.get("CODEX_HOME").map(std::path::PathBuf::from).unwrap_or_else(|| home.join(".codex"));
                let found = blocking(move || Ok(crate::mcp::import(&home, &codex_home))).await?;
                let _guard = self.mcp_lock.lock();
                let mut list = self.read(|s| s.mcp.clone());
                let mut secrets =
                    crate::mcp::secrets_to_change(&self.paths.root).map_err(|e| err(ErrorCode::Internal, format!("{e:#}")))?;
                let mut added = 0;
                for (server, vals) in found {
                    if list.iter().any(|s| s.id == server.id) {
                        continue;
                    }
                    if !vals.is_empty() {
                        secrets.insert(server.id.clone(), vals);
                    }
                    list.push(server);
                    added += 1;
                }
                crate::mcp::save_secrets(&self.paths.root, &secrets).map_err(|e| err(ErrorCode::Internal, format!("{e:#}")))?;
                self.emit(Event::McpSet { servers: list });
                Ok(json!(added))
            }
            Request::DiagnosticsPreview { include_logs, include_prompts, usage } => {
                let v = if usage {
                    crate::telemetry::ping_body(self)
                } else {
                    crate::telemetry::diagnostics(self, include_logs, include_prompts)
                };
                let report = serde_json::to_string_pretty(&v).unwrap_or_default();
                Ok(json!(na_protocol::Diagnostics { bytes: report.len() as u32, report }))
            }
            Request::DiagnosticsSend { summary, details, contact, include_logs, include_prompts } => {
                let id = crate::telemetry::send_report(self, summary, details, contact, include_logs, include_prompts).await?;
                Ok(json!(na_protocol::DiagnosticsSent { id }))
            }
            Request::DiscordPreview { presence, options } => Ok(json!(crate::discord::preview(self, presence, options))),
            Request::UsageReport { days } => {
                let since = crate::usage::since_day(days.clamp(1, 400));
                let me = self.clone();
                tokio::task::spawn_blocking(move || {
                    me.usage.refresh(&me.usage_roots(), Some(&since));
                    let ws = me.read(|s| {
                        s.workspaces.iter().filter(|w| w.ssh.is_none()).map(|w| (w.id.clone(), w.path.clone())).collect::<Vec<_>>()
                    });
                    // the workspace with the longest path containing the folder (worktrees are inside theirs)
                    let workspace = |cwd: &str| {
                        ws.iter().filter(|(_, p)| Path::new(cwd).starts_with(p)).max_by_key(|(_, p)| p.len()).map(|(id, _)| id.clone())
                    };
                    let rows = me.usage.rows(&since, workspace);
                    let busy_ms: BTreeMap<String, i64> =
                        me.inner.lock().busy_days.range(since.clone()..).map(|(k, v)| (k.clone(), *v)).collect();
                    json!(UsageReport { rows, busy_ms })
                })
                .await
                .map_err(|e| err(ErrorCode::Internal, e.to_string()))
            }
            Request::HistorySearch { query, limit } => {
                // Phones and the orchestrator only see conversations from approved workspaces.
                let approved: Option<Vec<String>> = (client.kind != ClientKind::Desktop).then(|| {
                    self.read(|s| s.workspaces.iter().filter(|w| w.approved && w.ssh.is_none()).map(|w| w.path.clone()).collect())
                });
                let allow = move |cwd: &str| approved.as_ref().is_none_or(|ws| ws.iter().any(|w| Path::new(cwd).starts_with(w)));
                // The first search reads every transcript once; keep that off the async threads.
                let me = self.clone();
                let limit = limit.unwrap_or(50).min(200) as usize;
                tokio::task::spawn_blocking(move || {
                    me.history.search(&crate::usage::Roots::new(&me.env.home, [&me.env.vars].into_iter()), &query, limit, allow)
                })
                .await
                .map(|hits| json!(hits))
                .map_err(|e| err(ErrorCode::Internal, e.to_string()))
            }
        }
    }

    /// Folder and base commit to compare: the workspace against HEAD, or an agent's worktree
    /// against the commit it started from.
    fn git_target(&self, ws: &Id, session: Option<&Id>) -> std::result::Result<(String, Option<String>), ApiError> {
        match session {
            Some(sid) => {
                let s = self.session(sid)?;
                if &s.workspace_id != ws {
                    return Err(err(ErrorCode::BadRequest, "that agent is in another workspace"));
                }
                match s.worktree {
                    Some(wt) => Ok((wt.path, Some(wt.base))),
                    None => self.git_target(&s.workspace_id, None),
                }
            }
            None => {
                let w = self
                    .read(|s| s.workspaces.iter().find(|w| &w.id == ws).cloned())
                    .ok_or_else(|| err(ErrorCode::NotFound, NO_WORKSPACE))?;
                if w.ssh.is_some() {
                    return Err(err(ErrorCode::Unavailable, "Changes are not shown for folders on other computers yet"));
                }
                Ok((w.path, None))
            }
        }
    }

    fn worktree_of(&self, sid: &Id) -> std::result::Result<(Session, WorktreeInfo, String), ApiError> {
        let s = self.session(sid)?;
        let wt = s.worktree.clone().ok_or_else(|| err(ErrorCode::BadRequest, "this agent does not have its own worktree"))?;
        let repo = self
            .read(|st| st.workspaces.iter().find(|w| w.id == s.workspace_id && w.ssh.is_none()).map(|w| w.path.clone()))
            .ok_or_else(|| err(ErrorCode::NotFound, NO_WORKSPACE))?;
        Ok((s, wt, repo))
    }

    /// Updates the branch / changed-files summary of every workspace (runs every few seconds).
    pub fn refresh_git(&self) {
        static BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
        if BUSY.swap(true, std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        // Without Full Disk Access, background reads in Documents & co. could raise a macOS
        // dialog nobody answers (D58): only where an agent works or macOS already answered.
        let gate = self.folder_gate(None);
        for w in self.read(|s| s.workspaces.clone()) {
            if let Some(h) = &w.ssh {
                // Only while the connection is open or a key works: never a login prompt here.
                self.set_git(&w, crate::ssh::git_summary(h, &w.path));
                continue;
            }
            if gate.shut(Path::new(&w.path)).is_some() {
                continue;
            }
            self.set_git(&w, crate::git::summary(Path::new(&w.path)));
        }
        BUSY.store(false, std::sync::atomic::Ordering::SeqCst);
    }

    /// Where conversations are kept: the usual places and what the profiles' environments name.
    fn usage_roots(&self) -> crate::usage::Roots {
        let envs: Vec<_> = self.read(|s| s.profiles.iter().filter(|p| !p.env.is_empty()).map(|p| p.env.clone()).collect());
        crate::usage::Roots::new(&self.env.home, envs.iter().chain([&self.env.vars]))
    }

    /// Reads new transcript lines: usage of running agents and the Codex limits.
    pub fn refresh_usage(&self) {
        static BUSY: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
        if BUSY.swap(true, std::sync::atomic::Ordering::SeqCst) {
            return;
        }
        self.usage.refresh(&self.usage_roots(), None);
        let codex = self.usage.codex_limits();
        if !codex.is_empty() {
            self.set_limits("codex", codex);
        }
        let running: Vec<(Id, String, Option<SessionUsage>)> = self.read(|s| {
            s.sessions
                .values()
                .filter(|x| x.alive)
                .filter_map(|x| Some((x.id.clone(), x.engine_session.clone()?, x.usage.clone())))
                .collect()
        });
        for (id, conv, old) in running {
            let new = self.usage.conversation(&conv);
            if new.is_some() && new != old {
                self.update_session(&id, |x| x.usage = new);
            }
        }
        BUSY.store(false, std::sync::atomic::Ordering::SeqCst);
    }

    /// Today's usage rows of every Claude Code / Codex conversation (as last read) and agent
    /// time per day, for the Discord card. Cheap: no transcript is read here.
    /// Today's usage rows (`None` while a usage scan holds them: never waits) and the busy days.
    pub fn usage_today(&self) -> (Option<Vec<UsageRow>>, BTreeMap<String, i64>) {
        let rows = self.usage.try_rows(&crate::usage::today());
        (rows, self.busy_days())
    }

    /// Agent busy time per day (`YYYY-MM-DD` → ms).
    pub fn busy_days(&self) -> BTreeMap<String, i64> {
        self.inner.lock().busy_days.clone()
    }

    /// Replaces one engine's limits; emits only when something other than the time changed,
    /// or the last report is over a minute old.
    fn set_limits(&self, engine: &str, new: Vec<UsageLimit>) {
        let all = self.read(|s| s.limits.clone());
        let old: Vec<&UsageLimit> = all.iter().filter(|l| l.engine == engine).collect();
        let key = |l: &UsageLimit| (l.window.clone(), l.used_percent.to_bits(), l.resets_at);
        let same = old.len() == new.len() && old.iter().zip(&new).all(|(a, b)| key(a) == key(b) && b.updated_at - a.updated_at < 60_000);
        if same {
            return;
        }
        let mut limits: Vec<UsageLimit> = all.into_iter().filter(|l| l.engine != engine).collect();
        limits.extend(new);
        self.emit(Event::LimitsSet { limits });
    }

    async fn workspace_add(&self, path: String, name: Option<String>, ssh: Option<SshHost>, unchecked: bool) -> ApiResult {
        let (path_s, name, ssh) = match ssh {
            Some(h) => {
                crate::ssh::validate(&h)?;
                // The folder as the other computer spells it. A host that needs a password cannot
                // be asked from here: with `unchecked` it is added as typed and opens in a terminal.
                let path_s = match crate::ssh::resolve(&h, &path).await {
                    Ok(p) => p,
                    Err(e) if unchecked && e.code != ErrorCode::NotFound => {
                        if path.is_empty() {
                            "~".to_string()
                        } else {
                            path.clone()
                        }
                    }
                    Err(e) => return Err(e),
                };
                if let Some(ws) = self.read(|s| s.workspaces.iter().find(|w| w.path == path_s && w.ssh.as_ref() == Some(&h)).cloned()) {
                    return Ok(json!(ws));
                }
                let base = path_s.trim_end_matches('/').rsplit('/').next().filter(|n| !n.is_empty() && *n != "~").map(str::to_string);
                let name = name.unwrap_or_else(|| match base {
                    Some(b) => format!("{b} · {}", h.host),
                    None => h.host.clone(),
                });
                (path_s, name, Some(h))
            }
            None => {
                let p = std::path::Path::new(&path);
                let path = crate::fsbrowse::expand(&self.env.home, p);
                if !path.is_dir() {
                    return Err(err(ErrorCode::NotFound, format!("{} is not a folder", path.display())));
                }
                let path_s = path.to_string_lossy().into_owned();
                if let Some(ws) = self.read(|s| s.workspaces.iter().find(|w| w.path == path_s && w.ssh.is_none()).cloned()) {
                    return Ok(json!(ws));
                }
                let name =
                    name.unwrap_or_else(|| path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path_s.clone()));
                (path_s, name, None)
            }
        };
        let order = self.read(|s| s.workspaces.iter().map(|w| w.order).max().unwrap_or(0) + 1);
        let git = match &ssh {
            Some(h) => {
                let (h, p) = (h.clone(), path_s.clone());
                tokio::task::spawn_blocking(move || crate::ssh::git_summary(&h, &p)).await.ok().flatten()
            }
            None => crate::git::summary(std::path::Path::new(&path_s)),
        };
        let ws =
            Workspace { id: layout::new_id(), name, path: path_s, approved: true, pinned: false, order, created_at: now_ms(), git, ssh };
        self.emit(Event::WorkspaceUpsert { workspace: ws.clone() });
        self.emit(Event::LayoutSet { workspace_id: ws.id.clone(), layout: layout::default_layout() });
        Ok(json!(ws))
    }

    /// Switches a workspace to another folder (same computer). Running agents keep theirs.
    async fn workspace_move(&self, ws: &mut Workspace, to: &str) -> std::result::Result<(), ApiError> {
        let new = match &ws.ssh {
            Some(h) => crate::ssh::resolve(h, to).await?,
            None => {
                let p = crate::fsbrowse::expand(&self.env.home, std::path::Path::new(to));
                if !p.is_dir() {
                    return Err(err(ErrorCode::NotFound, format!("{} is not a folder", p.display())));
                }
                p.to_string_lossy().into_owned()
            }
        };
        if self.read(|s| s.workspaces.iter().any(|w| w.id != ws.id && w.path == new && w.ssh == ws.ssh)) {
            return Err(err(ErrorCode::Conflict, "That folder is already a workspace"));
        }
        ws.path = new;
        ws.git = match &ws.ssh {
            Some(h) => {
                let (h, p) = (h.clone(), ws.path.clone());
                tokio::task::spawn_blocking(move || crate::ssh::git_summary(&h, &p)).await.ok().flatten()
            }
            None => crate::git::summary(std::path::Path::new(&ws.path)),
        };
        Ok(())
    }

    /// `session_kill` for the async threads: a program may take a moment to end.
    async fn kill_and_wait(self: &Arc<Self>, id: &Id) -> std::result::Result<(), ApiError> {
        let (me, id) = (self.clone(), id.clone());
        blocking(move || {
            me.session_kill(&id);
            Ok(())
        })
        .await
    }

    /// Working time that ends without a change of status (closed, restarted, ended, shut down).
    fn book_busy(&self, id: &Id, since: Option<Instant>) {
        let Some(ms) = since.map(|t| t.elapsed().as_millis() as i64).filter(|ms| *ms > 0) else { return };
        self.update_session(id, |s| s.busy_ms += ms);
        self.book_day(ms);
    }

    fn book_day(&self, ms: i64) {
        let mut g = self.inner.lock();
        *g.busy_days.entry(crate::usage::today()).or_default() += ms;
        // a little over a year is enough for the usage page
        while g.busy_days.len() > 400 {
            g.busy_days.pop_first();
        }
        g.dirty = true;
    }

    /// Stops the process; its exit is not an error.
    pub(crate) fn session_kill(&self, id: &Id) {
        let pty = {
            let mut live = self.live.lock();
            let Some(l) = live.get_mut(id) else { return };
            l.stopped = true;
            l.pty.clone()
        };
        pty.kill();
    }

    pub fn session_start(self: &Arc<Self>, start: StartSession) -> std::result::Result<Session, ApiError> {
        self.session_start_as(start, None)
    }

    /// `id`: chosen by the caller (the caller knows the id before the session starts).
    pub(crate) fn session_start_as(self: &Arc<Self>, start: StartSession, id: Option<Id>) -> std::result::Result<Session, ApiError> {
        let ws = self
            .read(|s| s.workspaces.iter().find(|w| w.id == start.workspace_id).cloned())
            .ok_or_else(|| err(ErrorCode::NotFound, NO_WORKSPACE))?;
        let profile = self
            .profile(&start.profile_id)
            .ok_or_else(|| err(ErrorCode::NotFound, "This agent is not installed any more. Look under Settings, Agents."))?;
        let mut cwd = match &start.cwd {
            Some(c) if ws.ssh.is_some() && Path::new(c).starts_with(&ws.path) => c.clone(),
            Some(c) if Path::new(c).starts_with(&ws.path) && Path::new(c).is_dir() => c.clone(),
            Some(_) => return Err(err(ErrorCode::BadRequest, "that folder is not inside the workspace")),
            None => ws.path.clone(),
        };
        let id = id.unwrap_or_else(layout::new_id);
        // Its own branch and folder, so parallel agents do not edit the same files.
        let worktree = match start.worktree {
            Some(true) if ws.ssh.is_none() => {
                let name = format!("{}-{}", slug(&profile.name), &id[..id.len().min(6)]);
                let wt = crate::git::worktree_create(Path::new(&ws.path), &name).map_err(git_err)?;
                // Same subfolder inside the worktree, if one was asked for.
                let sub = Path::new(&cwd)
                    .strip_prefix(&ws.path)
                    .ok()
                    .filter(|r| !r.as_os_str().is_empty())
                    .map(|r| Path::new(&wt.path).join(r))
                    .filter(|p| p.is_dir());
                cwd = sub.map(|p| p.to_string_lossy().into_owned()).unwrap_or_else(|| wt.path.clone());
                Some(wt)
            }
            _ => None,
        };
        let now = now_ms();
        let session = Session {
            id,
            workspace_id: ws.id.clone(),
            profile_id: profile.id.clone(),
            title: profile.name.clone(),
            cwd,
            status: AgentStatus::Starting,
            status_since: now,
            started_at: now,
            busy_ms: 0,
            cols: start.cols.unwrap_or(120),
            rows: start.rows.unwrap_or(32),
            alive: true,
            exit_code: None,
            engine_session: start.resume.clone(),
            last_line: None,
            last_message: None,
            asks: None,
            prompt: start.prompt.as_ref().map(|p| p.chars().take(300).collect()),
            worktree,
            preview_url: None,
            usage: None,
            status_source: StatusSource::Output,
            running: None,
        };
        let made = session.worktree.clone();
        let s = self.spawn_into(session, start.prompt).inspect_err(|_| {
            if let Some(wt) = made
                && let Err(e) = crate::git::worktree_remove_clean(Path::new(&ws.path), &wt)
            {
                tracing::warn!("removing unused worktree {}: {e:#}", wt.path);
            }
        })?;
        // show it somewhere
        let mut l = self.read(|st| st.layouts.get(&ws.id).cloned()).unwrap_or_else(layout::default_layout);
        if !layout::sessions_in(&l).contains(&s.id) {
            layout::place_session(&mut l, &s.id, start.pane_id.as_ref());
            self.emit(Event::LayoutSet { workspace_id: ws.id.clone(), layout: l });
        }
        Ok(s)
    }

    /// Starts (or restarts) the process for `session` and publishes it.
    fn spawn_into(self: &Arc<Self>, mut session: Session, prompt: Option<String>) -> std::result::Result<Session, ApiError> {
        let profile = self.profile(&session.profile_id).ok_or_else(|| err(ErrorCode::NotFound, "profile was deleted"))?;
        let ssh = self.read(|s| s.workspaces.iter().any(|w| w.id == session.workspace_id && w.ssh.is_some()));
        if !ssh && gone(Path::new(&session.cwd)) {
            return Err(err(ErrorCode::NotFound, format!("The folder {} is not there.", session.cwd)));
        }
        // A dev server from the previous run is gone.
        session.preview_url = None;
        let exe = std::env::current_exe().map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
        let secrets = crate::mcp::load_secrets(&self.paths.root);
        let hook_token = crate::server::random_token();
        let port = *self.port.lock();
        let servers = self.read(|s| s.mcp.clone());
        let mcp = crate::mcp::for_engine(&profile.engine, &servers, &secrets);
        let remote = self.read(|s| s.workspaces.iter().find(|w| w.id == session.workspace_id).and_then(|w| w.ssh.clone()));
        let launch = match &remote {
            // Hooks and MCP servers are this computer's: out there the agent runs as it would in a plain ssh session.
            Some(h) => crate::ssh::launch(h, &profile, prompt.as_deref(), session.engine_session.as_deref(), &session.cwd)?,
            None => crate::profiles::launch(&self.env, &profile, prompt.as_deref(), session.engine_session.as_deref(), &exe, &mcp.args)?,
        };
        let mut env: Vec<(String, String)> = self.env.vars.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        env.extend(
            [
                ("TERM", "xterm-256color".to_string()),
                ("COLORTERM", "truecolor".into()),
                ("TERM_PROGRAM", "NeuralAgent".into()),
                ("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION").into()),
                ("NEURALAGENT_SESSION", session.id.clone()),
                ("NEURALAGENT_HOOK_TOKEN", hook_token.clone()),
                ("NEURALAGENT_PORT", port.to_string()),
            ]
            .map(|(k, v)| (k.to_string(), v)),
        );
        if !self.env.vars.contains_key("LANG") && !cfg!(windows) {
            env.push(("LANG".into(), "en_US.UTF-8".into()));
        }
        env.extend(mcp.env);
        env.extend(profile.env.iter().map(|(k, v)| (k.clone(), v.clone())));
        env.extend(launch.env);

        let sid = session.id.clone();
        let weak = Arc::downgrade(self);
        // A CLI that ends at once must not be heard before the session is known: nobody would note that it ended.
        let known = Arc::new(Mutex::new(()));
        let not_yet = known.lock();
        let heard = known.clone();
        let mine = hook_token.clone();
        let running = crate::running::Running::of(&launch.program);
        let pty = Pty::spawn(
            Spawn {
                program: launch.program,
                args: launch.args,
                cwd: if remote.is_some() { self.env.home.to_string_lossy().into_owned() } else { session.cwd.clone() },
                env,
                env_remove: STRIP.iter().map(|s| s.to_string()).filter(|k| !k.starts_with("NEURALAGENT_")).collect(),
                cols: session.cols,
                rows: session.rows,
                shell: session.profile_id == "shell" && remote.is_none(),
                here: remote.is_none(),
            },
            move |note| {
                drop(heard.lock());
                // After a restart the last words of the process before must not count as this one's.
                if let Some(core) = weak.upgrade()
                    && core.live.lock().get(&sid).is_some_and(|l| l.hook_token == mine)
                {
                    core.on_note(&sid, note);
                }
            },
        )
        .map_err(|e| err(ErrorCode::Internal, format!("could not start {}: {e:#}", profile.name)))?;
        self.telemetry.count("agents_started", 1);
        self.telemetry.count(&format!("agent.{}", profile.engine), 1);
        // It runs in its folder now: macOS answered for it, if it guards it.
        if remote.is_none() {
            self.folder_gate(None).answered(Path::new(&session.cwd), &Ok(()));
        }

        let now = now_ms();
        session.alive = true;
        session.exit_code = None;
        session.running = None;
        session.status = AgentStatus::Starting;
        session.status_since = now;
        session.started_at = now;
        let asked = (launch.prompt_in_args && prompt.is_some()).then(Instant::now);
        self.live.lock().insert(
            session.id.clone(),
            Live {
                pty: pty.clone(),
                hook_token,
                last_output: None,
                redraw_until: None,
                working_since: None,
                prompted: launch.prompt_in_args && prompt.is_some(),
                entered: None,
                stopped: false,
                watch: crate::status_watch::Watch::new(Instant::now()),
                subagents: 0,
                last_hook: None,
                line_sent: None,
                ask: None,
                shell: Default::default(),
                running,
                began: asked,
                asked,
                pending: prompt.is_some().then(Instant::now),
            },
        );
        self.emit(Event::SessionUpsert { session: session.clone() });
        drop(not_yet);

        if let (Some(p), false) = (prompt, launch.prompt_in_args) {
            // CLIs without a prompt argument: type it once the TUI is up.
            let core = self.clone();
            let id = session.id.clone();
            tokio::spawn(async move {
                core.wait_quiet(&id, Duration::from_millis(800), Duration::from_secs(20)).await;
                // "Do you trust this folder?" may stand there: the Enter of this message would say yes
                // to it. It goes out once that is answered.
                while let Ok(pty) = core.pty(&id) {
                    if crate::cv_action::menu_now(&pty.screen_text()).is_none() {
                        let sent = if core.cv.has_tail(&id) { core.cv_send(&id, &p).await } else { core.send_prompt(&id, &p) };
                        if !sent.is_err_and(|e| e.code == ErrorCode::Conflict) {
                            break;
                        }
                    }
                    tokio::time::sleep(Duration::from_millis(500)).await;
                }
            });
        }
        Ok(session)
    }

    /// Waits until the session printed something and then was quiet for `quiet`.
    async fn wait_quiet(&self, id: &Id, quiet: Duration, max: Duration) {
        let start = Instant::now();
        while start.elapsed() < max {
            tokio::time::sleep(Duration::from_millis(150)).await;
            let last = self.live.lock().get(id).and_then(|l| l.last_output);
            if last.is_some_and(|t| t.elapsed() >= quiet) {
                return;
            }
        }
    }

    pub fn send_prompt(&self, id: &Id, text: &str) -> std::result::Result<(), ApiError> {
        let pty = self.pty(id)?;
        // Bracketed paste keeps multi-line prompts in one message; Enter is sent separately so
        // TUIs see it as a key press (the writer keeps a gap between the two).
        let body = format!("\x1b[200~{}\x1b[201~", text.replace("\x1b", ""));
        pty.write_all(&[body.as_bytes(), b"\r"]).map_err(|e| err(ErrorCode::Internal, e.to_string()))?;
        self.prompted(id, text);
        Ok(())
    }

    /// A message went to the agent.
    pub(crate) fn prompted(&self, id: &Id, text: &str) {
        if let Some(l) = self.live.lock().get_mut(id) {
            l.prompted = true;
            l.began.get_or_insert_with(Instant::now);
        }
        self.update_session(id, |s| {
            if s.prompt.is_none() {
                s.prompt = Some(text.chars().take(300).collect());
            }
        });
    }

    fn session_close(self: &Arc<Self>, id: &Id) {
        // (Taken out in a step of its own: every other terminal waits for this lock.)
        let gone = self.live.lock().remove(id);
        let mut pty = None;
        if let Some(l) = gone {
            self.book_busy(id, l.working_since);
            pty = Some(l.pty);
            // Installers often end with a question ("Start now?"); closing the pane still counts.
            if self.read(|s| s.sessions.get(id).is_some_and(|x| x.profile_id.starts_with(crate::profiles::INSTALL_PREFIX))) {
                let core = self.clone();
                std::thread::spawn(move || core.refresh_catalog());
            }
        }
        // A worktree the agent never changed is just clutter; one with changes is kept until it
        // is merged or discarded.
        if let Some((wt, repo)) = self.read(|s| {
            let x = s.sessions.get(id)?;
            Some((x.worktree.clone()?, s.workspaces.iter().find(|w| w.id == x.workspace_id && w.ssh.is_none())?.path.clone()))
        }) {
            let pty = pty.take();
            std::thread::spawn(move || {
                if let Some(p) = pty {
                    p.kill();
                }
                if !crate::git::worktree_dirty(&wt)
                    && let Err(e) = crate::git::worktree_remove_clean(Path::new(&repo), &wt)
                {
                    tracing::warn!("removing unused worktree {}: {e:#}", wt.path);
                }
            });
        }
        // It may take a moment to end, and nobody has to wait for that.
        if let Some(p) = pty {
            std::thread::spawn(move || p.kill());
        }
        let ws = self.read(|s| s.sessions.get(id).map(|x| x.workspace_id.clone()));
        if let Some(ws) = ws
            && let Some(mut l) = self.read(|s| s.layouts.get(&ws).cloned())
            && layout::clear_session(&mut l, id)
        {
            self.emit(Event::LayoutSet { workspace_id: ws, layout: l });
        }
        self.cv_forget(id);
        self.emit(Event::SessionRemoved { id: id.clone() });
    }

    // ───────────── process notes & status ─────────────

    fn on_note(self: &Arc<Self>, sid: &Id, note: PtyNote) {
        match note {
            PtyNote::Output { bytes } => {
                let mut live = self.live.lock();
                if let Some(l) = live.get_mut(sid) {
                    let redraw = l.redraw_until.is_some_and(|t| Instant::now() < t);
                    if !redraw && !l.pty.echoing(bytes) {
                        l.last_output = Some(Instant::now());
                    }
                }
            }
            PtyNote::Title(title) => {
                let is_shell = self.read(|s| s.sessions.get(sid).map(|x| x.profile_id == "shell")).unwrap_or(false);
                if is_shell && !title.trim().is_empty() {
                    self.update_session(sid, |s| s.title = title.trim().chars().take(80).collect());
                }
            }
            PtyNote::Bell => {}
            PtyNote::Url(url) => {
                if let Some(l) = self.live.lock().get_mut(sid) {
                    l.shell.serves(l.pty.foreground());
                }
                if self.read(|s| s.sessions.get(sid).is_some_and(|x| x.preview_url.as_deref() != Some(url.as_str()))) {
                    self.update_session(sid, |s| s.preview_url = Some(url));
                }
            }
            PtyNote::Exited(code) => {
                let Some(live) = self.live.lock().remove(sid) else {
                    return; // closed or restarted on purpose
                };
                let failed = code.unwrap_or(0) != 0 && !live.stopped;
                // Its last words (a CLI that fails at once dies before the status tick reads them).
                let last = live.pty.last_line();
                self.book_busy(sid, live.working_since);
                self.update_session(sid, |s| {
                    s.alive = false;
                    s.asks = None;
                    s.exit_code = code;
                    s.running = None;
                    if last.is_some() {
                        s.last_line = last;
                    }
                    s.status = if failed { AgentStatus::Error } else { AgentStatus::Exited };
                    s.status_since = now_ms();
                });
                let installer =
                    self.read(|s| s.sessions.get(sid).is_some_and(|x| x.profile_id.starts_with(crate::profiles::INSTALL_PREFIX)));
                if installer {
                    // A CLI may have appeared: look again.
                    let core = self.clone();
                    std::thread::spawn(move || core.refresh_catalog());
                }
                if failed {
                    self.emit(Event::Attention {
                        session_id: sid.clone(),
                        kind: AttentionKind::Error,
                        text: format!("exited with code {}", code.unwrap_or(-1)),
                        by: self.drivers.by(sid),
                    });
                }
            }
        }
    }

    /// Moves a session to `next`, keeping busy time and raising attention for done/waiting/error.
    pub(crate) fn transition(&self, id: &Id, next: AgentStatus, attention: Option<String>, extra: impl FnOnce(&mut Session)) {
        self.transition_from(id, None, next, attention, extra);
    }

    /// `from`: the status `next` was worked out from. If a hook was faster, it knows better.
    fn transition_from(
        &self,
        id: &Id,
        from: Option<AgentStatus>,
        next: AgentStatus,
        attention: Option<String>,
        extra: impl FnOnce(&mut Session),
    ) {
        // Both locks for the whole step, `live` first (as everywhere).
        let mut live = self.live.lock();
        let mut g = self.inner.lock();
        let Some(mut x) = g.state.sessions.get(id).cloned() else { return };
        let cur = x.status;
        if from.is_some_and(|f| f != cur) {
            return;
        }
        let mut busy_add = 0i64;
        if next != cur
            && let Some(l) = live.get_mut(id)
        {
            if next == AgentStatus::Working {
                l.working_since.get_or_insert_with(Instant::now);
                l.began.get_or_insert_with(Instant::now);
            } else if let Some(t) = l.working_since.take() {
                busy_add = t.elapsed().as_millis() as i64;
            }
            if !matches!(next, AgentStatus::Starting | AgentStatus::Idle) {
                l.pending = None;
            }
            if next == AgentStatus::Done {
                l.prompted = false;
                l.entered = None;
            }
        }
        if x.status != next {
            x.status = next;
            x.status_since = now_ms();
        }
        x.asks = if next == AgentStatus::Waiting { attention.clone().filter(|t| !t.is_empty()).or(x.asks.take()) } else { None };
        x.busy_ms += busy_add;
        extra(&mut x);
        self.emit_locked(&mut g, Event::SessionUpsert { session: x });
        drop((live, g));
        if busy_add > 0 {
            self.book_day(busy_add);
        }
        let kind = match next {
            AgentStatus::Done => Some(AttentionKind::Done),
            AgentStatus::Waiting => Some(AttentionKind::Waiting),
            AgentStatus::Error => Some(AttentionKind::Error),
            _ => None,
        };
        if let (Some(kind), true) = (kind, next != cur) {
            self.emit(Event::Attention { session_id: id.clone(), kind, text: attention.unwrap_or_default(), by: self.drivers.by(id) });
        }
    }

    /// What runs in a terminal, or was left running by an agent (`Session.running`).
    fn look_at(&self, id: &Id, s: &Session, pty: &Pty, processes: &mut Option<Vec<crate::running::Proc>>) {
        use crate::running;
        let Some(pid) = pty.pid() else { return };
        if s.profile_id.starts_with(crate::profiles::INSTALL_PREFIX) {
            return;
        }
        let (now, fg) = (Instant::now(), pty.is_shell().then(|| pty.foreground()));
        let mut live = self.live.lock();
        let Some(l) = live.get_mut(id) else { return };
        if l.running.due(now, fg, pty.keys()) {
            let all = processes.get_or_insert_with(running::processes);
            let ago = |t: Option<Instant>| t.map(|t| now.duration_since(t));
            l.running.look(
                now,
                if fg.is_some() { running::terminal(all, pid, ago(l.began)) } else { running::agent(all, pid, ago(l.began), ago(l.asked)) },
            );
        }
        let mut running = l.running.names(now);
        if l.pending.is_some_and(|t| !running::starting(now.duration_since(t), l.last_output.map(|t| now.duration_since(t)))) {
            l.pending = None;
        }
        if let (Some(_), Some(names), Some(name)) = (l.pending, &mut running, l.running.program()) {
            names.insert(0, name.into());
        }
        drop(live);
        if s.running != running {
            self.update_session(id, |x| x.running = running);
        }
    }

    /// Output-based status for sessions without hooks, plus `last_line` refresh. Runs ~3×/s.
    /// (The Claude view's tick runs on its own thread: it reads files.)
    pub fn tick(&self) {
        let ids: Vec<(Id, Option<Instant>, bool, Arc<Pty>, Option<Instant>)> = self
            .live
            .lock()
            .iter()
            .map(|(id, l)| (id.clone(), l.last_output, l.prompted || typed_prompt(l.entered, l.last_output), l.pty.clone(), l.line_sent))
            .collect();
        // Listed once for all terminals, and only when one of them needs it.
        let mut processes = None;
        for (id, last_output, prompted, pty, line_sent) in ids {
            let Some(s) = self.read(|st| st.sessions.get(&id).cloned()) else { continue };
            self.look_at(&id, &s, &pty, &mut processes);
            let line = pty.last_line();
            if s.status_source == StatusSource::Hooks
                && let Some(next) = self.screen_says(&id, &s, &pty)
            {
                tracing::debug!(sid = %id, from = ?s.status, to = ?next, "status corrected from the screen");
                if let Some(l) = self.live.lock().get_mut(&id) {
                    l.ask = None;
                }
                self.transition_from(&id, Some(s.status), next, None, |x| x.last_line = line.clone());
                continue;
            }
            let mut active = last_output.is_some_and(|t| t.elapsed() < Duration::from_millis(1200));
            let mut quiet = last_output.is_some_and(|t| t.elapsed() > Duration::from_millis(2500));
            let shell = s.profile_id == "shell" || s.profile_id.starts_with(crate::profiles::INSTALL_PREFIX);
            // A terminal works while a command runs in it, whether or not that prints something.
            if s.profile_id == "shell" && pty.is_shell() {
                let busy = self
                    .live
                    .lock()
                    .get_mut(&id)
                    .and_then(|l| l.shell.look(Instant::now(), pty.foreground(), active && !pty.typing(), &l.running));
                if let Some(busy) = busy {
                    (active, quiet) = (busy, !busy);
                }
            }
            // Agents without hooks for it (Codex and the others) say on their screen that they ask.
            // Working: read once the screen stands still. Waiting: it lasts as long as the menu does,
            // also while someone moves through it. Idle or done, and the user just typed something: a
            // menu now is one he opened himself (`/model`); it is not work, so it never becomes a question.
            let look = s.status_source != StatusSource::Hooks
                && !shell
                && match s.status {
                    AgentStatus::Working => !active,
                    AgentStatus::Waiting => true,
                    AgentStatus::Idle | AgentStatus::Done => self
                        .live
                        .lock()
                        .get(&id)
                        .is_some_and(|l| !l.prompted && l.entered.is_some_and(|t| t.elapsed() < Duration::from_secs(20))),
                    _ => false,
                };
            let question = look.then(|| pty.screen_text()).and_then(|screen| agent_question(&screen));
            if let Some(q) = question {
                if s.status == AgentStatus::Working {
                    self.transition_from(&id, Some(s.status), AgentStatus::Waiting, Some(question_line(&q.title)), |x| {
                        x.last_line = line.clone()
                    });
                }
                continue;
            }
            let next = match s.status_source {
                // Hooks own the status; output only ends the start phase.
                StatusSource::Hooks => match s.status {
                    AgentStatus::Starting if quiet => AgentStatus::Idle,
                    st => st,
                },
                _ => match (s.status, active) {
                    (AgentStatus::Starting, false) if last_output.is_some() => AgentStatus::Idle,
                    // Busy from the first second on (a shell running a loop): working, not starting.
                    (AgentStatus::Starting, true) if (prompted || shell) && now_ms().saturating_sub(s.started_at) > 4000 => {
                        AgentStatus::Working
                    }
                    (AgentStatus::Starting, _) => AgentStatus::Starting,
                    (_, true) if prompted || shell => AgentStatus::Working,
                    // The question is gone from the screen, and what took its place is output.
                    (AgentStatus::Waiting, true) => AgentStatus::Working,
                    (AgentStatus::Working, false) if quiet => {
                        if shell {
                            AgentStatus::Idle
                        } else {
                            AgentStatus::Done
                        }
                    }
                    (st, _) => st,
                },
            };
            if next != s.status {
                self.transition_from(&id, Some(s.status), next, line.clone(), |x| x.last_line = line.clone());
            } else if line != s.last_line && line_due(line_sent, Instant::now()) {
                self.update_session(&id, |x| x.last_line = line.clone());
                if let Some(l) = self.live.lock().get_mut(&id) {
                    l.line_sent = Some(Instant::now());
                }
            }
        }
    }

    /// Claude Code's idle reminder came (its input waited for a prompt): a working or waiting
    /// session is ready, unless subagents still run in the background or a dialog is on screen.
    /// Clears the session's ask when it says yes.
    fn idle_says_ready(&self, id: &Id, status: Option<AgentStatus>, background: bool) -> bool {
        if background || !matches!(status, Some(AgentStatus::Working | AgentStatus::Waiting)) {
            return false;
        }
        let Some(pty) = self.live.lock().get(id).map(|l| l.pty.clone()) else { return false };
        if crate::cv_action::menu_now(&pty.screen_text()).is_some() {
            return false;
        }
        if let Some(l) = self.live.lock().get_mut(id) {
            l.ask = None;
        }
        true
    }

    /// The app answered the dialog on a session's screen (`status_watch::ANSWERED`).
    pub(crate) fn watch_answered(&self, id: &Id) {
        if let Some(l) = self.live.lock().get_mut(id) {
            l.watch.answered(Instant::now());
        }
    }

    /// What the screen of a hooks-driven (Claude) session says its status should be, if not the
    /// one it has. Looks about once a second. See `status_watch`.
    fn screen_says(&self, id: &Id, s: &Session, pty: &Pty) -> Option<AgentStatus> {
        use crate::status_watch::{SUBAGENT_QUIET, correct};
        if !s.alive || matches!(s.status, AgentStatus::Starting | AgentStatus::Exited) {
            return None;
        }
        let now = Instant::now();
        if self.live.lock().get(id)?.watch.looked.is_some_and(|t| now.duration_since(t) < Duration::from_millis(900)) {
            return None;
        }
        // Read the screen without holding the lock on the live sessions.
        let screen = pty.screen_text();
        let shown = crate::status_watch::Shown {
            spinner: crate::cv_screen::spinner(&screen),
            busy: crate::cv_screen::busy_hint(&screen),
            print: crate::cv_screen::conversation_print(&screen),
            menu: crate::cv_action::menu_now(&screen).is_some(),
        };
        let mut live = self.live.lock();
        let l = live.get_mut(id)?;
        let look = l.watch.observe(now, shown, s.status);
        let background = l.subagents > 0 && l.last_hook.is_some_and(|t| t.elapsed() < SUBAGENT_QUIET);
        let in_status = Duration::from_millis(now_ms().saturating_sub(s.status_since).max(0) as u64);
        correct(s.status, in_status, look, background)
    }

    /// Status from agent hooks (see `profiles::CLAUDE_EVENTS` and the Codex `notify` call).
    pub fn on_hook(&self, sid: &Id, event: &str, payload: &Value) {
        tracing::debug!(%sid, event, "hook");
        let text = |k: &str| payload.get(k).and_then(Value::as_str).map(|s| s.chars().take(2000).collect::<String>());
        let engine_session = text("session_id").or_else(|| text("thread-id"));
        if let Some(p) = payload.get("transcript_path").and_then(Value::as_str) {
            self.cv_note_path(sid, p);
        }
        self.cv_hook(sid, event, payload);
        // Codex only reports the end of a turn: its "working" keeps coming from the output, so the
        // hooks do not take the status over (they did, and every turn after the first looked idle).
        let hooks_own = event != "codex-notify";
        let mark = |x: &mut Session| {
            if hooks_own {
                x.status_source = StatusSource::Hooks;
            }
            if let Some(e) = &engine_session {
                x.engine_session = Some(e.clone());
            }
        };
        if event == "statusline" {
            // Claude Code's statusline input: subscription limits and the live effort, nothing about the status.
            let limits = crate::usage::claude_limits(payload, now_ms());
            if !limits.is_empty() {
                self.set_limits("claude", limits);
            }
            self.cv_status(sid, payload);
            return;
        }
        let kind = text("notification_type").unwrap_or_default();
        let msg = text("message").unwrap_or_default();
        let (agent, call) = (text("agent_id"), text("tool_use_id"));
        let ask_step = |ask: &mut Option<crate::status_watch::Ask>| {
            crate::status_watch::ask_step(ask, event, &kind, &msg, agent.as_deref(), call.as_deref())
        };
        // Without a live session (none in practice) the hook alone decides.
        let mut step = ask_step(&mut None);
        let mut background = false;
        if event != "subagent-statusline"
            && let Some(l) = self.live.lock().get_mut(sid)
        {
            l.last_hook = Some(Instant::now());
            match event {
                "SubagentStart" => l.subagents += 1,
                "SubagentStop" => l.subagents = l.subagents.saturating_sub(1),
                "SessionStart" => l.subagents = 0,
                _ => {}
            }
            step = ask_step(&mut l.ask);
            background = l.subagents > 0;
        }
        let status = || self.read(|st| st.sessions.get(sid).map(|s| s.status));
        if event == "SubagentStop" && step == crate::status_watch::AskStep::Clear && status() == Some(AgentStatus::Waiting) {
            // The subagent that asked is gone: the session goes on without the answer.
            self.transition(sid, AgentStatus::Working, None, mark);
            return;
        }
        if event == "subagent-statusline" || event == "SubagentStart" || event == "SubagentStop" {
            // Subagents: the Claude view's task list only, not the session's status.
            return;
        }
        if step == crate::status_watch::AskStep::Holds && matches!(event, "PreToolUse" | "PostToolUse" | "PostToolUseFailure") {
            if status() == Some(AgentStatus::Waiting) {
                // Another thread works (or a parallel call ends) while the dialog is still open.
                self.update_session(sid, mark);
                return;
            }
            // The session left "needs you" some other way (the screen): that ask is over.
            if let Some(l) = self.live.lock().get_mut(sid) {
                l.ask = None;
            }
        }
        match event {
            "SessionStart" => {
                let cur = self.read(|st| st.sessions.get(sid).map(|s| s.status));
                let next = if cur == Some(AgentStatus::Starting) { AgentStatus::Idle } else { cur.unwrap_or(AgentStatus::Idle) };
                self.transition(sid, next, None, mark);
            }
            "UserPromptSubmit" => {
                let prompt = text("prompt");
                self.transition(sid, AgentStatus::Working, None, |x| {
                    mark(x);
                    if let Some(p) = prompt {
                        x.prompt = Some(p.chars().take(300).collect());
                    }
                });
            }
            "PreToolUse" | "PostToolUse" | "PostToolUseFailure" => self.transition(sid, AgentStatus::Working, None, mark),
            "PermissionRequest" => {
                let tool = text("tool_name").unwrap_or_else(|| "a tool".into());
                let ask = crate::ask::ask_text(&tool, &payload["tool_input"], text("cwd").as_deref());
                self.transition(sid, AgentStatus::Waiting, Some(ask), mark);
            }
            "Notification" => {
                // Permission prompts and elicitations need the user (`ask_step` said so); an
                // idle reminder never does.
                if step == crate::status_watch::AskStep::Opens {
                    // (Its request said more than "needs your permission", if it came first.)
                    let ask = self.read(|s| s.sessions.get(sid).and_then(|x| x.asks.clone())).or(Some(msg.clone()));
                    self.transition(sid, AgentStatus::Waiting, ask, mark);
                } else if kind == "idle_prompt" && self.idle_says_ready(sid, status(), background) {
                    // The CLI's input has waited for a prompt for a while (Claude Code: 60 s):
                    // a dialog that was answered or a turn ended with Esc left nothing open.
                    self.transition(sid, AgentStatus::Idle, None, mark);
                } else {
                    self.update_session(sid, mark);
                }
            }
            "Stop" | "codex-notify" => {
                let msg = text("last_assistant_message")
                    .or_else(|| text("last-assistant-message"))
                    .or_else(|| text("transcript_path").and_then(|p| last_assistant_text(Path::new(&p))));
                let summary = msg.as_deref().map(first_line);
                self.transition(sid, AgentStatus::Done, summary.clone(), |x| {
                    mark(x);
                    if msg.is_some() {
                        x.last_message = msg.clone();
                    }
                });
            }
            "StopFailure" => {
                // Claude also reports failed background requests after a turn already ended with
                // Stop; only a turn that is still running fails.
                let cur = self.read(|st| st.sessions.get(sid).map(|s| s.status));
                let failed = text("transcript_path").and_then(|p| turn_failed(Path::new(&p))).unwrap_or(true);
                if cur == Some(AgentStatus::Done) || !failed {
                    self.update_session(sid, mark);
                } else {
                    let msg = text("error").or_else(|| text("message"));
                    self.transition(sid, AgentStatus::Error, msg, mark);
                }
            }
            _ => self.update_session(sid, mark),
        }
    }

    pub fn refresh_catalog(&self) -> Vec<CatalogEntry> {
        let catalog = crate::catalog::detect(&self.env);
        // (The app asks whenever its window comes to the front: nothing new is said to nobody.)
        if self.read(|s| serde_json::to_value(&s.catalog).ok() != serde_json::to_value(&catalog).ok()) {
            self.emit(Event::CatalogSet { catalog: catalog.clone() });
        }
        catalog
    }

    pub fn shutdown(&self) {
        // The turns that are cut off here count, too.
        let cut: Vec<_> = self.live.lock().iter_mut().filter_map(|(id, l)| Some((id.clone(), l.working_since.take()?))).collect();
        for (id, since) in cut {
            self.book_busy(&id, Some(since));
        }
        // Save first, while sessions still count as running, then stop them.
        if let Err(e) = self.save_if_dirty() {
            tracing::error!("saving at the end: {e:#}");
        }
        self.closing.store(true, std::sync::atomic::Ordering::SeqCst);
        let live: Vec<Live> = self.live.lock().drain().map(|(_, l)| l).collect();
        std::thread::scope(|s| {
            for l in &live {
                s.spawn(|| l.pty.kill());
            }
        });
    }
}

/// How often a working agent's changing screen line alone (a CLI's spinner, its seconds and token
/// counters) may go out as a session update. The tick runs ~3×/s and such a line changes on
/// every tick: each update is a full session for every client, and the desktop re-rendered per
/// event (R20). Status changes are not held back; the latest line follows within this time.
const LINE_EVERY: Duration = Duration::from_millis(1500);

fn line_due(sent: Option<Instant>, now: Instant) -> bool {
    sent.is_none_or(|t| now.saturating_duration_since(t) >= LINE_EVERY)
}

/// What an agent without hooks asks on its screen (`cv_screen::agent_waits`).
fn agent_question(screen: &str) -> Option<CvPrompt> {
    crate::cv_action::menu_now(screen).filter(|p| crate::cv_screen::agent_waits(screen, p))
}

/// What a dialog asks, for the notice: its last line with a question mark, else the line right above
/// the options. (Without a box around the dialog, `title` starts with older output.)
fn question_line(title: &str) -> String {
    let lines: Vec<&str> = title.lines().map(str::trim).filter(|l| !l.is_empty() && !l.starts_with("```")).collect();
    let line = lines.iter().rev().find(|l| l.ends_with('?')).or(lines.last()).copied().unwrap_or("needs your answer");
    line.chars().take(200).collect()
}

/// Enter typed in the terminal counts as a prompt when the output is still going two seconds
/// later (an agent without hooks answering), not for the echo of an empty Enter. Only for a
/// short while after the key: later output has nothing to do with it.
fn typed_prompt(entered: Option<Instant>, last_output: Option<Instant>) -> bool {
    let Some(at) = entered else { return false };
    let ago = at.elapsed();
    ago >= Duration::from_secs(2) && ago < Duration::from_secs(20) && last_output.is_some_and(|t| t > at + Duration::from_millis(1500))
}

/// A program paints its screen again when its size changes (a shell its prompt): that is not work.
/// Only one that was quiet, though: whoever is writing goes on writing. And not one that has said
/// nothing yet: its first words end the start.
fn redraw_until(last_output: Option<Instant>, open: Option<Instant>, now: Instant) -> Option<Instant> {
    let quiet = last_output.is_some_and(|t| now.duration_since(t) > Duration::from_millis(1200));
    let still = open.is_some_and(|t| now < t);
    (quiet || still).then(|| now + Duration::from_millis(1000))
}

/// The last assistant text in a Claude Code transcript (JSONL), read from the end of the file.
/// The last 256 KB of a transcript, newest entry first.
fn transcript_tail(path: &Path) -> Option<Vec<Value>> {
    use std::io::{Read, Seek, SeekFrom};
    let mut f = std::fs::File::open(path).ok()?;
    let len = f.metadata().ok()?.len();
    let start = len.saturating_sub(256 * 1024);
    f.seek(SeekFrom::Start(start)).ok()?;
    // The cut may fall inside a character: that must not cost the whole tail.
    let mut raw = vec![];
    f.take(256 * 1024).read_to_end(&mut raw).ok()?;
    let buf = String::from_utf8_lossy(&raw);
    Some(buf.lines().rev().filter_map(|l| serde_json::from_str::<Value>(l).ok()).collect())
}

/// Whether the transcript's last answer is an API error. Claude also sends StopFailure for failed
/// side requests (titles, suggestions) while the turn itself goes on.
fn turn_failed(path: &Path) -> Option<bool> {
    let tail = transcript_tail(path)?;
    let last = tail.iter().find(|v| v.get("type").and_then(Value::as_str) == Some("assistant"))?;
    Some(last.get("isApiErrorMessage").and_then(Value::as_bool) == Some(true))
}

fn last_assistant_text(path: &Path) -> Option<String> {
    transcript_tail(path)?.into_iter().find_map(|v| {
        if v.get("type")?.as_str()? != "assistant" {
            return None;
        }
        let parts = v.pointer("/message/content")?.as_array()?;
        let text: Vec<&str> = parts
            .iter()
            .filter(|p| p.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|p| p.get("text")?.as_str())
            .collect();
        (!text.is_empty()).then(|| text.join("\n").chars().take(2000).collect())
    })
}

fn first_line(s: &str) -> String {
    s.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or("").chars().take(160).collect()
}

/// Applies an event to a state. Mirrored in TypeScript; keep both in sync.
pub fn apply(s: &mut State, ev: &Event) {
    match ev {
        Event::RemoteSet { remote } => s.remote = remote.clone(),
        Event::WorkspaceUpsert { workspace } => match s.workspaces.iter_mut().find(|w| w.id == workspace.id) {
            Some(w) => *w = workspace.clone(),
            None => s.workspaces.push(workspace.clone()),
        },
        Event::WorkspaceRemoved { id } => {
            s.workspaces.retain(|w| &w.id != id);
            s.layouts.remove(id);
            s.sessions.retain(|_, x| &x.workspace_id != id);
        }
        Event::LayoutSet { workspace_id, layout } => {
            s.layouts.insert(workspace_id.clone(), layout.clone());
        }
        Event::SessionUpsert { session } => {
            s.sessions.insert(session.id.clone(), session.clone());
        }
        Event::SessionRemoved { id } => {
            s.sessions.remove(id);
        }
        Event::ProfilesSet { profiles } => s.profiles = profiles.clone(),
        Event::McpSet { servers } => s.mcp = servers.clone(),
        Event::LimitsSet { limits } => s.limits = limits.clone(),
        Event::CatalogSet { catalog } => s.catalog = catalog.clone(),
        Event::SettingsSet { settings } => s.settings = settings.clone(),
        // Neural's state travels as a host notice: older clients ignore it (D64).
        Event::HostNotice { topic, data } if topic == "neural" => {
            if let Ok(n) = serde_json::from_value(data.clone()) {
                s.neural = n;
            }
        }
        // In the same way: what went wrong with what is kept for the person (`saved`).
        Event::HostNotice { topic, data } if topic == "trouble" => s.trouble = data.as_str().map(str::to_string),
        Event::Attention { .. } | Event::HostNotice { .. } => {}
        Event::OrchMessage { message } => {
            let msgs = &mut s.orchestrator.messages;
            match msgs.iter_mut().rev().find(|m| m.id == message.id) {
                Some(m) => *m = message.clone(),
                None => msgs.push(message.clone()),
            }
            crate::orch::trim(msgs);
        }
        Event::OrchStatus { ready, keys, busy } => {
            s.orchestrator.ready = *ready;
            s.orchestrator.keys = keys.clone();
            s.orchestrator.busy = *busy;
        }
        Event::OrchCleared => s.orchestrator.messages.clear(),
    }
}

/// `Leas-MacBook.local` → `Leas-MacBook`; at most 64 characters (what the relay accepts).
fn host_name(raw: &str) -> String {
    let name: String = raw.split('.').next().unwrap_or("").trim().chars().take(64).collect();
    if name.is_empty() { "Computer".into() } else { name }
}

fn host_id(paths: &Paths) -> Id {
    let p = paths.root.join("host_id");
    let id = uuid::Uuid::new_v4().to_string();
    match std::fs::read_to_string(&p) {
        Ok(s) if !s.trim().is_empty() => return s.trim().to_string(),
        // There, but not to be read right now: it stays what it is.
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => tracing::error!("host_id cannot be read: {e}"),
        _ => {
            let _ = write_private(&p, id.as_bytes());
        }
    }
    id
}

fn git_err(e: anyhow::Error) -> ApiError {
    err(ErrorCode::BadRequest, format!("{e:#}"))
}

/// Runs blocking work (git, file scans) off the async threads.
async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> std::result::Result<T, ApiError> + Send + 'static,
) -> std::result::Result<T, ApiError> {
    tokio::task::spawn_blocking(f).await.map_err(|e| err(ErrorCode::Internal, e.to_string()))?
}

/// Surely no folder (a disk that is not connected, a renamed project); not one that may not be looked at.
fn gone(folder: &Path) -> bool {
    match std::fs::metadata(folder) {
        Ok(m) => !m.is_dir(),
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    }
}

/// `Claude (Haiku)` → `claude-haiku`, for worktree folder and branch names.
fn slug(name: &str) -> String {
    let s: String = name.chars().map(|c| if c.is_ascii_alphanumeric() { c.to_ascii_lowercase() } else { '-' }).collect();
    let s = s.split('-').filter(|p| !p.is_empty()).collect::<Vec<_>>().join("-");
    if s.is_empty() { "agent".into() } else { s.chars().take(24).collect() }
}

/// A daemon core with its own empty home, for tests.
#[cfg(test)]
pub(crate) fn test_core() -> Arc<Core> {
    test_core_in(std::env::temp_dir().join(format!("na-core-test-{}-{}", std::process::id(), rand::random::<u32>())))
}

#[cfg(test)]
pub(crate) fn test_core_in(root: std::path::PathBuf) -> Arc<Core> {
    test_core_with(root, "/bin/sh")
}

#[cfg(test)]
pub(crate) fn test_core_with(root: std::path::PathBuf, shell: &str) -> Arc<Core> {
    // Its shells have a home of their own with empty startup files. Neither the developer's setup nor
    // a missing one plays a part (zsh asks its setup questions then, but not as root), and nothing is
    // written to the real one.
    let home = root.join("shell-home");
    std::fs::create_dir_all(home.join(".config/fish")).unwrap();
    // Without this folder fish builds its completions in the background, in every new home: 4.x looks
    // for it in the cache, 3.x in its data.
    for fish in [".cache/fish", ".local/share/fish"] {
        std::fs::create_dir_all(home.join(fish).join("generated_completions")).unwrap();
    }
    for file in [".profile", ".bash_profile", ".bashrc", ".zshenv", ".zprofile", ".zshrc", ".zlogin", ".config/fish/config.fish"] {
        std::fs::write(home.join(file), "").unwrap();
    }
    // Ubuntu's zsh sets up completion for everyone and asks whether to go on when others may write to
    // /usr/local/share, as on a GitHub runner.
    std::fs::write(home.join(".zshenv"), "skip_global_compinit=1\n").unwrap();
    let at = |dir: &str| home.join(dir).to_string_lossy().into_owned();
    let vars = [
        ("HOME", at("")),
        ("ZDOTDIR", at("")),
        ("XDG_CONFIG_HOME", at(".config")),
        ("XDG_DATA_HOME", at(".local/share")),
        ("XDG_STATE_HOME", at(".local/state")),
        ("XDG_CACHE_HOME", at(".cache")),
        ("HISTFILE", at(".history")),
    ];
    let vars = vars.into_iter().map(|(k, v)| (k.to_string(), v)).collect();
    let env = crate::env::LoginEnv { vars, shell: shell.into(), home: root.clone() };
    Core::load(crate::paths::Paths { root }, env)
}

#[cfg(test)]
mod tests {
    #[cfg(unix)]
    #[tokio::test]
    async fn a_program_that_ends_at_once_is_seen_to_end() {
        use serde_json::{from_value, json};
        let root = std::env::temp_dir().join(format!("na-core-test-{}-{}", std::process::id(), rand::random::<u32>()));
        let core = super::test_core_in(root.clone());
        let w = json!({ "id": "w", "name": "w", "path": root, "approved": true, "pinned": false, "order": 0, "created_at": 0 });
        core.emit(super::Event::WorkspaceUpsert { workspace: from_value(w).unwrap() });
        let p = json!({ "id": "p", "name": "p", "engine": "custom", "command": "/bin/ls", "args": ["--nope"], "env": {}, "icon": "x", "builtin": false });
        core.emit(super::Event::ProfilesSet { profiles: vec![from_value(p).unwrap()] });
        let ids: Vec<_> = (0..40)
            .map(|_| core.session_start(from_value(json!({ "workspace_id": "w", "profile_id": "p" })).unwrap()).unwrap().id)
            .collect();
        let running = || core.read(|s| ids.iter().filter(|i| s.sessions[*i].alive).count());
        for _ in 0..100 {
            if running() == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        }
        assert_eq!(running(), 0, "ended, and nobody noticed");
        std::fs::remove_dir_all(&root).ok();
    }

    /// A core with one workspace `w` and an agent `p` that runs `script` in it.
    #[cfg(unix)]
    fn with_agent(script: &str) -> (std::sync::Arc<super::Core>, std::path::PathBuf) {
        use serde_json::{from_value, json};
        let root = std::env::temp_dir().join(format!("na-core-test-{}-{}", std::process::id(), rand::random::<u32>()));
        let core = super::test_core_in(root.clone());
        let w = json!({ "id": "w", "name": "w", "path": root, "approved": true, "pinned": false, "order": 0, "created_at": 0 });
        core.emit(super::Event::WorkspaceUpsert { workspace: from_value(w).unwrap() });
        let p = json!({ "id": "p", "name": "p", "engine": "custom", "command": "/bin/sh", "args": ["-c", script], "env": {}, "icon": "x", "builtin": false });
        core.emit(super::Event::ProfilesSet { profiles: vec![from_value(p).unwrap()] });
        (core, root)
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn closing_one_agent_holds_up_no_other_and_its_time_counts() {
        use std::time::{Duration, Instant};
        // It takes no notice of being told to go: ending it takes a moment.
        let (core, root) = with_agent("trap '' HUP; while :; do sleep 1; done");
        let start = || core.session_start(serde_json::from_value(serde_json::json!({ "workspace_id": "w", "profile_id": "p" })).unwrap());
        let (a, b) = (start().unwrap().id, start().unwrap().id);
        core.transition(&a, super::AgentStatus::Working, None, |_| {});
        core.transition(&b, super::AgentStatus::Working, None, |_| {});
        tokio::time::sleep(Duration::from_millis(300)).await;
        let pid = core.pty(&a).unwrap().pid().unwrap() as i32;
        // (The quickest of a few: the computer may be busy.)
        let more = [start().unwrap().id, start().unwrap().id];
        let close = |id: &String| {
            let at = Instant::now();
            core.session_close(id);
            assert!(core.pty(&b).is_ok());
            at.elapsed()
        };
        let quickest = [&a, &more[0], &more[1]].into_iter().map(close).min().unwrap();
        assert!(quickest < Duration::from_millis(150), "{quickest:?}");
        let day = || core.busy_days().values().sum::<i64>();
        let first = day();
        assert!(first >= 300, "{first}");
        // It does end.
        for _ in 0..100 {
            if unsafe { libc::kill(pid, 0) } != 0 {
                break;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        assert_ne!(unsafe { libc::kill(pid, 0) }, 0, "still there");
        // What the last one did until the end of the service is saved with it.
        core.shutdown();
        assert!(day() >= first + 300 && core.read(|s| s.sessions[&b].busy_ms) >= 300);
        std::fs::remove_dir_all(&root).ok();
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn an_agent_does_not_start_where_its_folder_is_gone() {
        let (core, root) = with_agent("sleep 60");
        let cwd = root.join("disk");
        std::fs::create_dir_all(&cwd).unwrap();
        let start = serde_json::json!({ "workspace_id": "w", "profile_id": "p", "cwd": cwd });
        let s = core.session_start(serde_json::from_value(start).unwrap()).unwrap();
        std::fs::remove_dir(&cwd).unwrap();
        let e = core.spawn_into(s, None).unwrap_err();
        assert!(e.message.contains("is not there"), "{}", e.message);
        core.shutdown();
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn a_late_answer_overwrites_nothing() {
        use super::*;
        let core = test_core();
        let w = json!({ "id": "w", "name": "old", "path": "/w", "approved": true, "pinned": false, "order": 0, "created_at": 0 });
        core.emit(Event::WorkspaceUpsert { workspace: serde_json::from_value(w).unwrap() });
        let id = "w".to_string();
        let git = |changed: u64| serde_json::from_value(json!({ "branch": "main", "changed": changed, "ahead": 0, "behind": 0 })).ok();
        assert!(git(1).is_some());
        // `git status` was asked for this one; meanwhile it was renamed and closed to phones.
        let read = core.read(|s| s.workspaces[0].clone());
        core.update_workspace(&id, |w| (w.name, w.approved) = ("new".into(), false)).unwrap();
        core.set_git(&read, git(1));
        core.read(|s| {
            let w = &s.workspaces[0];
            assert!(w.git.is_some() && w.name == "new" && !w.approved);
        });
        // Another folder: the answer is not about it.
        core.update_workspace(&id, |w| (w.path, w.git) = ("/x".into(), None)).unwrap();
        core.set_git(&read, git(2));
        assert!(core.read(|s| s.workspaces[0].git.is_none()));
        // Removed: it stays removed.
        core.emit(Event::WorkspaceRemoved { id: id.clone() });
        core.set_git(&read, git(3));
        assert!(core.update_workspace(&id, |_| {}).is_none());
        assert!(core.read(|s| s.workspaces.is_empty()));
    }

    #[test]
    fn a_status_worked_out_from_an_older_one_does_not_count() {
        use super::*;
        let core = test_core();
        let s = json!({ "id": "a", "workspace_id": "w", "profile_id": "claude", "title": "a", "cwd": "/", "status": "waiting",
            "status_since": 0, "started_at": 0, "busy_ms": 0, "cols": 80, "rows": 24, "alive": true, "status_source": "hooks" });
        core.emit(Event::SessionUpsert { session: serde_json::from_value(s).unwrap() });
        let id = "a".to_string();
        core.transition_from(&id, Some(AgentStatus::Working), AgentStatus::Done, None, |_| {});
        assert_eq!(core.read(|s| s.sessions["a"].status), AgentStatus::Waiting);
        core.transition_from(&id, Some(AgentStatus::Waiting), AgentStatus::Working, None, |_| {});
        assert_eq!(core.read(|s| s.sessions["a"].status), AgentStatus::Working);
    }

    #[test]
    fn a_waiting_agent_carries_what_it_asks_and_nothing_else_does() {
        use na_protocol::AgentStatus::*;
        use serde_json::{from_value, json};
        let root = std::env::temp_dir().join(format!("na-asks-test-{}", rand::random::<u32>()));
        std::fs::create_dir_all(&root).unwrap();
        let env = crate::env::LoginEnv { vars: Default::default(), shell: "/bin/sh".into(), home: root.clone() };
        let core = super::Core::load(crate::paths::Paths { root: root.clone() }, env);
        let session = json!({ "id": "s", "workspace_id": "w", "profile_id": "p", "title": "", "cwd": "/", "status": "working", "status_source": "hooks",
            "status_since": 0, "started_at": 0, "busy_ms": 0, "cols": 80, "rows": 24, "alive": true });
        core.emit(super::Event::SessionUpsert { session: from_value(session).unwrap() });
        let id: super::Id = "s".into();
        let asks = || core.read(|s| s.sessions["s"].asks.clone());
        core.transition(&id, Waiting, Some("Wants to run: npm test".into()), |_| {});
        assert_eq!(asks().as_deref(), Some("Wants to run: npm test"));
        // Seen again without a word: still the same question. Another one takes its place.
        core.transition(&id, Waiting, None, |_| {});
        assert_eq!(asks().as_deref(), Some("Wants to run: npm test"));
        core.transition(&id, Waiting, Some("Wants its plan approved".into()), |_| {});
        assert_eq!(asks().as_deref(), Some("Wants its plan approved"));
        core.transition(&id, Working, None, |_| {});
        assert_eq!(asks(), None);
        std::fs::remove_dir_all(&root).ok();
    }

    #[test]
    fn the_notice_says_what_the_dialog_asks() {
        let t = "agent ready\nstep 8\n\nWould you like to run the following command?\n\n$ rm -rf build";
        assert_eq!(super::question_line(t), "Would you like to run the following command?");
        assert_eq!(super::question_line("Pick a model\n```\n"), "Pick a model");
        assert_eq!(super::question_line(""), "needs your answer");
    }

    #[test]
    fn a_new_size_is_not_work() {
        use std::time::{Duration, Instant};
        let start = Instant::now();
        let at = |ms: u64| start + Duration::from_millis(ms);
        // Quiet at its prompt: what it paints in the next second is not counted, also while the size goes on changing.
        let until = super::redraw_until(Some(at(0)), None, at(5000));
        assert_eq!(until, Some(at(6000)));
        assert_eq!(super::redraw_until(Some(at(0)), until, at(5500)), Some(at(6500)));
        // Writing just now, or nothing said yet: every word counts.
        assert_eq!(super::redraw_until(Some(at(4500)), None, at(5000)), None);
        assert_eq!(super::redraw_until(None, None, at(5000)), None);
    }

    #[test]
    fn a_changing_screen_line_goes_out_at_most_every_line_every() {
        use std::time::{Duration, Instant};
        let now = Instant::now();
        assert!(super::line_due(None, now));
        assert!(!super::line_due(Some(now), now + Duration::from_millis(400)));
        assert!(super::line_due(Some(now), now + super::LINE_EVERY));
    }

    #[test]
    fn host_names_fit_the_relay() {
        assert_eq!(super::host_name("Leas-MacBook.local"), "Leas-MacBook");
        assert_eq!(super::host_name(""), "Computer");
        assert_eq!(super::host_name(&"a".repeat(80)).len(), 64);
    }

    #[test]
    fn only_an_api_error_fails_a_turn() {
        let dir = std::env::temp_dir().join(format!("na-turn-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("t.jsonl");
        let ok = r#"{"type":"assistant","message":{"content":[{"type":"text","text":"hi"}]}}"#;
        let err = r#"{"type":"assistant","isApiErrorMessage":true,"message":{"content":[{"type":"text","text":"API Error"}]}}"#;
        std::fs::write(&path, format!("{ok}\n{{\"type\":\"system\"}}\n")).unwrap();
        assert_eq!(super::turn_failed(&path), Some(false));
        std::fs::write(&path, format!("{ok}\n{err}\n")).unwrap();
        assert_eq!(super::turn_failed(&path), Some(true));
        assert_eq!(super::turn_failed(&dir.join("missing")), None);
        // A long one, cut in the middle of a character.
        for pad in 0..3 {
            std::fs::write(&path, format!("{}{}\n{ok}\n", "x".repeat(pad), "\u{2500}".repeat(100_000))).unwrap();
            assert_eq!(super::turn_failed(&path), Some(false));
        }
        std::fs::remove_dir_all(&dir).ok();
    }
}
