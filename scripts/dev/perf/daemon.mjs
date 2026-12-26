// A synthetic daemon for performance runs: it speaks the client protocol (packages/protocol) over a
// real WebSocket and serves the built desktop UI, but its agents are made up, so an app that has
// been "open for a week" exists after a few seconds. No CLI, no PTY, no files, no real data.
//
// It behaves like neuralagentd where that matters for cost: `cv_attach` answers with the last 120
// messages, live messages go only to attached clients, an assistant message arrives block by block
// (an upsert of the same id), results are clipped at 12 000 characters, history comes in pages.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

/** Messages per attach / history page (`PAGE` in crates/na-daemon/src/claude_view.rs). */
const PAGE = 120;
/** Time zero of the made-up conversations, so two runs show the same thing. */
const T0 = Date.now() - 36 * 3600_000;

// ───────────── conversations ─────────────

const WORDS = "the daemon reads each new line of the file and sends it to every client that is attached so a pane shows what the agent does while it works and the list stays short".split(" ");
/** A small deterministic random (same content on every run). */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const words = (r, n) => Array.from({ length: n }, () => WORDS[(r() * WORDS.length) | 0]).join(" ");
const lines = (r, n) => Array.from({ length: n }, (_, i) => `${String(i + 1).padStart(5)}  ${"  ".repeat((r() * 4) | 0)}const ${WORDS[(r() * WORDS.length) | 0]}${i} = ${words(r, 3 + ((r() * 6) | 0))};`).join("\n");

function answer(r, k) {
  if (k % 5 === 0) return `## ${words(r, 4)}\n\n${words(r, 40)}\n\n- **${words(r, 2)}**: ${words(r, 12)}\n- \`${words(r, 1)}.ts\`: ${words(r, 14)}\n- ${words(r, 10)}\n\n\`\`\`ts\n${lines(r, 8)}\n\`\`\`\n\n${words(r, 30)}`;
  return `${words(r, 18 + ((r() * 40) | 0))}.`;
}

/**
 * One made-up conversation. `step()` returns the next upserts a daemon would send: Claude's text and
 * tool call, then the result; a new prompt every `promptEvery` messages (real long sessions have
 * 7-40 prompts in 1 000-2 700 messages: turns are long). `steps`: no words between the calls, so the
 * whole turn is one run of steps (or of one kind of them: "Edit").
 */
export class Conversation {
  constructor(seed, { promptEvery = 60, steps = false } = {}) {
    this.r = rng(seed * 7919 + 17);
    this.seed = seed;
    this.promptEvery = promptEvery;
    this.steps = steps;
    this.msgs = [];
    this.off = 0;
    this.n = 0;
    this.tasks = [];
  }
  push(m) {
    this.off += 900 + ((this.r() * 4000) | 0);
    const full = { i: this.off, ts: T0 + this.msgs.length * 8000, ...m };
    this.msgs.push(full);
    return full;
  }
  /** The next messages, in sending order (an assistant message is sent again when it grows). */
  step() {
    const { r } = this;
    const k = this.n++;
    const id = `${this.seed}-${k}`;
    if (this.msgs.length === 0 || this.msgs.length % this.promptEvery < 2) {
      return [this.push({ id: `u${id}`, role: "user", checkpoint: true, blocks: [{ k: "text", text: `${words(r, 12 + ((r() * 30) | 0))}?` }] })];
    }
    const file = `/work/app/src/${WORDS[(r() * WORDS.length) | 0]}/${WORDS[(r() * WORDS.length) | 0]}.ts`;
    const kind = this.steps ? (this.steps === true ? ["Read", "Bash", "Grep"][k % 3] : this.steps) : k % 40 === 20 ? "Agent" : k % 40 === 30 ? "Shot" : ["Read", "Bash", "Edit", "Grep", "Bash", "Edit", "Read"][k % 7];
    const tool = `toolu_${id}`;
    const text = { k: "text", text: answer(r, k) };
    const out = [];
    let use;
    let res = { k: "tool_result", tool_use_id: tool, text: "", is_error: false };
    if (kind === "Read") {
      use = { name: "Read", input: { file_path: file } };
      res.text = lines(r, 40 + ((r() * 120) | 0)).slice(0, 12_000);
    } else if (kind === "Bash") {
      use = { name: "Bash", input: { command: `pnpm test ${file}`, description: words(r, 5) } };
      res.text = lines(r, 10 + ((r() * 60) | 0));
      res.meta = { return_code: "0", stdout: res.text };
    } else if (kind === "Grep") {
      use = { name: "Grep", input: { pattern: words(r, 1), path: "/work/app" } };
      res.text = lines(r, 20);
      res.meta = { count: 20 };
    } else if (kind === "Edit") {
      const old = lines(r, 6);
      const next = lines(r, 9);
      use = { name: "Edit", input: { file_path: file, old_string: old, new_string: next } };
      res.text = "The file has been updated.";
      res.meta = { patch: [{ old_start: 10, old_lines: 6, new_start: 10, new_lines: 9, lines: [...old.split("\n").map((l) => `-${l}`), ...next.split("\n").map((l) => `+${l}`)] }] };
    } else if (kind === "Agent") {
      use = { name: "Agent", input: { description: words(r, 4), prompt: words(r, 60), subagent_type: "Explore" } };
      res.text = answer(r, 0);
      res.meta = { agent_id: `a${id}`, status: "completed", tool_count: 12, tokens: 34_000 };
      this.tasks = [...this.tasks.slice(-199), { id: `a${id}`, kind: "agent", tool_use_id: tool, agent_type: "Explore", description: use.input.description, status: "completed", background: false, started: T0, ended: T0 + 60_000, tokens: 34_000, tool_count: 12, result: res.text, has_transcript: true }];
    } else {
      use = { name: "Read", input: { file_path: "/work/app/shot.png" } };
      res.images = [{ id: `img${id}`, media_type: "image/png", bytes: 80_000, w: 1440, h: 900 }];
    }
    const m = this.push({ id: `m${id}`, role: "assistant", model: "claude-opus-5-6", blocks: this.steps ? [] : k % 3 === 0 ? [text] : [{ k: "thinking", text: "", ms: 900 }, text] });
    out.push({ ...m });
    m.blocks = [...m.blocks, { k: "tool_use", id: tool, ...use }];
    out.push({ ...m });
    out.push(this.push({ id: `r${id}`, role: "user", blocks: [res] }));
    return out;
  }
  /** Grows to at least `count` messages without sending anything. */
  grow(count) {
    while (this.msgs.length < count) this.step();
    return this;
  }
  page(before = Infinity) {
    const end = before === Infinity ? this.msgs.length : this.msgs.findIndex((m) => m.i >= before);
    const start = Math.max(0, end - PAGE);
    return { messages: this.msgs.slice(start, end), more: start > 0 };
  }
}

// ───────────── state ─────────────

const pane = (id, session) => ({ type: "pane", id, content: { kind: "terminal", session } });
const even = (n) => Array.from({ length: n }, () => 1 / n);

/** A wall: rows of panes, as square as it gets. */
function wall(tab, sids) {
  const panes = sids.map((s) => pane(`p-${tab}-${s}`, s));
  if (panes.length === 1) return panes[0];
  const cols = Math.ceil(Math.sqrt(panes.length));
  const rows = [];
  for (let i = 0; i < panes.length; i += cols) rows.push(panes.slice(i, i + cols));
  const row = (r, i) => (r.length === 1 ? r[0] : { type: "split", id: `r-${tab}-${i}`, dir: "row", sizes: even(r.length), children: r });
  return rows.length === 1 ? row(rows[0], 0) : { type: "split", id: `c-${tab}`, dir: "column", sizes: even(rows.length), children: rows.map(row) };
}

/**
 * `walls`: [{ ws, tab, chats, terminals }], how many panes each tab of each workspace has. Session
 * ids are `<ws>.<tab>.c<n>` (chat) and `<ws>.<tab>.t<n>` (a shell in a terminal).
 */
export function makeState(walls) {
  const s = {
    workspaces: [],
    layouts: {},
    sessions: {},
    profiles: [
      { id: "claude", name: "Claude Code", engine: "claude", command: "claude", args: [], env: {}, icon: "claude", builtin: true },
      { id: "shell", name: "Terminal", engine: "shell", command: "zsh", args: [], env: {}, icon: "terminal", builtin: true },
    ],
    catalog: [{ id: "claude", name: "Claude Code", vendor: "Anthropic", command: "claude", installed: true, docs_url: "", hooks: true }],
    settings: { keep_awake: "never", resume_on_start: true, theme: "system", discord_presence: "off", default_profile: "claude", llm: { provider: "anthropic", base_url: "", model: "", call_model: "" }, call: { voice: 0, speed: 1 }, usage_stats: false },
    mcp: [],
    limits: [],
    remote: { status: "signed_out", relay: "", paused: false, devices: [] },
    orchestrator: { ready: false, keys: [], busy: false, messages: [] },
  };
  for (const { ws, tab, chats = 0, terminals = 0 } of walls) {
    if (!s.layouts[ws]) {
      s.workspaces.push({ id: ws, name: `Project ${ws}`, path: `/work/${ws}`, approved: true, pinned: false, order: s.workspaces.length, created_at: T0, git: { branch: "main", changed: 0, ahead: 0, behind: 0 } });
      s.layouts[ws] = { tabs: [], active_tab: tab };
    }
    const sids = [];
    for (let i = 0; i < chats + terminals; i++) {
      const chat = i < chats;
      const id = `${ws}.${tab}.${chat ? `c${i}` : `t${i - chats}`}`;
      sids.push(id);
      s.sessions[id] = { id, workspace_id: ws, profile_id: chat ? "claude" : "shell", title: chat ? `Agent ${tab}-${i + 1}` : `Shell ${tab}-${i + 1}`, cwd: `/work/${ws}`, status: "working", status_since: Date.now(), started_at: T0, busy_ms: 0, cols: 110, rows: 36, alive: true, status_source: chat ? "hooks" : "output" };
    }
    s.layouts[ws].tabs.push({ id: tab, title: tab, root: wall(tab, sids), focused: `p-${tab}-${sids[0]}` });
  }
  return s;
}

// ───────────── WebSocket (just what one browser client needs) ─────────────

function frame(text) {
  const body = Buffer.from(text);
  const n = body.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.alloc(10);
  if (n >= 65536) {
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(n), 2);
  }
  return Buffer.concat([head, body]);
}

/** Calls `on(text)` for every text message in the masked client stream. */
function reader(on) {
  let buf = Buffer.alloc(0);
  let parts = [];
  return (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80;
      const op = buf[0] & 15;
      let n = buf[1] & 127;
      let at = 2;
      if (n === 126) {
        if (buf.length < 4) return;
        n = buf.readUInt16BE(2);
        at = 4;
      } else if (n === 127) {
        if (buf.length < 10) return;
        n = Number(buf.readBigUInt64BE(2));
        at = 10;
      }
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4);
      const body = Buffer.from(buf.subarray(at + 4, at + 4 + n));
      for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + n);
      if (op > 2) continue; // close, ping, pong
      parts.push(body);
      if (fin) {
        on(Buffer.concat(parts).toString());
        parts = [];
      }
    }
  };
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".wasm": "application/wasm" };
/** 1×1 PNG for `cv_image`. */
const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

export class FakeDaemon {
  constructor({ dist, port, walls, messages = 100, promptEvery, steps }) {
    this.dist = dist;
    this.port = port;
    this.state = makeState(walls);
    this.seq = 1;
    this.termSeq = 1;
    this.sent = 0;
    this.sockets = new Set();
    this.attached = new Set();
    this.terms = new Set();
    this.calls = {};
    this.convs = new Map();
    let i = 0;
    for (const s of Object.values(this.state.sessions)) if (s.profile_id === "claude") this.convs.set(s.id, new Conversation(++i, { promptEvery, steps }).grow(messages));
    this.meta = (sid) => ({ model: "claude-opus-5-6", effort: "high", mode: "default", transcript: `${sid}.jsonl`, actions: true, busy: this.state.sessions[sid]?.status === "working", activity: "✻ Pondering… (3s · esc to interrupt)", context_tokens: 90_000, context_window: 200_000, context_pct: 45 });
  }

  async start() {
    this.server = createServer((q, r) => {
      const path = join(this.dist, decodeURIComponent(new URL(q.url, "http://x").pathname));
      if (!path.startsWith(this.dist) || !existsSync(path)) return r.writeHead(404).end();
      r.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(readFileSync(path));
    });
    this.server.on("upgrade", (q, sock) => {
      const accept = createHash("sha1").update(`${q.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
      sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      sock.setNoDelay(true);
      // One client at a time: a reload starts from a clean daemon.
      this.attached.clear();
      this.terms.clear();
      this.sockets.add(sock);
      sock.on("data", reader((t) => this.onMsg(sock, JSON.parse(t))));
      const gone = () => this.sockets.delete(sock);
      sock.on("close", gone);
      sock.on("error", gone);
    });
    await new Promise((ok) => this.server.listen(this.port, "127.0.0.1", ok));
    return this;
  }
  async stop() {
    for (const s of this.sockets) s.destroy();
    await new Promise((ok) => this.server.close(ok));
  }

  send(m) {
    this.sent++;
    const f = frame(JSON.stringify(m));
    for (const s of this.sockets) s.write(f);
  }

  onMsg(sock, m) {
    const reply = (x) => sock.write(frame(JSON.stringify(x)));
    if (m.t === "hello") return reply({ t: "hello_ok", v: 1, daemon_version: "0.7.1", host: { host_id: "perf", name: "Perf", os: "macos", home: "/Users/test" }, features: ["cv_stop_task", "attention_by"] });
    if (m.t === "sub") return reply({ t: "snapshot", seq: this.seq, state: this.state });
    if (m.t === "ping") return reply({ t: "pong", at: m.at });
    if (m.t !== "req") return;
    const { m: name, p } = m.req;
    this.calls[name] = (this.calls[name] ?? 0) + 1;
    const ok = (r = null) => reply({ t: "res", id: m.id, ok: true, r });
    const conv = p?.sid && this.convs.get(p.sid);
    switch (name) {
      case "cv_attach":
        if (!conv) return ok({ messages: [], more: false, meta: {}, tasks: [] });
        this.attached.add(p.sid);
        return ok({ ...conv.page(), meta: this.meta(p.sid), tasks: conv.tasks });
      case "cv_detach":
        this.attached.delete(p.sid);
        return ok();
      case "cv_history":
        return ok(conv.page(p.before));
      case "cv_image":
        return ok({ media_type: "image/png", data: PIXEL, w: 1, h: 1 });
      case "cv_commands":
      case "cv_files":
        return ok([]);
      case "term_attach":
        this.terms.add(p.sid);
        return ok({ snapshot: `${words(rng(3), 400)}\r\n`, seq: this.termSeq, cols: 110, rows: 36 });
      case "term_detach":
        this.terms.delete(p.sid);
        return ok();
      case "layout_set":
        ok();
        this.state.layouts = { ...this.state.layouts, [p.workspace_id]: p.layout };
        return this.event({ e: "layout_set", workspace_id: p.workspace_id, layout: p.layout });
      default:
        return ok();
    }
  }

  event(ev) {
    this.send({ t: "ev", seq: ++this.seq, ev });
  }
  /** One round of the conversation of `sid`: its upserts go out if a client is attached. Returns how many. */
  live(sid) {
    const ups = this.convs.get(sid).step();
    if (!this.attached.has(sid)) return 0;
    for (const message of ups) this.send({ t: "cv", sid, ev: { k: "upsert", message } });
    return ups.length;
  }
  /** The next upsert of `sid` only (spreads a round over time). */
  drip(sid) {
    this.queues ??= new Map();
    let q = this.queues.get(sid);
    if (!q?.length) this.queues.set(sid, (q = this.convs.get(sid).step()));
    const message = q.shift();
    if (!this.attached.has(sid)) return 0;
    this.send({ t: "cv", sid, ev: { k: "upsert", message } });
    return 1;
  }
  /** What the daemon's tick sends for a busy agent: a new status line. */
  status(sid, line) {
    const s = { ...this.state.sessions[sid], last_line: line };
    this.state.sessions = { ...this.state.sessions, [sid]: s };
    this.event({ e: "session_upsert", session: s });
  }
  /** Terminal output, as a TUI redraws its last rows. */
  term(sid) {
    if (!this.terms.has(sid)) return;
    const text = `\x1b[3A\x1b[J\x1b[32m${words(rng(++this.termSeq), 14)}\x1b[0m\r\n${words(rng(this.termSeq + 9), 12)}\r\n> \r\n`;
    this.send({ t: "term", sid, seq: this.termSeq, d: Buffer.from(text).toString("base64") });
  }
}
