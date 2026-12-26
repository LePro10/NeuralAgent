//! One answer, one request (D104). What the CLI asks gets an identity here, and every key that could
//! answer a dialog is bound to it: `Asks` ties the dialog on the screen to the request a hook
//! announced, `Core::ask_*` checks an answer against the screen right before it types, and
//! afterwards looks whether the CLI took it. Nothing is ever typed on the assumption that the
//! screen still shows what the client saw.
//!
//! What the real CLI does (measured with 2.1.358): a dialog ignores keys for about 150 ms after it
//! was drawn and takes one within 40 ms after that; a `PermissionRequest` hook carries no call id
//! (`PreToolUse` does); a command taller than the screen shows its end only ("↑ 41 more lines").

use std::sync::Arc;
use std::time::{Duration, Instant};

use na_protocol::*;
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::claude_view::detect_prompt;
use crate::core::{Core, err};
use crate::cv_action::{pause, pick_keys, put, typed_field};
use crate::cv_screen;
use crate::pty::Pty;

/// Nobody has read a request that is younger than this: an answer to it was meant for something
/// else. (The app's own cards wait longer; this is for clients that do not wait at all.)
pub const UNREAD: Duration = Duration::from_millis(300);
/// A hook said that a dialog comes; the screen shows it within this time.
const COMING: Duration = Duration::from_millis(1200);

pub const OPEN: &str = "Claude is asking something. Answer that first";
const STUCK: &str = "Claude is not reacting. Your answer is typed and counts as soon as it goes on";
pub const CHANGED: &str = "Claude asks something else now. Look again and answer that one";

fn conflict(m: &str) -> ApiError {
    err(ErrorCode::Conflict, m)
}

// ───────────── which request the dialog on the screen is about ─────────────

struct Ask {
    n: u64,
    at: Instant,
    tool: CvPromptTool,
    /// Fingerprint of the tool and its whole input (`tool.input` may be clipped).
    body: String,
    /// Fingerprint of every text of the input, letter by letter (`keys` leave out what a screen may lose).
    said: String,
    /// Every text of the input, squeezed, to compare with the screen.
    keys: Vec<String>,
    /// The command, squeezed, when the tool runs one.
    command: Option<String>,
    clipped: bool,
}

/// The requests of one session that wait for an answer, and the dialog on its screen.
#[derive(Default)]
pub struct Asks {
    /// Tool calls that started (`PreToolUse`): the only place that names a call's id.
    calls: Vec<(String, String, Option<String>)>,
    /// Announced and not answered yet, oldest first.
    open: Vec<Ask>,
    count: u64,
    /// The one the dialog on the screen is about.
    shown: Option<u64>,
    /// Several requests fit the part the screen shows.
    unsure: bool,
    print: String,
    /// What the dialog said when it was looked at last.
    drawn: Drawn,
    since: Option<Instant>,
    /// Counts dialogs: the same words a second time are another request.
    dialogs: u64,
    /// Someone typed into the terminal while this dialog was open.
    typed: bool,
    /// The screen's count when an answer was typed that the CLI did not react to.
    stuck: Option<u64>,
}

/// Text without whitespace, box lines and anything invisible: how wrapped screen text compares with the
/// original. Emoji are one mark however many stand there: made of several signs they take more room in a
/// terminal than the CLI counts, and what it draws next lies on some of them. (The card shows the
/// request's own; two requests that differ in nothing else are told apart by `said`.)
fn squeeze(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if c.is_whitespace()
            || c.is_control()
            || matches!(c, '│' | '\u{ad}' | '\u{61c}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{fe00}'..='\u{fe0f}' | '\u{feff}')
        {
            continue;
        }
        if !matches!(c, '\u{1f000}'..='\u{1faff}') {
            out.push(c);
        } else if !out.ends_with(PICTURE) {
            out.push(PICTURE);
        }
    }
    out
}
const PICTURE: char = '\u{1f5bc}';

/// The words of a dialog, however wide the terminal is.
#[derive(Default, PartialEq)]
struct Drawn {
    rows: Vec<String>,
    options: Vec<(String, String)>,
}

impl Drawn {
    fn of(p: &CvPrompt) -> Self {
        Drawn {
            rows: p.title.lines().map(str::trim).filter(|l| *l != "```").map(squeeze).filter(|l| !l.is_empty() && l != "…").collect(),
            options: p.options.iter().map(|o| (o.n.clone(), squeeze(&cv_screen::whole_label(o)))).collect(),
        }
    }
    /// The same words, wrapped at another width.
    fn wrapped(&self, now: &Drawn) -> bool {
        self.options == now.options && self.rows.concat() == now.rows.concat()
    }
    /// All of it still stands there, in its order, and more has come (the CLI draws "…" in a change's place first).
    /// What came may have pushed the heading off a low screen; the question stays.
    fn grown(&self, now: &Drawn) -> bool {
        let mut rows = now.rows.iter();
        let mut left = self.rows.iter().skip_while(|r| !now.rows.contains(r)).peekable();
        self.options == now.options && left.peek().is_some() && left.all(|r| rows.any(|x| x == r))
    }
}

/// How long after it appeared a dialog may still be drawn.
const DRAWING: Duration = Duration::from_secs(3);

fn texts(v: &Value, key: &str, out: &mut Vec<String>) {
    match v {
        // The description is the model's comment, not what runs.
        Value::String(s) if key != "description" => out.push(squeeze(s)),
        Value::Array(a) => a.iter().for_each(|x| texts(x, key, out)),
        Value::Object(o) => o.iter().for_each(|(k, x)| texts(x, k, out)),
        _ => {}
    }
}

/// Every text `texts` compares, as it is.
fn exact(v: &Value, key: &str, h: &mut Sha256) {
    match v {
        Value::String(s) if key != "description" => {
            h.update((s.len() as u64).to_le_bytes());
            h.update(s.as_bytes());
        }
        Value::Array(a) => a.iter().for_each(|x| exact(x, key, h)),
        Value::Object(o) => o.iter().for_each(|(k, x)| exact(x, k, h)),
        _ => {}
    }
}

fn hex(h: Sha256) -> String {
    h.finalize().iter().take(16).map(|b| format!("{b:02x}")).collect()
}

fn body_of(name: &str, input: &Value) -> String {
    let mut h = Sha256::new();
    h.update(name.as_bytes());
    h.update([0]);
    h.update(input.to_string().as_bytes());
    hex(h)
}

/// Longest text of a request that is sent whole; of a longer one the start and the end.
const WHOLE: usize = 60_000;

fn both_ends(v: &Value, clipped: &mut bool) -> Value {
    match v {
        Value::String(s) if s.len() > WHOLE && s.chars().count() > WHOLE => {
            *clipped = true;
            let c: Vec<char> = s.chars().collect();
            let (head, tail) = (WHOLE / 2, WHOLE / 4);
            let part = |r: &[char]| r.iter().collect::<String>();
            Value::String(format!(
                "{}\n… {} characters left out …\n{}",
                part(&c[..head]),
                c.len() - head - tail,
                part(&c[c.len() - tail..])
            ))
        }
        Value::Array(a) => Value::Array(a.iter().map(|x| both_ends(x, clipped)).collect()),
        Value::Object(o) => Value::Object(o.iter().map(|(k, x)| (k.clone(), both_ends(x, clipped))).collect()),
        o => o.clone(),
    }
}

/// Lines the CLI writes under a command in its own words.
const NOTICES: [&str; 1] = ["This command requires approval"];

/// Every row of the command that the dialog shows is in `command`: one row that is not, and the
/// dialog is about something else. Where the CLI draws no box around it, the command is what stands
/// between the header and the question; its description ends it, and what follows after an empty
/// line is the CLI's. (The app's `commandShows` in asks.ts is the same rule.)
fn rows_fit(title: &str, command: &str, described: &str) -> bool {
    let lines: Vec<&str> = title.lines().map(str::trim).collect();
    if lines.contains(&"```") {
        let mut boxed = false;
        return lines.iter().all(|l| {
            if *l == "```" {
                boxed = !boxed;
                return true;
            }
            !boxed || command.contains(&squeeze(l))
        });
    }
    let question = lines.iter().rposition(|l| l.ends_with('?')).unwrap_or(lines.len());
    let head = lines.iter().position(|l| !l.is_empty());
    let (mut found, mut in_description) = (false, false);
    for (i, l) in lines.iter().enumerate().take(question) {
        let row = squeeze(l);
        if row.is_empty() {
            if found && in_description {
                break;
            }
            continue;
        }
        if Some(i) == head || l.to_lowercase().starts_with("tip:") || NOTICES.iter().any(|n| l.eq_ignore_ascii_case(n)) {
            continue;
        }
        if command.contains(&row) {
            found = true;
        } else {
            if !described.contains(&row) {
                return false;
            }
            in_description = true;
        }
    }
    true
}

/// How well a request fits the dialog: None = the dialog is about something else, else how much
/// of what the screen shows is in the request, and whether all of the request is on the screen.
fn fit(p: &CvPrompt, a: &Ask) -> Option<(usize, bool, usize)> {
    let screen = squeeze(&p.title);
    let lines: Vec<&str> = p.title.lines().map(str::trim).collect();
    let question = lines.iter().rposition(|l| l.ends_with('?'));
    let head = lines.iter().position(|l| !l.is_empty() && *l != "```");
    let described = a.tool.input["description"].as_str().map(squeeze).unwrap_or_default();
    // (A dialog taller than the screen shows its end only: its first row is one of the command's.)
    if p.cut != Some(true) && a.command.as_deref().is_some_and(|c| !rows_fit(&p.title, c, &described)) {
        return None;
    }
    let (mut hit, mut said) = (0, 0);
    for (i, l) in lines.iter().enumerate() {
        let boxed = lines[..i].iter().filter(|x| **x == "```").count() % 2 == 1;
        if *l == "```" || (!boxed && (Some(i) == question || Some(i) == head)) {
            continue;
        }
        let row = squeeze(l);
        // A diff's row: its line number and sign are not in the file.
        let bare = row.trim_start_matches(|c: char| c.is_ascii_digit()).trim_start_matches(['+', '-']);
        if row.chars().count() < 2 || row == described {
            continue;
        }
        said += row.len();
        if a.keys.iter().any(|k| k.contains(&row) || (bare.chars().count() >= 2 && k.contains(bare))) {
            hit += row.len();
        }
    }
    let long: Vec<&String> = a.keys.iter().filter(|k| k.chars().count() >= 2).collect();
    if hit == 0 {
        // Drawn in the CLI's own words ("Use skill \"deploy\"?"): the request's text is in them.
        // An MCP dialog may name only its tool ("supabase - execute_sql (MCP)"), not what it gets.
        let mcp = a.tool.name.strip_prefix("mcp__").and_then(|n| n.split_once("__")).is_some_and(|(server, tool)| {
            let plain = |t: &str| squeeze(t).replace('_', "").to_lowercase();
            let seen = plain(&p.title);
            seen.contains(&plain(server)) && seen.contains(&plain(tool))
        });
        let named = mcp || long.iter().any(|k| screen.contains(&k.chars().take(40).collect::<String>()));
        if !named && said > 0 {
            return None;
        }
        hit = usize::from(named);
    }
    let whole = !long.is_empty() && long.iter().all(|k| screen.contains(k.as_str()));
    Some((hit, whole, if whole { long.iter().map(|k| k.len()).sum() } else { 0 }))
}

/// Is the dialog on the screen the one an unanswered `AskUserQuestion` or `ExitPlanMode` call
/// opened? A call can wait behind another dialog, or be left over from a session that was killed:
/// a yes to "the plan" would then answer whatever the terminal really asks.
pub fn about(p: &CvPrompt, name: &str, input: &Value) -> bool {
    let labels: Vec<String> = p.options.iter().map(|o| cv_screen::whole_label(o).to_lowercase()).collect();
    let said = |words: &[&str]| labels.iter().any(|l| words.iter().any(|w| l.contains(w)));
    let kind = cv_screen::classify(p);
    if name == "ExitPlanMode" {
        return kind == "plan" || said(&["manually approve edits", "keep planning", "claude what to change"]);
    }
    let screen = squeeze(&p.title);
    let text = |v: &Value| squeeze(v.as_str().unwrap_or(""));
    let has = |v: &Value| Some(text(v)).is_some_and(|t| !t.is_empty() && screen.contains(&t.chars().take(40).collect::<String>()));
    let asked = input["questions"].as_array().into_iter().flatten().any(|q| {
        let labels: Vec<String> =
            q["options"].as_array().into_iter().flatten().map(|o| text(&o["label"])).filter(|l| !l.is_empty()).collect();
        has(&q["question"])
            || (!labels.is_empty() && labels.iter().all(|l| p.options.iter().any(|o| squeeze(&o.label).starts_with(l.as_str()))))
    });
    let review = said(&["submit answers"]) || p.title.to_lowercase().contains("review your answers");
    // "Do you want to …?" is a permission's wording too: a question has a row to type in.
    if kind == "permission" { asked && said(&["type something", "chat about this"]) } else { asked || review }
}

impl Asks {
    /// The plan a hook announced and nobody has answered yet: (its call, its text).
    pub fn plan(&self) -> Option<(Option<&str>, Option<&str>)> {
        let a = self.open.iter().rev().find(|a| a.tool.name == "ExitPlanMode")?;
        Some((a.tool.tool_use_id.as_deref(), a.tool.input["plan"].as_str().filter(|p| !p.trim().is_empty())))
    }

    /// The questions the dialog on the screen asks, from the hook: (the call, its input). The transcript
    /// has them too, but may be written a moment later.
    pub fn question(&self, p: &CvPrompt) -> Option<(&str, &Value)> {
        let a = self.open.iter().rev().find(|a| a.tool.name == "AskUserQuestion" && !a.clipped && about(p, &a.tool.name, &a.tool.input))?;
        Some((a.tool.tool_use_id.as_deref()?, &a.tool.input))
    }

    /// `PreToolUse`: a call begins.
    pub fn called(&mut self, payload: &Value) {
        let (Some(id), Some(name)) = (payload["tool_use_id"].as_str(), payload["tool_name"].as_str()) else { return };
        let agent = payload["agent_id"].as_str().map(str::to_string);
        self.calls.push((id.into(), body_of(name, &payload["tool_input"]), agent));
        if self.calls.len() > 64 {
            self.calls.remove(0);
        }
    }

    /// `PermissionRequest`: a dialog is about to show (or waits behind the one that shows).
    pub fn requested(&mut self, payload: &Value, now: Instant) {
        let text = |k: &str| payload[k].as_str().filter(|s| !s.is_empty()).map(str::to_string);
        let name = text("tool_name").unwrap_or_default();
        let input = &payload["tool_input"];
        let agent_id = text("agent_id");
        let body = body_of(&name, input);
        let taken = |id: &str| self.open.iter().any(|a| a.tool.tool_use_id.as_deref() == Some(id));
        let tool_use_id = text("tool_use_id")
            .or_else(|| self.calls.iter().find(|(id, b, ag)| *b == body && *ag == agent_id && !taken(id)).map(|c| c.0.clone()));
        // The thread that asked asks again after somebody typed: its first dialog was answered there.
        if self.typed && self.shown().is_some_and(|a| a.tool.agent_id == agent_id) {
            self.leave();
        }
        let mut clipped = false;
        let mut keys = vec![];
        texts(input, "", &mut keys);
        let mut said = Sha256::new();
        exact(input, "", &mut said);
        self.count += 1;
        self.open.push(Ask {
            said: hex(said),
            n: self.count,
            at: now,
            tool: CvPromptTool { name, input: both_ends(input, &mut clipped), tool_use_id, agent_id, agent: text("agent_type") },
            body,
            keys,
            command: input["command"].as_str().map(squeeze).filter(|c| !c.is_empty()),
            clipped,
        });
        if self.open.len() > 24 {
            self.open.remove(0);
        }
    }

    /// A call ended (`PostToolUse`, or its result is in the transcript).
    pub fn finished(&mut self, id: Option<&str>, name: &str, input: &Value) {
        let i = match id {
            Some(id) => self.open.iter().position(|a| a.tool.tool_use_id.as_deref() == Some(id)),
            None => {
                let body = body_of(name, input);
                self.open.iter().position(|a| a.tool.tool_use_id.is_none() && a.body == body)
            }
        };
        if let Some(i) = i {
            let a = self.open.remove(i);
            if self.shown == Some(a.n) {
                self.leave();
            }
        }
        self.calls.retain(|c| Some(c.0.as_str()) != id);
    }

    /// The turn of the main thread (`agent` None) or a subagent is over: nothing of it waits any more.
    pub fn turn_over(&mut self, agent: Option<&str>) {
        self.open.retain(|a| a.tool.agent_id.as_deref() != agent);
        self.calls.retain(|c| c.2.as_deref() != agent);
        if self.shown().is_none() {
            self.shown = None;
        }
    }

    fn shown(&self) -> Option<&Ask> {
        self.shown.and_then(|n| self.open.iter().find(|a| a.n == n))
    }

    /// The dialog on the screen is answered or gone, and its request with it.
    pub fn leave(&mut self) {
        if let Some(n) = self.shown.take() {
            self.open.retain(|a| a.n != n);
        }
        self.print.clear();
        self.since = None;
        self.typed = false;
        self.unsure = false;
    }

    /// Another request that waits would look just like this on the screen.
    fn twin(&self, p: &CvPrompt) -> bool {
        self.shown().is_some_and(|a| self.open.iter().any(|b| b.n != a.n && fit(p, b).is_some_and(|f| f.0 > 0)))
    }

    /// Someone typed into the terminal itself.
    pub fn typed(&mut self) {
        self.typed = self.since.is_some();
        self.stuck = None;
    }

    /// Looks at the dialog on the screen (None: there is none) and finds the request it is about.
    pub fn see(&mut self, p: Option<&CvPrompt>, now: Instant) {
        let Some(p) = p else {
            if self.since.is_some() {
                self.leave();
            }
            return;
        };
        let print = cv_screen::fingerprint(p);
        let drawn = Drawn::of(p);
        let mut grown = None;
        if self.since.is_none() || print != self.print && !self.drawn.wrapped(&drawn) {
            // Its own request is known, nobody typed, and the CLI goes on drawing it: that is news on
            // the screen, not another request, and what the client shows does not change.
            let same = self.since.is_some_and(|t| now.saturating_duration_since(t) < DRAWING)
                && !self.typed
                && !self.unsure
                && self.shown().is_some_and(|a| fit(p, a).is_some())
                && self.drawn.grown(&drawn);
            // The same request drawn anew (another width) keeps its place; another one takes it.
            if self.since.is_some() && !self.shown().is_some_and(|a| fit(p, a).is_some()) {
                self.leave();
            }
            self.since.get_or_insert(now);
            grown = Some((same.then_some(self.shown).flatten(), print));
        }
        self.drawn = drawn;
        let best = self.open.iter().filter_map(|a| fit(p, a).map(|f| (f, a))).max_by(|x, y| {
            // The better fit; of equals the one that shows already, then the oldest.
            x.0.cmp(&y.0).then((Some(x.1.n) == self.shown).cmp(&(Some(y.1.n) == self.shown))).then(y.1.n.cmp(&x.1.n))
        });
        let (score, n, body) = match best {
            Some((f, a)) => (f, Some(a.n), a.body.clone()),
            None => ((0, false, 0), None, String::new()),
        };
        // Two different requests look the same in the part the screen shows: neither is the one for sure.
        // (Even where all of a request is on the screen, that shows no blanks: `a b` and `ab` are two.)
        let said = self.open.iter().find(|a| Some(a.n) == n).map(|a| a.said.clone()).unwrap_or_default();
        self.unsure = n.is_some() && self.open.iter().any(|a| a.body != body && (!score.1 || a.said != said) && fit(p, a) == Some(score));
        if let Some((was, print)) = grown
            && (was.is_none() || was != n || self.unsure)
        {
            self.print = print;
            self.dialogs += 1;
        }
        self.shown = n;
    }

    /// The tool the dialog is about, when that is certain, and whether part of the request is missing here.
    pub fn tool(&self) -> (Option<CvPromptTool>, bool) {
        match self.shown().filter(|_| !self.unsure) {
            Some(a) => (Some(a.tool.clone()), a.clipped),
            None => (None, self.unsure),
        }
    }

    /// The identity of the request on the screen: all it says, which request it is, which dialog.
    pub fn id(&self, p: &CvPrompt) -> String {
        let mut h = Sha256::new();
        let mut eat = |s: &str| {
            h.update((s.len() as u64).to_le_bytes());
            h.update(s.as_bytes());
        };
        eat(&self.print);
        eat(p.kind.as_deref().unwrap_or(""));
        eat(p.plan.as_deref().unwrap_or(""));
        eat(&serde_json::to_string(&p.question).unwrap_or_default());
        if let Some(a) = self.shown().filter(|_| !self.unsure) {
            eat(&a.body);
            eat(a.tool.tool_use_id.as_deref().unwrap_or(""));
            eat(&a.n.to_string());
        }
        eat(&self.dialogs.to_string());
        hex(h)
    }

    /// How long the request has been there to be read.
    pub fn age(&self, now: Instant) -> Duration {
        self.since.map_or(Duration::ZERO, |t| now.saturating_duration_since(t))
    }

    /// A hook announced a dialog that is not on the screen yet.
    pub fn coming(&self, now: Instant) -> bool {
        self.since.is_none() && self.open.last().is_some_and(|a| now.saturating_duration_since(a.at) < COMING)
    }
}

// ───────────── answers, and keys that must not become one ─────────────

/// The dialog on a screen, without looking up what it is about.
pub fn dialog(screen: &str) -> Option<CvPrompt> {
    detect_prompt(screen).or_else(|| cv_screen::detect_menu(screen))
}

/// `now` is still the dialog `was`, with the text field of its option `n` opened.
fn field_of(was: &CvPrompt, now: &CvPrompt, n: usize) -> bool {
    was.title == now.title
        && was.options.len() == now.options.len()
        && was.options.iter().zip(&now.options).enumerate().all(|(i, (a, b))| i == n || a.label == b.label)
}

impl Core {
    /// Notes what was typed into the terminal itself (`TermWrite`).
    pub(crate) fn ask_typed(&self, sid: &Id) {
        if let Some(t) = self.cv_known_tail(sid) {
            self.cv_asks(&t, Asks::typed);
        }
    }

    /// The dialog on the screen right now, with its identity. Whoever watches hears of it too.
    pub(crate) async fn ask_now(&self, sid: &Id, pty: &Pty) -> Option<CvPrompt> {
        // A screen read in the middle of a redraw shows no dialog for a moment.
        if dialog(&pty.screen_text()).is_none() && self.cv_current_prompt(sid).is_some() {
            pause(40).await;
        }
        self.cv_look(sid, &pty.screen_text())
    }

    /// The dialog must be the one the client saw (`want`, "" = none). Clients that say nothing are older.
    async fn ask_same(&self, sid: &Id, pty: &Pty, want: Option<&str>) -> Result<Option<CvPrompt>, ApiError> {
        // Somebody types in the terminal this moment: let the CLI act on it first.
        for _ in 0..4 {
            if pty.last_input.lock().is_none_or(|t| t.elapsed() > Duration::from_millis(60)) {
                break;
            }
            pause(30).await;
        }
        let p = self.ask_now(sid, pty).await;
        match want {
            Some(w) if p.as_ref().and_then(|p| p.id.as_deref()).unwrap_or("") != w => {
                Err(conflict(if p.is_some() { CHANGED } else { "That question is not open any more" }))
            }
            _ => Ok(p),
        }
    }

    /// The dialog an answer is for: open, the one the client saw, and old enough to have been read.
    pub(crate) async fn ask_checked(&self, sid: &Id, pty: &Pty, want: Option<&str>) -> Result<CvPrompt, ApiError> {
        self.ask_awake(sid, pty).await?;
        let p = self.ask_same(sid, pty, want).await?.ok_or_else(|| conflict("No question is open any more"))?;
        if self.ask_age(sid) < UNREAD {
            return Err(conflict("This question has only just appeared. Read it, then answer"));
        }
        Ok(p)
    }

    /// The open dialog for Neural, which reads it now and answers at once.
    pub(crate) async fn ask_read(&self, sid: &Id) -> Option<CvPrompt> {
        let pty = self.pty(sid).ok()?;
        self.ask_now(sid, &pty).await?;
        pause(UNREAD.as_millis() as u64 + 20).await;
        self.ask_now(sid, &pty).await
    }

    fn ask_age(&self, sid: &Id) -> Duration {
        self.cv_known_tail(sid).map_or(Duration::MAX, |t| self.cv_asks(&t, |a| a.age(Instant::now())))
    }

    /// Types the keys that answer `p`, once, and waits until the dialog is gone. A key that seems to
    /// have no effect may still lie in the CLI's input: typed again, it would answer the next request.
    async fn ask_press(&self, sid: &Id, pty: &Pty, p: &CvPrompt, o: &CvOption) -> Result<(), ApiError> {
        let seq = pty.seq();
        pick_keys(pty, p, o).await?;
        self.ask_gone(sid, pty, seq, |now| {
            // A tick: the dialog stays, its box changes.
            let ticked = o.checked.is_some() && now.options.iter().any(|x| x.n == o.n && x.label == o.label && x.checked != o.checked);
            now.id == p.id && !ticked
        })
        .await
    }

    /// Waits until the screen shows something else than the dialog that was answered (`open`: it is
    /// still there). `seq`: the screen's count before the key. Ok means it is gone, nothing less.
    pub(crate) async fn ask_gone(&self, sid: &Id, pty: &Pty, seq: u64, open: impl Fn(&CvPrompt) -> bool) -> Result<(), ApiError> {
        let tail = self.cv_known_tail(sid);
        for step in 1..=60u32 {
            pause(25).await;
            let Some(now) = self.ask_now(sid, pty).await.filter(|p| open(p)) else { return Ok(()) };
            // One that looks the same waited behind this one: what stands there now is the second.
            if step >= 12
                && pty.seq() != seq
                && let Some(t) = &tail
                && self.cv_asks(t, |a| a.twin(&now) && (a.leave(), true).1)
            {
                self.ask_now(sid, pty).await;
                return Ok(());
            }
        }
        // Has it read the key? It drew something since, or it draws anew when its window changes.
        let before = seq;
        if pty.seq() == seq {
            let (cols, rows) = pty.size();
            let _ = pty.resize(cols, rows.saturating_sub(1), false);
            pause(60).await;
            let _ = pty.resize(cols, rows, false);
        }
        for _ in 0..30 {
            pause(40).await;
            if pty.seq() != before {
                pause(200).await;
                if !self.ask_now(sid, pty).await.is_some_and(|p| open(&p)) {
                    return Ok(());
                }
                // It lives and still asks. Whether that is the old request or the same one again cannot
                // be told: it gets a new identity and is read again.
                if let Some(t) = &tail {
                    self.cv_asks(t, Asks::leave);
                }
                self.ask_now(sid, pty).await;
                return Err(err(ErrorCode::Unavailable, "Claude still asks this. Read it again, then answer"));
            }
        }
        if let Some(t) = &tail {
            self.cv_asks(t, |a| a.stuck = Some(pty.seq()));
        }
        Err(err(ErrorCode::Unavailable, STUCK))
    }

    /// The CLI has not moved since an answer was typed: another key would pile up behind that one.
    async fn ask_awake(&self, sid: &Id, pty: &Pty) -> Result<(), ApiError> {
        let Some(t) = self.cv_known_tail(sid) else { return Ok(()) };
        match self.cv_asks(&t, |a| a.stuck) {
            None => Ok(()),
            Some(seq) if seq == pty.seq() => Err(err(ErrorCode::Unavailable, STUCK)),
            Some(_) => {
                // It has just woken up: let it act on what lies there, then look.
                pause(250).await;
                self.cv_asks(&t, |a| a.stuck = None);
                Ok(())
            }
        }
    }

    /// `CvAction::Answer`.
    pub(crate) async fn ask_answer(
        self: &Arc<Self>,
        sid: &Id,
        pty: &Arc<Pty>,
        n: &str,
        nav: Option<i32>,
        text: Option<String>,
        want: Option<&str>,
    ) -> Result<(), ApiError> {
        if n.is_empty() && nav.is_none() {
            return Err(err(ErrorCode::BadRequest, "Pick an answer"));
        }
        let p = self.ask_checked(sid, pty, want).await?;
        let at = p
            .options
            .iter()
            .position(|o| if n.is_empty() { o.nav == nav } else { o.n == n })
            .ok_or_else(|| conflict("That answer is not offered any more"))?;
        let o = p.options[at].clone();
        let text = text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
        if text.is_some() && o.text == Some(true) {
            return self.ask_with_words(sid, pty, &p, at, &text.unwrap_or_default()).await;
        }
        self.ask_press(sid, pty, &p, &o).await?;
        self.watch_answered(sid);
        match text {
            // The CLI waits for words now ("What should Claude do instead?").
            Some(t) => {
                self.cv_type(sid, pty, &t).await.map_err(|e| err(e.code, format!("Answered, but your words did not go out: {}", e.message)))
            }
            None => Ok(()),
        }
    }

    /// An option with its own text field: opens it, types, sends. Every step only while the same dialog shows.
    async fn ask_with_words(self: &Arc<Self>, sid: &Id, pty: &Arc<Pty>, p: &CvPrompt, at: usize, text: &str) -> Result<(), ApiError> {
        pick_keys(pty, p, &p.options[at]).await?;
        pause(300).await;
        match self.ask_now(sid, pty).await {
            // Some versions answer at once and take the words as the next message.
            None => {
                self.watch_answered(sid);
                self.cv_type(sid, pty, text).await
            }
            Some(now) if field_of(p, &now, at) && now.options[at].selected => {
                put(pty, format!("\x1b[200~{}\x1b[201~", text.replace('\x1b', "")).as_bytes())?;
                pause(120).await;
                match self.ask_now(sid, pty).await {
                    Some(now) if field_of(p, &now, at) && now.options[at].selected => {
                        let seq = pty.seq();
                        put(pty, b"\r")?;
                        self.ask_gone(sid, pty, seq, |x| field_of(p, x, at)).await?;
                        self.watch_answered(sid);
                        Ok(())
                    }
                    _ => Err(conflict(CHANGED)),
                }
            }
            // The key was not taken (nothing opened), or the next request is there already: Enter would answer that.
            Some(_) => Err(conflict("Claude asks something else now, so your words were not sent")),
        }
    }

    /// `CvAction::Interrupt`: Esc. In a dialog it is an answer ("no"), so it names the dialog it means.
    pub(crate) async fn ask_escape(&self, sid: &Id, pty: &Pty, want: Option<&str>) -> Result<(), ApiError> {
        self.ask_awake(sid, pty).await?;
        let p = self.ask_same(sid, pty, want).await?;
        let seq = pty.seq();
        put(pty, b"\x1b")?;
        if let Some(p) = p {
            self.ask_gone(sid, pty, seq, |n| n.id == p.id).await?;
        }
        self.watch_answered(sid);
        Ok(())
    }

    /// `CvAction::Keys`: raw keys, only while the screen shows what the client saw.
    pub(crate) async fn ask_keys(&self, sid: &Id, pty: &Pty, keys: &str, want: &str) -> Result<(), ApiError> {
        if want.is_empty() && self.ask_coming(sid) {
            return Err(conflict(OPEN));
        }
        self.ask_awake(sid, pty).await?;
        self.ask_same(sid, pty, Some(want)).await?;
        put(pty, keys.as_bytes())?;
        if !want.is_empty() {
            pause(60).await;
            self.ask_now(sid, pty).await;
        }
        Ok(())
    }

    fn ask_coming(&self, sid: &Id) -> bool {
        self.cv_known_tail(sid).is_some_and(|t| self.cv_asks(&t, |a| a.coming(Instant::now())))
    }

    /// No dialog is open and none is on its way: an Enter goes where it is meant to.
    pub(crate) async fn ask_none(&self, sid: &Id, pty: &Pty) -> Result<(), ApiError> {
        while self.ask_now(sid, pty).await.is_none() {
            if !self.ask_coming(sid) {
                return Ok(());
            }
            pause(50).await;
        }
        Err(conflict(OPEN))
    }

    // ───────────── messages ─────────────

    /// A message for a Claude session (`SessionPrompt`). It went out, or this says why not and the
    /// client still has it: never half of it, never twice.
    pub(crate) async fn cv_send(self: &Arc<Self>, sid: &Id, text: &str) -> Result<(), ApiError> {
        let pty = self.pty(sid)?;
        let lock = self.cv.action_locks.lock().entry(sid.clone()).or_default().clone();
        let _one_at_a_time = lock.lock().await;
        self.cv_type(sid, &pty, text).await
    }

    async fn cv_type(self: &Arc<Self>, sid: &Id, pty: &Arc<Pty>, text: &str) -> Result<(), ApiError> {
        self.ask_none(sid, pty).await?;
        self.cv_sweep(sid, pty).await?;
        let before = typed_field(pty);
        put(pty, format!("\x1b[200~{}\x1b[201~", text.replace('\x1b', "")).as_bytes())?;
        self.cv_mine(sid, Some(text));
        let mut waited = 0;
        loop {
            pause(if waited == 0 { 60 } else { 30 }).await;
            waited += 30;
            if self.ask_now(sid, pty).await.is_some() {
                return Err(conflict(OPEN));
            }
            match typed_field(pty) {
                // No text field this code can read: as ever.
                None => break,
                now if now != before => break,
                _ if waited > 1200 => return Err(err(ErrorCode::Unavailable, "Claude did not take the message. Try again")),
                _ => {}
            }
        }
        put(pty, b"\r")?;
        self.prompted(sid, text);
        Ok(())
    }

    /// Clears words of ours that are still in the CLI's text field: a message a dialog cut off, one
    /// that Esc gave back, a queue that was taken back. They would go out in front of the next one.
    /// Words somebody typed at the computer stay.
    pub(crate) async fn cv_sweep(&self, sid: &Id, pty: &Pty) -> Result<(), ApiError> {
        let Some(mine) = self.cv_mine_now(sid) else { return Ok(()) };
        if !typed_field(pty).is_some_and(|t| is_mine(&t, &mine)) {
            return Ok(());
        }
        // Ctrl+U takes one line, or the break before it, per press; several in one write count as none.
        for _ in 0..400 {
            if typed_field(pty).is_none_or(|t| t.is_empty()) {
                break;
            }
            if self.ask_now(sid, pty).await.is_some() {
                return Err(conflict(OPEN));
            }
            put(pty, b"\x15")?;
            pause(18).await;
        }
        Ok(())
    }

    /// `CvAction::TakeBack`: the queued messages leave the CLI. Answers once they are out of its queue.
    pub(crate) async fn cv_take_back(
        self: &Arc<Self>,
        sid: &Id,
        pty: &Arc<Pty>,
        held: tokio::sync::OwnedMutexGuard<()>,
    ) -> Result<(), ApiError> {
        self.ask_none(sid, pty).await?;
        self.cv_sweep(sid, pty).await?;
        if typed_field(pty).is_some_and(|t| !t.is_empty()) {
            return Err(conflict("Claude's text field on the computer has unsent text. Send or clear it first"));
        }
        let queued = self.cv_queued(sid);
        if queued.is_empty() {
            return Err(conflict("Claude has taken the message already"));
        }
        put(pty, b"\x1b[A")?;
        let all = queued.join("\n");
        for _ in 0..40 {
            pause(25).await;
            match typed_field(pty) {
                None => break,
                Some(t) if !t.is_empty() => {
                    self.cv_mine(sid, Some(&all));
                    if !is_mine(&t, &all) {
                        // An older message out of the history: the queue was empty by then.
                        self.cv_mine(sid, Some(&t));
                        let _ = self.cv_sweep(sid, pty).await;
                        return Err(conflict("Claude has taken the message already"));
                    }
                    let (core, sid, pty) = (self.clone(), sid.clone(), pty.clone());
                    // The words are the client's again; clearing the field goes on behind the answer, and the
                    // next message waits for it.
                    tokio::spawn(async move {
                        let _held = held;
                        let _ = core.cv_sweep(&sid, &pty).await;
                    });
                    return Ok(());
                }
                _ => {}
            }
        }
        Err(conflict("Claude did not give the message back"))
    }
}

/// The text in the field is this message: word for word, or the part of a long one that shows.
fn is_mine(field: &str, mine: &str) -> bool {
    let (f, m) = (squeeze(field), squeeze(mine));
    if f.is_empty() || m.is_empty() {
        return false;
    }
    let long = m.chars().count() > 200 || mine.lines().count() > 2;
    let head = |s: &str| s.chars().take(24).collect::<String>();
    let tail = |s: &str| s.chars().skip(s.chars().count().saturating_sub(24)).collect::<String>();
    f == m
        // A long message shows as "[Pasted text #1 +40 lines]", a picture as "[Image #1]".
        || long && f.contains("[Pastedtext#")
        || f.contains("[Image#") && m.contains(&tail(&f))
        || long && f.chars().count() > 100 && m.contains(&head(&f)) && m.contains(&tail(&f))
}

#[cfg(test)]
mod tests;
