//! Wire types shared by every NeuralAgent component.
//!
//! The daemon is the source of truth. Every client (desktop window, web remote, Android
//! shell, orchestrator) speaks the same messages: requests with ids, a state snapshot followed
//! by sequenced events, and terminal streams with sequence numbers. Locally they travel as
//! JSON over a WebSocket; remotely the same JSON is sealed in E2E envelopes by the relay
//! client. TypeScript types are generated from this file (`cargo test -p na-protocol`).

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use ts_rs::TS;

mod claude;
mod neural;
mod neuralcore;
pub use claude::*;
pub use neural::*;
pub use neuralcore::*;

pub const PROTOCOL_VERSION: u32 = 1;

/// What this daemon understands beyond the base protocol, sent in `HelloOk.features`. Clients send
/// newer messages and requests only to daemons that list them: over the relay an older daemon
/// closes the session on a message it cannot parse. Add a name with every new client message or
/// request a new web remote might send to an older computer.
pub const DAEMON_FEATURES: &[&str] = &[
    "call_warm",
    "files",
    "neural",
    "host_system",
    "cv_stop_task",
    "neural_cleanup",
    "reports_mine",
    "upload_pieces",
    "attention_by",
    "ask_guard",
    "typed_once",
];

/// Shelved features (D98): Neural's watcher does not run and are not advertised;
/// their code and their saved data stay. The app has the same switch (`packages/app/src/lib/archive.ts`).
/// To bring one back, take its name out here and there.
pub const ARCHIVED: &[&str] = &["neural"];

/// Is this feature shelved?
pub fn archived(feature: &str) -> bool {
    ARCHIVED.contains(&feature)
}

/// [`DAEMON_FEATURES`] as sent in `HelloOk`, without the shelved ones.
pub fn daemon_features() -> Vec<String> {
    DAEMON_FEATURES.iter().filter(|f| !archived(f)).map(|f| f.to_string()).collect()
}

pub type Id = String;
/// Milliseconds since the Unix epoch.
pub type Millis = i64;

// ───────────────────────────── envelope ─────────────────────────────

/// Client → daemon.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "t", rename_all = "snake_case")]
#[ts(export)]
pub enum ClientMsg {
    Hello {
        v: u32,
        client: ClientInfo,
    },
    Req {
        #[ts(type = "number")]
        id: u64,
        req: Request,
    },
    /// Subscribe to state. With `since` the daemon replays missed events if it still has
    /// them, otherwise it sends a fresh snapshot.
    Sub {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[ts(type = "number")]
        since: Option<u64>,
    },
    Ping {
        #[ts(type = "number")]
        at: Millis,
    },
    /// Starts a voice call with Neural on this connection (one call per computer: a new one
    /// ends the previous).
    CallStart,
    /// A call is likely soon (the Neural page is open): load the speech models now so the call
    /// starts at once. They unload again after some idle minutes. Feature `"call_warm"`.
    CallWarm,
    /// Microphone audio: base64 of 16-bit little-endian mono PCM at 16 kHz, captured with echo
    /// cancellation.
    CallAudio {
        d: String,
    },
    CallEnd,
    /// The desktop app announces (`on`) or withdraws itself as the host's UI: the daemon
    /// forwards `Request::HostUi` calls to it (voice settings, installing an update).
    HostUiRegister {
        on: bool,
    },
    /// The host UI's answer to a `HostCall`.
    HostUiReply {
        #[ts(type = "number")]
        call: u64,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        r: Option<Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        error: Option<String>,
    },
}

/// Daemon → client.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "t", rename_all = "snake_case")]
#[ts(export)]
pub enum ServerMsg {
    HelloOk {
        v: u32,
        daemon_version: String,
        host: HostInfo,
        /// [`DAEMON_FEATURES`]; absent from older daemons.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(as = "Option<Vec<String>>", optional)]
        features: Vec<String>,
        /// A new value with every start of the daemon: whatever ran in a terminal before is gone, so
        /// input meant for it must not be sent any more. Absent from older daemons.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        run: Option<String>,
    },
    Res {
        #[ts(type = "number")]
        id: u64,
        ok: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        r: Option<Value>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        err: Option<ApiError>,
    },
    Snapshot {
        #[ts(type = "number")]
        seq: u64,
        state: State,
    },
    Ev {
        #[ts(type = "number")]
        seq: u64,
        ev: Event,
    },
    /// Raw terminal output (base64) for an attached session, in order.
    Term {
        sid: Id,
        #[ts(type = "number")]
        seq: u64,
        d: String,
    },
    /// The client fell behind or the stream restarted: reset the terminal and write this.
    TermReset {
        sid: Id,
        snapshot: String,
        #[ts(type = "number")]
        seq: u64,
        cols: u16,
        rows: u16,
    },
    Pong {
        #[ts(type = "number")]
        at: Millis,
    },
    Call {
        ev: CallEvent,
    },
    /// Claude view: a change in the conversation of an attached Claude session.
    Cv {
        sid: Id,
        ev: CvEvent,
        /// Set for a subagent's transcript (attached with `agent`).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        agent: Option<String>,
    },
    /// To the host UI: do `op` and answer with `ClientMsg::HostUiReply`.
    HostCall {
        #[ts(type = "number")]
        call: u64,
        op: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        args: Option<Value>,
    },
}

/// What happens in a call, for the client that holds it.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "k", rename_all = "snake_case")]
#[ts(export)]
pub enum CallEvent {
    State {
        state: CallState,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        error: Option<String>,
    },
    /// What the user said (after each pause).
    Heard { text: String },
    /// A sentence Neural starts speaking (captions).
    Say { text: String },
    /// Speech: base64 of 16-bit little-endian mono PCM at `rate`. Play in order.
    Audio { d: String, rate: u32 },
    /// The user talked over Neural: stop playing and drop what is queued.
    Flush,
    /// End of the user's sentence → first sound back, and → first word of the real answer.
    Latency {
        #[ts(type = "number")]
        first_ms: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[ts(type = "number")]
        answer_ms: Option<u64>,
        filler: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum CallState {
    /// Loading the speech models.
    Connecting,
    Listening,
    Thinking,
    Speaking,
    Ended,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ClientInfo {
    pub kind: ClientKind,
    /// Human readable, e.g. "MacBook Pro" or "Pixel 9".
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub device_id: Option<Id>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ClientKind {
    Desktop,
    Web,
    Android,
    Orchestrator,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HostInfo {
    pub host_id: Id,
    pub name: String,
    pub os: String,
    pub home: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ApiError {
    pub code: ErrorCode,
    pub message: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum ErrorCode {
    BadRequest,
    NotFound,
    Conflict,
    Forbidden,
    /// The action needs the user's confirmation; an approval was created.
    NeedsApproval,
    Unavailable,
    Internal,
}

// ───────────────────────────── state ─────────────────────────────

/// Everything a client needs to render. Terminal contents are not part of it (attach).
#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct State {
    pub workspaces: Vec<Workspace>,
    pub layouts: BTreeMap<Id, WorkspaceLayout>,
    pub sessions: BTreeMap<Id, Session>,
    pub profiles: Vec<Profile>,
    pub catalog: Vec<CatalogEntry>,
    pub settings: Settings,
    /// MCP servers every agent gets (Claude Code, Codex, OpenCode).
    #[serde(default)]
    pub mcp: Vec<McpServer>,
    /// Subscription limits the CLIs last reported (Claude Code, Codex).
    #[serde(default)]
    pub limits: Vec<UsageLimit>,
    /// Remote access through the relay (account, connection, devices). Never holds secrets.
    #[serde(default)]
    pub remote: RemoteState,
    /// Neural, the orchestrator: conversation and whether it can answer.
    #[serde(default)]
    pub orchestrator: OrchState,
    /// Neural's tasks, memory, observations and confirmations (absent from older daemons).
    #[serde(default)]
    #[ts(as = "Option<NeuralState>", optional)]
    pub neural: NeuralState,
    /// Something went wrong with what the service keeps for the person (its saved state could not be
    /// read, or cannot be saved), in plain words: a short headline sentence, then the rest. Changes travel as a host notice of the
    /// topic `trouble`, which older clients ignore; older daemons never set it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub trouble: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct OrchState {
    /// A provider is set up (key stored, or a local model).
    pub ready: bool,
    /// Providers with a stored key.
    pub keys: Vec<LlmProvider>,
    /// Working on an answer.
    pub busy: bool,
    /// The conversation, oldest first (the most recent ones only).
    pub messages: Vec<OrchMessage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct OrchMessage {
    pub id: Id,
    pub role: OrchRole,
    pub text: String,
    #[ts(type = "number")]
    pub at: Millis,
    /// Action: failed (false) or done (true); answers: still streaming (None).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub ok: Option<bool>,
    /// Agent this is about (open it from the chat).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub session_id: Option<Id>,
    /// Neural said this on its own (a report, not an answer).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    #[ts(as = "Option<bool>", optional)]
    pub proactive: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum OrchRole {
    User,
    Assistant,
    /// Something Neural did ("Started Claude in Japan Map").
    Action,
    /// Something that happened (an agent finished) — Neural knows it too.
    Notice,
}

/// Connection to the relay, as the desktop sees it.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum RemoteStatus {
    /// Not signed in (remote is invite-only).
    #[default]
    SignedOut,
    /// Signed in, waiting for the admin's approval.
    Pending,
    Denied,
    Blocked,
    /// Approved, but switched off here ("Disconnect remote") or by the admin.
    Off,
    Connecting,
    Online,
    /// Approved and switched on, but the relay cannot be reached right now.
    Offline,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RemoteState {
    pub status: RemoteStatus,
    /// Relay base URL, e.g. `https://agent.neuralhub.dev`.
    pub relay: String,
    /// Switched off on this computer ("Disconnect remote"); the account stays signed in.
    #[serde(default)]
    pub paused: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub account: Option<RemoteAccount>,
    /// The account's devices (this computer included).
    #[serde(default)]
    pub devices: Vec<RemoteDevice>,
    /// This computer's key fingerprint (phones check it when pairing).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub fingerprint: Option<String>,
    /// Last problem worth showing (sign-in failed, relay unreachable, …).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RemoteAccount {
    pub email: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RemoteDevice {
    pub id: Id,
    pub name: String,
    /// `macos`, `windows`, `linux`, `android`, `ios` or `web`.
    pub platform: String,
    pub online: bool,
    /// Unix seconds.
    #[ts(type = "number")]
    pub last_seen: i64,
    /// This computer.
    pub this: bool,
}

/// Answer to `RemotePair`: what the QR code shows.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct RemotePairCode {
    /// Opens the web remote (or the app) and pairs; the code is in the URL fragment.
    pub url: String,
    pub expires_in: u32,
    /// The URL as a QR code (SVG, black on white so every camera reads it in any theme).
    pub svg: String,
}

/// Tokens of model calls. `input` excludes cached input; `cache_read` / `cache_write` are the
/// prompt-cache parts (Codex reports no cache writes).
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct TokenCounts {
    #[ts(type = "number")]
    pub input: u64,
    #[ts(type = "number")]
    pub output: u64,
    #[ts(type = "number")]
    pub cache_read: u64,
    #[ts(type = "number")]
    pub cache_write: u64,
}

/// What an agent's conversation used so far, from the CLI's transcript.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SessionUsage {
    pub tokens: TokenCounts,
    /// What it would cost at API prices (USD); missing when a model's price is unknown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cost_usd: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub model: Option<String>,
}

/// One subscription window, e.g. Claude's 5-hour limit or Codex's weekly limit.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UsageLimit {
    /// "claude" or "codex".
    pub engine: String,
    /// "5h", "7d", "7d_opus", ... (`window_minutes` says how long it is when known).
    pub window: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub window_minutes: Option<u32>,
    pub used_percent: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub resets_at: Option<Millis>,
    #[ts(type = "number")]
    pub updated_at: Millis,
}

/// Usage of one model on one day (local time) in one folder.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UsageRow {
    /// `YYYY-MM-DD`.
    pub day: String,
    pub engine: String,
    pub model: String,
    /// The workspace whose folder the conversation ran in, if any.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub workspace_id: Option<Id>,
    pub tokens: TokenCounts,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cost_usd: Option<f64>,
    /// Model calls.
    pub calls: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct UsageReport {
    pub rows: Vec<UsageRow>,
    /// Agent time per day (`YYYY-MM-DD` → ms working), from sessions run here.
    #[ts(type = "Record<string, number>")]
    pub busy_ms: BTreeMap<String, i64>,
}

/// An MCP server managed in one place. Values of environment variables and headers are kept by
/// the daemon only (they are often API keys); clients see their names.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct McpServer {
    /// Also the server's name inside the agents: letters, digits, `-` and `_`.
    pub id: Id,
    pub enabled: bool,
    pub transport: McpTransport,
    /// Names of the secret values (environment variables for `stdio`, headers for `http`).
    pub secrets: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum McpTransport {
    /// A local program the agent starts.
    Stdio { command: String, args: Vec<String> },
    /// A server reached over HTTP (streamable HTTP).
    Http { url: String },
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Workspace {
    pub id: Id,
    pub name: String,
    pub path: String,
    /// Orchestrator and phones may start/prompt/stop agents here without asking.
    pub approved: bool,
    pub pinned: bool,
    #[ts(type = "number")]
    pub order: i64,
    #[ts(type = "number")]
    pub created_at: Millis,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub git: Option<GitSummary>,
    /// The folder lives on another computer, reached over SSH (D87). `path` is then a path there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub ssh: Option<SshHost>,
}

/// A computer reached with the system `ssh` (so `~/.ssh/config`, keys and the agent all apply).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SshHost {
    /// Host name, address or an alias from `~/.ssh/config`.
    pub host: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub user: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub port: Option<u16>,
}

/// A host the user already has in `~/.ssh/config` (answer of `SshHosts`).
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct SshKnown {
    pub alias: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub hostname: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub user: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub port: Option<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GitSummary {
    pub branch: String,
    pub changed: u32,
    pub ahead: u32,
    pub behind: u32,
}

/// Files changed in a workspace (against HEAD) or in an agent's worktree (against where it began).
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GitChanges {
    pub branch: String,
    pub ahead: u32,
    pub behind: u32,
    pub files: Vec<GitFile>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GitFile {
    pub path: String,
    /// Old path of a renamed file.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub from: Option<String>,
    pub status: GitFileStatus,
    pub additions: u32,
    pub deletions: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum GitFileStatus {
    Modified,
    Added,
    Deleted,
    Renamed,
    Untracked,
    Conflicted,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct GitDiff {
    /// Unified diff text.
    pub text: String,
    /// Cut because it was too long.
    pub truncated: bool,
}

/// Tabs of a workspace, each a split tree of panes.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorkspaceLayout {
    pub tabs: Vec<Tab>,
    pub active_tab: Id,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Tab {
    pub id: Id,
    pub title: String,
    pub root: LayoutNode,
    pub focused: Id,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub zoomed: Option<Id>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "snake_case")]
#[ts(export)]
pub enum LayoutNode {
    Split {
        id: Id,
        dir: SplitDir,
        /// Fractions, sum = 1.
        sizes: Vec<f32>,
        children: Vec<LayoutNode>,
    },
    Pane {
        id: Id,
        content: PaneContent,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum SplitDir {
    /// Children side by side.
    Row,
    /// Children stacked.
    Column,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "kind", rename_all = "snake_case")]
#[ts(export)]
pub enum PaneContent {
    Empty,
    Terminal {
        session: Id,
    },
    Browser {
        url: String,
    },
    /// The files explorer (D67) at folder `path`, with `file` open in its viewer.
    Files {
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        file: Option<String>,
    },
}

/// A process in a PTY: an agent CLI or a plain shell.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Session {
    pub id: Id,
    pub workspace_id: Id,
    pub profile_id: Id,
    pub title: String,
    pub cwd: String,
    pub status: AgentStatus,
    #[ts(type = "number")]
    pub status_since: Millis,
    #[ts(type = "number")]
    pub started_at: Millis,
    /// Time spent in `working`, summed (ms).
    #[ts(type = "number")]
    pub busy_ms: i64,
    pub cols: u16,
    pub rows: u16,
    pub alive: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub exit_code: Option<i32>,
    /// The CLI's own conversation id, used for resume.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub engine_session: Option<String>,
    /// Last meaningful line of output (plain text).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub last_line: Option<String>,
    /// Last assistant message (from hooks/transcripts), shortened.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub last_message: Option<String>,
    /// While it waits: what it asks ("Wants to run: npm test"), for a list that does not follow its screen.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub asks: Option<String>,
    /// The first prompt, shortened; good for titles and the dashboard.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub prompt: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub worktree: Option<WorktreeInfo>,
    /// Last local web address it printed (a dev server), for the preview pane.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub preview_url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub usage: Option<SessionUsage>,
    /// Where the status comes from.
    pub status_source: StatusSource,
    /// What a restart of the service would end: the programs that run in a terminal, also in the
    /// background or stopped, and what an agent left running (a dev server). Absent: not known
    /// (over SSH, older daemons).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub running: Option<Vec<String>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum AgentStatus {
    Starting,
    Working,
    /// Needs the user: a permission prompt or a question.
    Waiting,
    /// Finished its turn; ready for the next prompt.
    Done,
    Error,
    /// Shell or agent without activity.
    Idle,
    Exited,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum StatusSource {
    Hooks,
    Output,
    Process,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorktreeInfo {
    pub path: String,
    pub branch: String,
    pub base: String,
    /// The branch it came from, and goes back into. None: made before this was kept, or from no branch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub from: Option<String>,
}

/// What is in an agent's own folder.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorktreeWork {
    pub branch: String,
    /// The branch a merge goes into. None: the project's folder is on no branch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub into: Option<String>,
    /// The branch it came from, when that is gone (`into` is the project's current one then).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub into_gone: Option<String>,
    /// Everything the agent changed since it left `into`, committed or not.
    pub files: u32,
    pub additions: u32,
    pub deletions: u32,
    /// Commits that are not in `into`.
    pub commits: u32,
    /// Files that are not committed.
    pub uncommitted: u32,
    pub only_here: WorktreeLoss,
    /// The folder was deleted by hand; its branch may still have commits.
    pub gone: bool,
    /// Why it cannot be merged now, in words.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub blocked: Option<String>,
    /// Another one as soon as its work changed (of files git ignores only their names count).
    pub mark: String,
}

/// What would be lost with a worktree: it is nowhere else.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorktreeLoss {
    /// Commits on no other branch, tag or remote.
    pub commits: u32,
    /// Changed or new files that are not committed.
    pub files: u32,
    /// Files git ignores (`.env`) that nothing makes again. Folders of programs (node_modules) do not count.
    pub ignored: Vec<String>,
    /// Repositories inside with work of their own.
    pub inside: Vec<String>,
}

/// A worktree NeuralAgent made that no agent uses any more.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorktreeLeft {
    pub workspace_id: Id,
    pub path: String,
    /// What its agent was called.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub title: Option<String>,
    /// When something last happened in it (Unix ms).
    #[ts(type = "number")]
    pub used_at: i64,
    /// None: git cannot read it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub work: Option<WorktreeWork>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct WorktreeSize {
    #[ts(type = "number")]
    pub bytes: u64,
    /// It is more than that: the counting stopped.
    pub more: bool,
}

/// How to launch something in a PTY. Built-ins come from the catalog; users add their own.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Profile {
    pub id: Id,
    pub name: String,
    /// Catalog engine id (`claude`, `codex`, …) or `shell` / `custom`.
    pub engine: String,
    pub command: String,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
    /// lucide icon name or an engine logo id.
    pub icon: String,
    pub builtin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CatalogEntry {
    pub id: String,
    pub name: String,
    pub vendor: String,
    pub command: String,
    pub installed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub version: Option<String>,
    /// Install command for this OS, shown before it runs.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub install: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub install_note: Option<String>,
    pub docs_url: String,
    pub hooks: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Settings {
    pub keep_awake: KeepAwake,
    /// Also while an agent waits for an answer that a phone could give (not with `keep_awake` off;
    /// limits: `awake.rs` of the daemon). Missing from old daemons, and then on.
    #[serde(default = "yes")]
    #[ts(as = "Option<bool>", optional)]
    pub awake_waiting: bool,
    pub resume_on_start: bool,
    pub theme: String,
    pub discord_presence: DiscordPresence,
    pub default_profile: Id,
    /// The model Neural (the orchestrator) uses. The key is kept separately (`LlmKeySet`).
    #[serde(default)]
    pub llm: LlmSettings,
    #[serde(default)]
    pub call: CallSettings,
    /// Phones and browsers may open files anywhere in the home folder, not only in workspaces (D67).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub remote_files_home: Option<bool>,
    /// What the Discord card shows when `discord_presence` is `custom` (D72). Missing from old daemons.
    #[serde(default)]
    #[ts(as = "Option<DiscordOptions>", optional)]
    pub discord: DiscordOptions,
    /// Send an anonymous usage ping once a day (Settings → Privacy, docs/notes/insights.md).
    /// Missing means on; `false` turns it off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub usage_stats: Option<bool>,
}

/// How Neural sounds in calls.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CallSettings {
    /// Speaker of the speech model (Supertonic has ten).
    pub voice: u32,
    /// 1.0 is normal.
    pub speed: f32,
}

impl Default for CallSettings {
    fn default() -> Self {
        Self { voice: 0, speed: 1.05 }
    }
}

/// A report as the user sees it before sending (`DiagnosticsPreview`).
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct Diagnostics {
    /// Pretty-printed JSON, exactly what would be sent.
    pub report: String,
    pub bytes: u32,
}

/// A sent problem report: quote the id when talking to support.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiagnosticsSent {
    pub id: String,
}

/// Bring your own key: which provider and models Neural talks to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LlmSettings {
    pub provider: LlmProvider,
    /// Empty: the provider's usual address.
    #[serde(default)]
    pub base_url: String,
    /// Chat model.
    pub model: String,
    /// Model for calls, where speed matters most; empty means the chat model.
    #[serde(default)]
    pub call_model: String,
}

impl Default for LlmSettings {
    fn default() -> Self {
        Self {
            provider: LlmProvider::Neuralhub,
            base_url: String::new(),
            model: "claude/claude-sonnet-5-5".into(),
            call_model: "claude/claude-haiku-5-5".into(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum LlmProvider {
    /// NeuralHub (OpenAI-compatible), the default.
    Neuralhub,
    Anthropic,
    /// Any OpenAI-compatible API (base URL + key).
    Openai,
    /// Local models, no key.
    Ollama,
}

fn yes() -> bool {
    true
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            keep_awake: KeepAwake::WhileWorking,
            awake_waiting: true,
            resume_on_start: true,
            theme: "ice".into(),
            discord_presence: DiscordPresence::General,
            default_profile: "claude".into(),
            llm: LlmSettings::default(),
            call: CallSettings::default(),
            remote_files_home: None,
            discord: DiscordOptions::default(),
            usage_stats: None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum KeepAwake {
    Off,
    WhileWorking,
    WhileWorkingOnPower,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum DiscordPresence {
    Off,
    General,
    Detailed,
    /// Numbers only (agents, tokens today, streak), never a name.
    Stats,
    /// `Settings.discord` decides.
    Custom,
}

/// One line of the Discord card (Settings → Discord, D72).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum DiscordStat {
    /// The line is left out.
    None,
    /// "Working with AI agents" / "An agent needs input".
    Activity,
    /// "3 agents · 2 working".
    Agents,
    /// "4 subagents running" (Claude Code).
    Subagents,
    /// "In website": only with `project_names`, else "In a project".
    Project,
    /// "Opus 5.5" (the model of the most recently active agent).
    Model,
    /// "Claude Code + Codex".
    Engine,
    /// Tokens of the running agents' conversations.
    TokensSession,
    /// Tokens of every Claude Code / Codex conversation today.
    TokensToday,
    /// Today's use at API prices.
    CostToday,
    /// Time agents spent working today.
    AgentTime,
    /// Days in a row with agents at work.
    Streak,
    /// Files changed in the workspace of the most recent agent.
    Files,
}

/// The parts of the Discord card (D72). Discord shows two text lines (`details`, `state`), a tooltip
/// on the big image (`hover`), an elapsed timer, a party size after the second line and a button.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(default)]
#[ts(export)]
pub struct DiscordOptions {
    pub details: DiscordStat,
    pub state: DiscordStat,
    pub hover: DiscordStat,
    /// "(2 of 5)": agents working of agents running.
    pub party: bool,
    pub timer: bool,
    pub button: bool,
    /// Workspace names may appear at all (off: "a project").
    pub project_names: bool,
}

impl Default for DiscordOptions {
    fn default() -> Self {
        Self {
            details: DiscordStat::Agents,
            state: DiscordStat::TokensToday,
            hover: DiscordStat::Model,
            party: false,
            timer: true,
            button: true,
            project_names: false,
        }
    }
}

/// A Discord activity as the card shows it (`discord_preview`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiscordCard {
    pub details: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub state: Option<String>,
    /// Tooltip of the big image.
    pub large_text: String,
    /// The small badge: `working`, `waiting` or `idle`, and its tooltip.
    pub badge: String,
    pub small_text: String,
    /// Unix seconds the elapsed timer counts from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub start: Option<i64>,
    /// `[working, running]`, shown as "(2 of 5)".
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub party: Option<[u32; 2]>,
    /// Button labels.
    #[serde(default)]
    pub buttons: Vec<String>,
}

/// Answer of `discord_preview`: what Discord shows and would show.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct DiscordPreview {
    /// The card for the asked (or saved) settings; `None` when presence is off.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub card: Option<DiscordCard>,
    /// No agent runs: `card` is an example with two made-up agents (Discord shows nothing now).
    pub sample: bool,
    /// The Discord app on the computer is connected.
    pub connected: bool,
    /// What Discord shows right now (last update sent).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub shown: Option<DiscordCard>,
    /// When the next update may go out (ms from now; Discord allows one every 15 s).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub next_in_ms: Option<u64>,
}

// ───────────────────────────── events ─────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "e", rename_all = "snake_case")]
#[ts(export)]
// Events are built, sent and dropped right away; boxing the big ones buys nothing.
#[allow(clippy::large_enum_variant)]
pub enum Event {
    WorkspaceUpsert {
        workspace: Workspace,
    },
    WorkspaceRemoved {
        id: Id,
    },
    LayoutSet {
        workspace_id: Id,
        layout: WorkspaceLayout,
    },
    SessionUpsert {
        session: Session,
    },
    SessionRemoved {
        id: Id,
    },
    ProfilesSet {
        profiles: Vec<Profile>,
    },
    McpSet {
        servers: Vec<McpServer>,
    },
    LimitsSet {
        limits: Vec<UsageLimit>,
    },
    RemoteSet {
        remote: RemoteState,
    },
    CatalogSet {
        catalog: Vec<CatalogEntry>,
    },
    SettingsSet {
        settings: Settings,
    },
    /// A message was added to Neural's conversation, or one that is streaming grew.
    OrchMessage {
        message: OrchMessage,
    },
    OrchStatus {
        ready: bool,
        keys: Vec<LlmProvider>,
        busy: bool,
    },
    OrchCleared,
    /// Something the user should notice (agent done / needs input / error).
    Attention {
        session_id: Id,
        kind: AttentionKind,
        text: String,
        /// Who drove the agent's current turn (sent the prompt or answer, or started it): the
        /// remote device's relay id. `None`: this computer (desktop app, Neural).
        /// Phones notify only for their own turns unless set otherwise (R24, feature "attention_by").
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        by: Option<String>,
    },
    /// Live information about the host that is not part of the state (voice model
    /// downloads, update progress, voice activity). Topics: `models`, `voice`, `update`, and
    /// `neural` and `trouble`, which replace that part of the state.
    HostNotice {
        topic: String,
        #[ts(type = "unknown")]
        data: Value,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum AttentionKind {
    Done,
    Waiting,
    Error,
}

// ───────────────────────────── requests ─────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(tag = "m", content = "p", rename_all = "snake_case")]
#[ts(export)]
pub enum Request {
    // workspaces
    WorkspaceAdd {
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        name: Option<String>,
        /// The folder is on this computer (see `SshHost`); `path` may be `~` or empty for its home.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        ssh: Option<SshHost>,
        /// Add without looking at the folder first (a host that needs a password cannot be checked).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        unchecked: Option<bool>,
    },
    WorkspaceUpdate {
        id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        name: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        approved: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        pinned: Option<bool>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[ts(type = "number")]
        order: Option<i64>,
        /// Switch the workspace to another folder (on the same computer).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        path: Option<String>,
    },
    WorkspaceRemove {
        id: Id,
    },
    // layout
    LayoutSet {
        workspace_id: Id,
        layout: WorkspaceLayout,
    },
    // sessions
    SessionStart(StartSession),
    SessionStop {
        id: Id,
    },
    SessionClose {
        id: Id,
    },
    SessionRestart {
        id: Id,
    },
    SessionRename {
        id: Id,
        title: String,
    },
    /// The user looked at this agent: a finished one ("done") becomes "idle", so "done" means
    /// "finished and not looked at yet" on every device. Nothing else changes.
    SessionSeen {
        id: Id,
    },
    /// Type a prompt into an agent and press Enter.
    SessionPrompt {
        id: Id,
        text: String,
    },
    // terminals
    TermAttach {
        sid: Id,
    },
    TermDetach {
        sid: Id,
    },
    /// Keys and text for a terminal. Everything from one client arrives in the order it was sent.
    /// `typist` + `n` (feature `typed_once`): a random name per client and a number that grows with
    /// everything it types, so input sent again after a lost connection is taken only once.
    TermWrite {
        sid: Id,
        data: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        typist: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        n: Option<u64>,
    },
    // Claude view (the structured conversation of a Claude Code session)
    /// Start streaming the conversation → `CvAttachResult`, then `ServerMsg::Cv` events.
    CvAttach {
        sid: Id,
        /// A subagent's own transcript (`CvTask.id` / `CvToolMeta.agent_id`) instead of the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        agent: Option<String>,
        /// Newer event kinds this client handles (`"tasks"`). Old clients send none and get only
        /// `upsert`/`reset`/`meta`/`prompt`.
        #[serde(default, skip_serializing_if = "Vec::is_empty")]
        #[ts(as = "Option<Vec<String>>", optional)]
        features: Vec<String>,
    },
    CvDetach {
        sid: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        agent: Option<String>,
    },
    /// Messages before position `before` → `CvHistoryResult`.
    CvHistory {
        sid: Id,
        #[ts(type = "number")]
        before: u64,
        /// A subagent's own transcript (`CvTask.id` / `CvToolMeta.agent_id`) instead of the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        agent: Option<String>,
    },
    /// The bytes of an image in the transcript (`CvImage.id`) → `CvImageData`. `max`: longest
    /// edge wanted (remote clients ask for less); big pictures are scaled down and re-encoded.
    CvImage {
        sid: Id,
        id: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        max: Option<u32>,
        /// A subagent's own transcript (`CvTask.id` / `CvToolMeta.agent_id`) instead of the main one.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        agent: Option<String>,
    },
    /// Make the CLI do something (mode, answer a prompt or question, background, rewind, …): the
    /// daemon types the keys → `null`.
    CvAction {
        sid: Id,
        action: CvAction,
    },
    /// The end of a background task's output file (`CvTask.output_file`) → `CvTextResult`.
    CvTaskOutput {
        sid: Id,
        task: String,
        /// Bytes from the end (default 64 KiB, at most 1 MiB).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        max: Option<u32>,
    },
    /// A text file the conversation named (plan file, saved full output) → `CvTextResult`.
    CvFile {
        sid: Id,
        path: String,
    },
    /// Slash commands the session can run now (built-ins, custom commands, skills) → `Vec<CvCommand>`.
    CvCommands {
        sid: Id,
    },
    /// Files under the session's folder matching `query` (for `@`) → `Vec<String>` (relative paths).
    CvFiles {
        sid: Id,
        query: String,
    },
    /// Stores a file (an image) on the host for this session → `UploadResult`. With `id` (feature
    /// `upload_pieces`) it is one piece (base64, at most 1 MiB) of a bigger file, up to 1 GiB:
    /// pieces of one upload share `id` and arrive in order; until the last one `path` is empty.
    Upload {
        sid: Id,
        name: String,
        /// Base64.
        data: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        id: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        offset: Option<u64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        last: Option<bool>,
        /// The whole file's size, so a full disk is refused before the first piece lands.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        size: Option<u64>,
    },
    /// A chat's upload in pieces was stopped or failed: its unfinished part goes (feature `upload_pieces`).
    UploadCancel {
        sid: Id,
        id: String,
    },
    /// Speech to text on the host: base64 of 16-bit little-endian mono PCM at 16 kHz → `TranscribeResult`.
    Transcribe {
        audio: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        lang: Option<String>,
    },
    TermResize {
        sid: Id,
        cols: u16,
        rows: u16,
    },
    // profiles / catalog
    ProfileSave {
        profile: Profile,
    },
    ProfileDelete {
        id: Id,
    },
    CatalogRefresh,
    // settings
    SettingsSet {
        settings: Settings,
    },
    // filesystem (read-only browsing, for picking folders)
    FsList {
        path: String,
        /// Browse that computer instead (needs a working key login; D87).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        ssh: Option<SshHost>,
    },
    /// Starting points for the folder browser → `FsRoots`.
    FsRoots {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        ssh: Option<SshHost>,
    },
    /// Creates `name` inside `path` (one level, no slashes) → `FsEntry`.
    FsMkdir {
        path: String,
        name: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        ssh: Option<SshHost>,
    },
    /// The hosts in `~/.ssh/config` → `Vec<SshKnown>`.
    SshHosts,
    // files explorer (D67): only inside workspace folders (and the home folder where allowed)
    /// One folder's entries with git badges → `FileListing`.
    FileList {
        path: String,
        /// Also names that start with a dot.
        #[serde(default)]
        hidden: bool,
    },
    /// Up to `len` bytes (default 512 KiB, at most 1 MiB) of a file from `offset` → `FileChunk`.
    /// Larger files are read in several requests (a relay frame must stay small).
    FileRead {
        path: String,
        #[serde(default)]
        #[ts(type = "number")]
        offset: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        len: Option<u32>,
    },
    /// Replaces a text file (at most 4 MiB). `mtime` from the read: refused with `conflict` when the
    /// file changed since → `FileEntry`.
    FileSave {
        path: String,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        mtime: Option<u64>,
    },
    /// One piece (base64, at most 1 MiB) of a file uploaded into the folder `dir`. Pieces of one
    /// upload share `id` and arrive in order; the last one makes the file → `FileUploadResult`.
    FileUpload {
        dir: String,
        name: String,
        id: String,
        #[ts(type = "number")]
        offset: u64,
        data: String,
        last: bool,
        /// The whole file's size, so a full disk is refused before the first piece lands.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional, type = "number")]
        size: Option<u64>,
    },
    /// A `FileUpload` into `dir` was stopped or failed: its unfinished part goes (feature `upload_pieces`).
    FileUploadCancel {
        dir: String,
        id: String,
    },
    /// Files and folders under `path` whose name contains `query` (at most 200) → `Vec<FileEntry>`.
    FileSearch {
        path: String,
        query: String,
        #[serde(default)]
        hidden: bool,
    },
    // git: a workspace, or with `session_id` that agent's worktree
    GitChanges {
        workspace_id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        session_id: Option<Id>,
    },
    GitDiff {
        workspace_id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        session_id: Option<Id>,
        /// One file, or everything.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        path: Option<String>,
    },
    /// Commit what the agent changed in its worktree, merge its branch into the workspace's
    /// branch, remove the worktree and close the session. Returns a short message.
    WorktreeMerge {
        session_id: Id,
    },
    /// Stop the agent and throw its worktree and branch away. `seen`: only if it still has this
    /// `WorktreeWork::mark` (what the person was told would be lost).
    WorktreeDiscard {
        session_id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        seen: Option<String>,
    },
    /// What is in an agent's own folder → `WorktreeWork`.
    WorktreeWork {
        session_id: Id,
    },
    /// The worktrees NeuralAgent made that no agent uses any more → `Vec<WorktreeLeft>`.
    WorktreesLeft,
    /// The room one of them takes on the disk → `WorktreeSize`.
    WorktreeLeftSize {
        path: String,
    },
    /// Merge one of them and remove it. Returns a short message.
    WorktreeLeftMerge {
        path: String,
    },
    /// Throw one of them away, if it still has the mark that was seen.
    WorktreeLeftDiscard {
        path: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        seen: Option<String>,
    },
    /// Remove those of `paths` in which nothing at all would be lost → how many.
    WorktreesLeftClear {
        paths: Vec<String>,
    },
    // MCP servers. `values` sets secret values by name (others are kept; names no longer in
    // `server.secrets` are dropped).
    McpSave {
        server: McpServer,
        #[serde(default)]
        values: BTreeMap<String, String>,
    },
    McpDelete {
        id: Id,
    },
    /// Copy the servers configured in Claude Code (`~/.claude.json`) and Codex
    /// (`~/.codex/config.toml`) that are not here yet. Returns how many were added.
    McpImport,
    /// Token use and cost of Claude Code and Codex conversations of the last `days` days
    /// (1 = today). Returns `UsageReport`.
    UsageReport {
        days: u32,
    },
    /// The Discord card for these settings (the saved ones when left out) → `DiscordPreview`.
    DiscordPreview {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        presence: Option<DiscordPresence>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        options: Option<DiscordOptions>,
    },
    /// What a problem report would contain, as pretty JSON for the user to read → `Diagnostics`.
    /// `usage: true` shows the anonymous usage ping instead.
    DiagnosticsPreview {
        #[serde(default)]
        include_logs: bool,
        #[serde(default)]
        include_prompts: bool,
        #[serde(default)]
        usage: bool,
    },
    /// Sends a problem report to the NeuralAgent team (the relay) → `DiagnosticsSent`.
    DiagnosticsSend {
        summary: String,
        #[serde(default)]
        details: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        contact: Option<String>,
        #[serde(default)]
        include_logs: bool,
        #[serde(default)]
        include_prompts: bool,
    },
    // remote access (desktop only)
    /// Starts a sign-in in the system browser; returns the URL to open. `message` is the
    /// optional "Why do you want access?" for a new request.
    RemoteSignIn {
        provider: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        message: Option<String>,
    },
    RemoteSignOut,
    /// Signs out every device of the account (this one too).
    RemoteSignOutEverywhere,
    /// "Disconnect remote": `false` closes the relay connection at once and keeps it closed.
    RemoteEnable {
        enabled: bool,
    },
    /// "Add phone": a one-time code (2 minutes, this account only). Returns `RemotePairCode`.
    RemotePair,
    RemoteRevoke {
        device_id: Id,
    },
    // Neural, the orchestrator
    /// Say something to Neural; the answer arrives as `orch_message` events.
    OrchSend {
        text: String,
    },
    /// Stop the answer in progress.
    OrchStop,
    /// Start a new conversation.
    OrchClear,
    /// Store (or with `None` remove) the key for a provider. Desktop only.
    LlmKeySet {
        provider: LlmProvider,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        key: Option<String>,
    },
    /// Check the current provider settings with a tiny request. Returns `LlmCheck`.
    LlmTest,
    /// A short sample of a voice → `CallPreviewAudio`.
    CallPreview {
        voice: u32,
        speed: f32,
        /// `de` or `en`.
        lang: String,
    },
    // the host itself (settings and updates from any of the account's devices)
    /// Voice models of this computer → `Vec<ModelInfo>`; progress arrives as `HostNotice("models")`.
    HostModels,
    HostModelDownload {
        id: String,
    },
    HostModelDelete {
        id: String,
    },
    /// Is a newer app version available? Works without the desktop app → `HostUpdate`.
    HostUpdateCheck,
    /// How the host runs (uptime, who keeps the service alive, permissions the service sees)
    /// → `HostSystem`. Feature `host_system`.
    HostSystem,
    /// Restart the service with the newest installed version; running agents stop and resume
    /// if `resume_on_start` is on. Only when `HostSystem.can_restart`. Feature `host_system`.
    HostRestart,
    /// Asks the desktop app on the host to do something (`voice.status`, `voice.set`,
    /// `voice.learn`, `update.install`); fails when the app is closed.
    HostUi {
        op: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        #[ts(type = "unknown")]
        args: Option<Value>,
    },
    /// The desktop app reports live information (forwarded to every client as `HostNotice`).
    HostNotice {
        topic: String,
        #[ts(type = "unknown")]
        data: Value,
    },
    /// The problem reports this device sent, with their status (feature "reports_mine").
    ReportsMine,
    /// Ask the user's NeuralCore (optional; feature "neuralcore", only where a Core is configured).
    CoreQuery {
        op: CoreOp,
    },
    // Neural's own state (D61-D64)
    /// How much Neural speaks on its own.
    NeuralMode {
        mode: NeuralMode,
    },
    /// The user changes a task: a new status, or `remove` to drop it.
    NeuralTaskEdit {
        id: Id,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        status: Option<NeuralTaskStatus>,
        #[serde(default)]
        remove: bool,
    },
    NeuralNoteAdd {
        text: String,
    },
    NeuralNoteRemove {
        id: Id,
    },
    /// Allow or deny an action Neural asked about (`NeuralPending`).
    NeuralConfirm {
        id: Id,
        allow: bool,
    },
    /// What phones, browsers and the orchestrator did here, newest first.
    AuditList {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        limit: Option<u32>,
    },
    // past agent conversations (Claude Code, Codex) on this computer, newest first
    HistorySearch {
        query: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        limit: Option<u32>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct StartSession {
    pub workspace_id: Id,
    pub profile_id: Id,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub prompt: Option<String>,
    /// Pane that should show the new session; created if missing.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub pane_id: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cols: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub rows: Option<u16>,
    /// Continue a previous CLI conversation.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub resume: Option<String>,
    /// Folder inside the workspace to run in (default: the workspace folder). CLIs keep their
    /// conversations per folder, so resuming needs the original one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub cwd: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub worktree: Option<bool>,
}

// ───────────────────────────── responses ─────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct ModelInfo {
    pub id: String,
    pub name: String,
    pub purpose: String,
    #[ts(type = "number")]
    pub size: u64,
    pub installed: bool,
    /// 0..1 while downloading.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub progress: Option<f32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub error: Option<String>,
}

/// Answer of `HostUpdateCheck`.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HostUpdate {
    /// The newer version, if there is one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub available: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub notes: Option<String>,
    /// The version of the installed app (the service's if the app is closed).
    pub current: String,
    /// The running service (older than the app until no agent is working after an update).
    pub service: String,
    /// The desktop app is open, so it can install.
    pub app_running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct CallPreviewAudio {
    /// Base64 of 16-bit little-endian mono PCM.
    pub d: String,
    pub rate: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AttachResult {
    /// ANSI that reproduces scrollback + screen + modes.
    pub snapshot: String,
    #[ts(type = "number")]
    pub seq: u64,
    pub cols: u16,
    pub rows: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HistoryEntry {
    /// Catalog id of the CLI ("claude", "codex"); resume with `StartSession.resume = id`.
    pub engine: Id,
    pub id: String,
    pub cwd: String,
    pub title: String,
    /// The prompt that matched the query, shortened around the match.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub snippet: Option<String>,
    pub prompts: u32,
    #[ts(type = "number")]
    pub updated_at: Millis,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct LlmCheck {
    pub ok: bool,
    pub model: String,
    /// Time to the first token.
    #[ts(type = "number")]
    pub ms: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub error: Option<String>,
}

/// One action of a phone, browser or the orchestrator on this computer.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct AuditEntry {
    #[ts(type = "number")]
    pub at: Millis,
    pub client: ClientKind,
    /// Device name ("Pixel 9", "NeuralAgent for Android").
    pub device: String,
    /// Request method, e.g. `session_start`.
    pub action: String,
    /// Agent ("Japan Map — Claude"), workspace or path it was about.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub target: Option<String>,
    pub ok: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub error: Option<String>,
}

/// Answer of `FsRoots`: where the folder browser starts.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FsRoots {
    pub home: String,
    /// Usual project folders that exist (Projects, Developer, Code, …), then Documents/Desktop.
    pub projects: Vec<FsEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub dir: bool,
    pub git: bool,
    /// macOS would first ask on the computer's screen before this folder can be read (no Full
    /// Disk Access yet): shown locked, never opened from here.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub needs_fda: Option<bool>,
}

/// One file or folder in the files explorer.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub dir: bool,
    #[ts(type = "number")]
    pub size: u64,
    /// Last change, ms since the epoch (0 when unknown).
    #[ts(type = "number")]
    pub mtime: u64,
    /// A symbolic link (`path` is the link; opening it follows it, if it stays inside).
    #[serde(default)]
    pub link: bool,
    /// Git state of the file, or for a folder the most important one inside it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub git: Option<GitFileStatus>,
    /// macOS asks for permission before an app reads this folder (Desktop, Documents, Downloads).
    #[serde(default)]
    pub protected: bool,
}

/// Answer of `FileList`.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FileListing {
    pub path: String,
    /// The allowed folder this one is in (a workspace or the home folder) and its name.
    pub root: String,
    pub root_name: String,
    pub entries: Vec<FileEntry>,
    /// This client may save and upload here.
    pub writable: bool,
    /// Only the first entries (a huge folder).
    #[serde(default)]
    pub truncated: bool,
}

/// Answer of `FileRead`: one piece of a file.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FileChunk {
    pub path: String,
    pub name: String,
    #[ts(type = "number")]
    pub size: u64,
    #[ts(type = "number")]
    pub mtime: u64,
    #[ts(type = "number")]
    pub offset: u64,
    /// Base64.
    pub data: String,
    /// The piece reaches the end of the file.
    pub eof: bool,
    /// Guessed from the name and the first bytes (`text/plain`, `image/png`, `application/pdf`, …).
    pub mime: String,
    /// The start of the file looks like text (no NUL bytes, valid UTF-8).
    pub text: bool,
    pub writable: bool,
}

/// Answer of `FileUpload`.
#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct FileUploadResult {
    /// Bytes stored so far.
    #[ts(type = "number")]
    pub received: u64,
    /// The finished file (after the last piece; its name may differ when one existed).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub entry: Option<FileEntry>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn request_wire_format_is_stable() {
        let r = Request::TermWrite { sid: "s1".into(), data: "ls\r".into(), typist: None, n: None };
        let v = serde_json::to_value(&r).unwrap();
        assert_eq!(v, serde_json::json!({"m":"term_write","p":{"sid":"s1","data":"ls\r"}}));
        let back: Request = serde_json::from_value(v).unwrap();
        assert!(matches!(back, Request::TermWrite { .. }));
    }

    #[test]
    fn client_msg_round_trip() {
        let m = ClientMsg::Req { id: 3, req: Request::CatalogRefresh };
        let s = serde_json::to_string(&m).unwrap();
        assert_eq!(s, r#"{"t":"req","id":3,"req":{"m":"catalog_refresh"}}"#);
    }
}

/// Answer of `HostSystem` (Settings → System, D58-D60): how the service runs on this computer.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
pub struct HostSystem {
    /// When this service process started.
    #[ts(type = "number")]
    pub started_at: Millis,
    /// When the computer booted, where the OS says so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub booted_at: Option<Millis>,
    /// What keeps the service running: `boot` (starts with the computer), `login` (starts when
    /// you log in) or `app` (started by the app). None: started without the host (older app).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub host_mode: Option<String>,
    /// When that host started; it starts the service again if it stops.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub host_since: Option<Millis>,
    /// How often the host had to start the service again after it stopped unexpectedly.
    #[serde(default)]
    pub restarts: u32,
    /// Runs before anyone logged in on the computer (no keychain, no microphone yet).
    #[serde(default)]
    pub before_login: bool,
    /// `HostRestart` works (the host starts the service again).
    #[serde(default)]
    pub can_restart: bool,
    /// macOS: agents may read every folder without a dialog. None: not macOS.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub full_disk_access: Option<bool>,
    /// Problems in plain words, most important first.
    #[serde(default)]
    pub warnings: Vec<String>,
}
