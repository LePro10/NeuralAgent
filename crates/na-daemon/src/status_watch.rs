//! Keeps a Claude session's status honest against what its screen shows.
//!
//! Hooks say when a turn starts and ends, but not always: Esc ends a turn without a `Stop`, a
//! turn Claude starts by itself (a background task reported back) has no `UserPromptSubmit`, a
//! permission dialog closed with Esc sends nothing, an answered question sends nothing until the
//! next tool. Left alone, such a session shows "working" for days (and keeps the computer awake)
//! or works without anyone seeing it.
//!
//! The screen knows better: while Claude works the CLI draws a spinner line that changes every
//! second (the glyph, the timer, the token count), or its footer says "esc to interrupt", or the
//! answer streams into the conversation (Claude Code 2.1 draws no spinner row then); while it
//! asks, a menu. `Watch` remembers the last looks, `correct` says which status the session
//! should have. Pure, tested here; `Core::tick` does the looking (about once a second per
//! session). Checked against a real Claude Code 2.1.340 turn on 2026-12-09.

use std::time::{Duration, Instant};

use na_protocol::AgentStatus;

use crate::pty::Foreground;
use crate::running::Running;

/// No sign of work for this long (no moving spinner, no footer hint, no new text in the
/// conversation): the turn is over.
pub const CALM: Duration = Duration::from_secs(8);
/// The app itself answered the dialog (or pressed Esc) and nothing has moved for this long since:
/// it was dismissed. An allowed tool draws its spinner within that time.
pub const ANSWERED: Duration = Duration::from_millis(1500);
/// A spinner that moved for this long: Claude works.
pub const SPIN: Duration = Duration::from_secs(2);
/// A status this young is not turned into "working": right after a hook the screen still shows
/// the turn before it (the footer hint for a moment, the spinner's memory for `STILL`). Without
/// this a finished turn flipped from "done" back to "working" and ended as "idle".
pub const SETTLE: Duration = Duration::from_secs(4);
/// A spinner line that did not change for this long is not a spinner (text that looks like one).
const STILL: Duration = Duration::from_secs(3);
/// Subagents count as running only while hooks keep coming (a lost `SubagentStop` must not pin
/// the session to "working").
pub const SUBAGENT_QUIET: Duration = Duration::from_secs(600);

/// What one look at the screen gives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Look {
    /// How long the spinner row has been moving without a break.
    pub spinning_for: Option<Duration>,
    /// How long the footer has said "esc to interrupt" without a break.
    pub hint_for: Option<Duration>,
    /// How long since the last sign of work (since the watch began, if there never was one).
    pub calm_for: Duration,
    /// A menu is on screen right now.
    pub menu: bool,
    /// A menu was on screen at some point while the session has been waiting.
    pub menu_was_seen: bool,
    /// How long ago the app answered the dialog that was open (`Watch::answered`).
    pub answered_for: Option<Duration>,
}

/// What one look reads off the screen (`cv_screen`, `cv_action::menu_now`).
#[derive(Debug, Clone, Default)]
pub struct Shown {
    /// The spinner line, if there is one.
    pub spinner: Option<String>,
    /// The footer says "esc to interrupt".
    pub busy: bool,
    /// Fingerprint of the conversation above the input box.
    pub print: u64,
    /// A menu is on screen.
    pub menu: bool,
}

/// Screen memory of one session.
#[derive(Debug)]
pub struct Watch {
    born: Instant,
    text: Option<String>,
    moved: Option<Instant>,
    spinning_since: Option<Instant>,
    /// Since when the footer hint has been there without a break, and when it was last seen.
    busy_since: Option<Instant>,
    busy_last: Option<Instant>,
    /// The conversation's fingerprint and when it last changed.
    print: Option<u64>,
    changed: Option<Instant>,
    menu_seen: bool,
    answered: Option<Instant>,
    /// When the screen was last read.
    pub looked: Option<Instant>,
}

impl Watch {
    pub fn new(now: Instant) -> Self {
        Self {
            born: now,
            text: None,
            moved: None,
            spinning_since: None,
            busy_since: None,
            busy_last: None,
            print: None,
            changed: None,
            menu_seen: false,
            answered: None,
            looked: None,
        }
    }

    /// The app sent an answer to the open dialog.
    pub fn answered(&mut self, now: Instant) {
        self.answered = Some(now);
    }

    /// Takes one look: what the screen shows and the status now.
    pub fn observe(&mut self, now: Instant, shown: Shown, status: AgentStatus) -> Look {
        let Shown { spinner, busy, print, menu } = shown;
        self.looked = Some(now);
        if busy {
            self.busy_since.get_or_insert(now);
            self.busy_last = Some(now);
        } else {
            self.busy_since = None;
        }
        if self.print.is_some_and(|p| p != print) {
            self.changed = Some(now);
        }
        self.print = Some(print);
        if let Some(s) = &spinner
            && self.text.as_ref() != Some(s)
        {
            // Moving means changing twice in a row: a line that merely appears does not spin.
            if let Some(before) = self.moved.filter(|t| now.duration_since(*t) < STILL) {
                self.spinning_since.get_or_insert(before);
            }
            self.moved = Some(now);
        }
        self.text = spinner;
        if self.moved.is_none_or(|t| now.duration_since(t) >= STILL) {
            self.spinning_since = None;
        }
        self.menu_seen = status == AgentStatus::Waiting && (self.menu_seen || menu);
        // Over with the wait, or with the next question.
        if status != AgentStatus::Waiting || (menu && self.answered.is_some_and(|t| now.duration_since(t) >= ANSWERED)) {
            self.answered = None;
        }
        let last = [self.moved, self.busy_last, self.changed].into_iter().flatten().max();
        Look {
            spinning_for: self.spinning_since.map(|t| now.duration_since(t)),
            hint_for: self.busy_since.map(|t| now.duration_since(t)),
            calm_for: now.duration_since(last.unwrap_or(self.born)),
            menu,
            menu_was_seen: self.menu_seen,
            answered_for: self.answered.map(|t| now.duration_since(t)),
        }
    }
}

/// The status a hooks-driven Claude session should have instead of `status`, if the screen
/// disagrees with it.
/// - `in_status`: how long it has had `status`.
/// - `background`: subagents are running in the background (their hooks keep coming); the CLI
///   shows no spinner for them, and the session still counts as working.
pub fn correct(status: AgentStatus, in_status: Duration, look: Look, background: bool) -> Option<AgentStatus> {
    // A young status is left alone (`SETTLE`): the screen may still show the turn before.
    let settled = in_status >= SETTLE;
    let spinning = settled && !look.menu && look.spinning_for.is_some_and(|d| d >= SPIN);
    let hinted = settled && !look.menu && look.hint_for.is_some_and(|d| d >= SPIN);
    let calm = !look.menu && look.calm_for >= CALM && in_status >= CALM;
    match status {
        // The turn ended without a Stop hook (Esc). Not "done": nobody is told about it.
        AgentStatus::Working if calm && !background => Some(AgentStatus::Idle),
        // The question was answered and Claude went on without a tool call. The footer hint
        // alone counts only when the dialog was seen and is gone: under a dialog this code
        // cannot read, a footer must not take the "needs you" away.
        AgentStatus::Waiting if spinning || (hinted && look.menu_was_seen) => Some(AgentStatus::Working),
        // The dialog was there and is gone, and nothing runs: it was dismissed. Only when the
        // menu was seen at all: a dialog this code cannot read must not lose its "needs you".
        AgentStatus::Waiting if calm && look.menu_was_seen => Some(AgentStatus::Idle),
        // The app answered it, so there is nothing to guess: Deny and Esc fire no hook.
        AgentStatus::Waiting if !look.menu && look.calm_for >= ANSWERED && look.answered_for.is_some_and(|d| d >= ANSWERED) => {
            Some(AgentStatus::Idle)
        }
        // Claude started a turn by itself, or the hook that says so never came.
        AgentStatus::Done | AgentStatus::Idle | AgentStatus::Error if spinning || hinted => Some(AgentStatus::Working),
        _ => None,
    }
}

/// An open ask ("needs you"): which thread asked (`None`: the main conversation, else a
/// subagent's id) and about which tool call, as far as the hook said.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Ask {
    pub agent: Option<String>,
    pub tool_use_id: Option<String>,
}

/// What one hook means for the session's open ask.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AskStep {
    /// A real ask opened (permission, question, plan approval, elicitation): needs you.
    Opens,
    /// An ask is still open and this hook does not answer it (another thread's activity, a
    /// parallel tool call finishing): the status stays as it is.
    Holds,
    /// No ask is open (any more): the hook's usual status applies.
    Clear,
}

/// Keeps `ask` up to date with one hook and says what that means.
/// - `kind`: a `Notification`'s `notification_type`, `message` its text.
/// - `agent`, `tool_use_id`: the hook's `agent_id` (set for a subagent's hooks) and tool call.
///
/// Only a real ask opens one: a permission request (also AskUserQuestion and plan approval,
/// which come as permission requests), a permission notification, an MCP elicitation dialog. An
/// idle reminder ("Claude is waiting for your input") is not one. An ask is answered when its
/// thread moves on (its next tool call, the asked tool's result), when a turn starts or ends,
/// or when the subagent that asked stops.
pub fn ask_step(ask: &mut Option<Ask>, event: &str, kind: &str, message: &str, agent: Option<&str>, tool_use_id: Option<&str>) -> AskStep {
    let same_thread = |a: &Ask| a.agent.as_deref() == agent;
    let same_call = |a: &Ask| a.tool_use_id.is_some() && a.tool_use_id.as_deref() == tool_use_id;
    match event {
        "PermissionRequest" => {
            *ask = Some(Ask { agent: agent.map(str::to_string), tool_use_id: tool_use_id.map(str::to_string) });
            AskStep::Opens
        }
        "Notification" if is_ask_notification(kind, message) => {
            // Usually right after the PermissionRequest of the same dialog: keep what that said.
            ask.get_or_insert_with(|| Ask { agent: agent.map(str::to_string), tool_use_id: None });
            AskStep::Opens
        }
        // The asking thread calls its next tool: the dialog was answered.
        "PreToolUse" => match ask {
            Some(a) if !same_thread(a) && !same_call(a) => AskStep::Holds,
            _ => {
                *ask = None;
                AskStep::Clear
            }
        },
        // A result: the asked call's own one answers it; another call of the same thread only
        // when the ask did not say which call it was about (parallel calls finish while asking).
        "PostToolUse" | "PostToolUseFailure" => match ask {
            Some(a) if !same_call(a) && (!same_thread(a) || a.tool_use_id.is_some()) => AskStep::Holds,
            _ => {
                *ask = None;
                AskStep::Clear
            }
        },
        "SubagentStop" => {
            if ask.as_ref().is_some_and(|a| a.agent.is_some() && same_thread(a)) {
                *ask = None;
            }
            if ask.is_some() { AskStep::Holds } else { AskStep::Clear }
        }
        "UserPromptSubmit" | "Stop" | "StopFailure" | "SessionStart" => {
            *ask = None;
            AskStep::Clear
        }
        _ => {
            if ask.is_some() {
                AskStep::Holds
            } else {
                AskStep::Clear
            }
        }
    }
}

/// A `Notification` that needs the user: a permission dialog or an MCP elicitation (older CLIs
/// send no type; their permission message says so). Idle reminders and the like do not.
pub fn is_ask_notification(kind: &str, message: &str) -> bool {
    match kind {
        "permission_prompt" | "elicitation_dialog" => true,
        "" => message.to_lowercase().contains("permission"),
        _ => false,
    }
}

/// Whether a terminal works: while a command runs in its shell, also one that prints nothing.
#[derive(Default)]
pub struct ShellWork {
    /// When a command was last seen running, and whether that made the terminal "working".
    seen: Option<Instant>,
    busy: bool,
    /// The command that printed a local web address: maybe a server, which mostly waits.
    server: Option<i32>,
}

/// Between two commands of a loop the shell has the terminal for a moment.
const BETWEEN: Duration = Duration::from_millis(700);

impl ShellWork {
    /// A local web address was printed.
    pub fn serves(&mut self, now: Foreground) {
        self.server = now.job().or(self.server);
    }

    /// `prints`: output lately that is not the answer to a key or a new size. `None`: this system
    /// does not say what runs, so the output has to do.
    pub fn look(&mut self, now: Instant, fg: Foreground, prints: bool, running: &Running) -> Option<bool> {
        let lately = self.seen.is_some_and(|t| now.duration_since(t) < BETWEEN);
        match fg {
            Foreground::Unknown => return None,
            // A server waits for requests; a build that printed an address still computes.
            Foreground::Command(job) if self.server == Some(job) => self.busy = prints || running.works(job),
            Foreground::Command(job) if !running.follows(job) => {
                // Only from the second look on: `ls` is not work worth showing.
                self.busy |= lately;
                self.seen = Some(now);
            }
            Foreground::Prompt => self.busy &= lately,
            Foreground::Busy => self.busy = (self.busy && lately) || running.shell_works(),
            // `tail -f`, an editor, a pager, an agent started by hand: they wait unless they print on their own.
            _ => self.busy = prints,
        }
        Some(self.busy)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const S: fn(u64) -> Duration = Duration::from_secs;

    /// Looks once a second for `secs` seconds; `screen(i)` gives the spinner line and the menu.
    fn run(w: &mut Watch, t0: Instant, from: u64, secs: u64, status: AgentStatus, screen: impl Fn(u64) -> (Option<String>, bool)) -> Look {
        let mut last = None;
        for i in from..from + secs {
            let (spinner, menu) = screen(i);
            last = Some(w.observe(t0 + S(i), Shown { spinner, menu, ..Default::default() }, status));
        }
        last.unwrap()
    }

    fn moving(i: u64) -> (Option<String>, bool) {
        (Some(format!("✻ Pondering… ({i}s · ↓ 300 tokens)")), false)
    }

    fn nothing(_: u64) -> (Option<String>, bool) {
        (None, false)
    }

    /// Looks once a second; `shown(i)` gives the whole look.
    fn looks(w: &mut Watch, t0: Instant, from: u64, secs: u64, status: AgentStatus, shown: impl Fn(u64) -> Shown) -> Look {
        (from..from + secs).map(|i| w.observe(t0 + S(i), shown(i), status)).last().unwrap()
    }

    /// Claude Code 2.1 while the answer streams: no spinner row, a footer that says
    /// "esc to interrupt" and never changes, new text in the conversation.
    fn streaming(i: u64) -> Shown {
        Shown { spinner: Some("⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt".into()), busy: true, print: i, menu: false }
    }

    fn quiet(_: u64) -> Shown {
        Shown { print: 99, ..Default::default() }
    }

    #[test]
    fn a_streaming_answer_is_work_although_no_spinner_moves() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = looks(&mut w, t0, 0, 30, AgentStatus::Working, streaming);
        assert_eq!(correct(AgentStatus::Working, S(30), look, false), None, "the footer hint keeps it working");
        // A turn Claude started by itself is seen through the hint too.
        assert_eq!(correct(AgentStatus::Idle, S(30), look, false), Some(AgentStatus::Working));
        // The turn is over: the hint is gone and the conversation stands still.
        let look = looks(&mut w, t0, 30, 5, AgentStatus::Working, quiet);
        assert_eq!(correct(AgentStatus::Working, S(35), look, false), None);
        let look = looks(&mut w, t0, 35, 5, AgentStatus::Working, quiet);
        assert_eq!(correct(AgentStatus::Working, S(40), look, false), Some(AgentStatus::Idle));
    }

    #[test]
    fn a_denied_question_stops_needing_you_after_a_moment() {
        let ask = |_| Shown { menu: true, print: 5, ..Default::default() };
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        looks(&mut w, t0, 0, 5, AgentStatus::Waiting, ask);
        w.answered(t0 + S(5));
        // "Rejected" appears, then nothing: 2 s after the last change, not 8.
        let look = looks(&mut w, t0, 5, 1, AgentStatus::Waiting, quiet);
        assert_eq!(correct(AgentStatus::Waiting, S(5), look, false), None);
        let look = looks(&mut w, t0, 6, 2, AgentStatus::Waiting, quiet);
        assert_eq!(correct(AgentStatus::Waiting, S(7), look, false), Some(AgentStatus::Idle));

        // Allowed: the spinner moves, so it is work.
        let mut w = Watch::new(t0);
        looks(&mut w, t0, 0, 5, AgentStatus::Waiting, ask);
        w.answered(t0 + S(5));
        for i in 5..20 {
            let look = looks(&mut w, t0, i, 1, AgentStatus::Waiting, |i| Shown { spinner: moving(i).0, ..Default::default() });
            assert_ne!(correct(AgentStatus::Waiting, S(i), look, false), Some(AgentStatus::Idle), "second {i}");
        }

        // The answer opened the next question: it still needs you.
        let mut w = Watch::new(t0);
        looks(&mut w, t0, 0, 5, AgentStatus::Waiting, ask);
        w.answered(t0 + S(5));
        let look = looks(&mut w, t0, 5, 10, AgentStatus::Waiting, ask);
        assert_eq!((correct(AgentStatus::Waiting, S(15), look, false), look.answered_for), (None, None));
    }

    #[test]
    fn a_turn_that_just_ended_does_not_flip_back_to_working() {
        // The Stop hook came, the screen still shows the turn for a moment.
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 10, AgentStatus::Working, moving);
        assert_eq!(correct(AgentStatus::Done, S(0), look, false), None);
        assert_eq!(correct(AgentStatus::Done, S(3), look, false), None);
        let look = looks(&mut w, t0, 10, 10, AgentStatus::Working, streaming);
        assert_eq!(correct(AgentStatus::Done, S(1), look, false), None);
        // A sign of work that is still there after the settle time is a new turn.
        assert_eq!(correct(AgentStatus::Done, S(4), look, false), Some(AgentStatus::Working));
    }

    #[test]
    fn the_footer_hint_ends_waiting_only_after_a_seen_dialog() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        // A dialog nobody could read, the footer keeps its hint: it still needs the user.
        let look = looks(&mut w, t0, 0, 20, AgentStatus::Waiting, streaming);
        assert_eq!(correct(AgentStatus::Waiting, S(20), look, false), None);
        // A dialog that was read and is gone, and the answer streams.
        let mut w = Watch::new(t0);
        looks(&mut w, t0, 0, 5, AgentStatus::Waiting, |_| Shown { menu: true, ..Default::default() });
        let look = looks(&mut w, t0, 5, 5, AgentStatus::Waiting, streaming);
        assert_eq!(correct(AgentStatus::Waiting, S(10), look, false), Some(AgentStatus::Working));
    }

    #[test]
    fn new_text_in_the_conversation_alone_keeps_it_working() {
        // A statusline can take the hint away: the growing answer is the only sign left.
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = looks(&mut w, t0, 0, 30, AgentStatus::Working, |i| Shown { print: i, ..Default::default() });
        assert_eq!(correct(AgentStatus::Working, S(30), look, false), None);
        // It does not start work by itself: text also changes when a finished answer is redrawn.
        assert_eq!(correct(AgentStatus::Idle, S(30), look, false), None);
        let look = looks(&mut w, t0, 30, 10, AgentStatus::Working, quiet);
        assert_eq!(correct(AgentStatus::Working, S(40), look, false), Some(AgentStatus::Idle));
    }

    #[test]
    fn an_interrupted_turn_stops_working() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 5, AgentStatus::Working, moving);
        assert_eq!(correct(AgentStatus::Working, S(5), look, false), None, "the spinner moves");
        let look = run(&mut w, t0, 5, 4, AgentStatus::Working, nothing);
        assert_eq!(correct(AgentStatus::Working, S(9), look, false), None, "a short gap is not the end");
        let look = run(&mut w, t0, 9, 6, AgentStatus::Working, nothing);
        assert_eq!(correct(AgentStatus::Working, S(15), look, false), Some(AgentStatus::Idle));
    }

    #[test]
    fn working_without_any_spinner_ends_after_the_calm_time_only() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 4, AgentStatus::Working, nothing);
        assert_eq!(correct(AgentStatus::Working, S(4), look, false), None);
        let look = run(&mut w, t0, 4, 6, AgentStatus::Working, nothing);
        assert_eq!(correct(AgentStatus::Working, S(10), look, false), Some(AgentStatus::Idle));
        // A prompt was just sent in a session that sat idle for an hour: give the spinner time.
        assert_eq!(correct(AgentStatus::Working, S(1), look, false), None);
    }

    #[test]
    fn background_subagents_keep_it_working() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 20, AgentStatus::Working, nothing);
        assert_eq!(correct(AgentStatus::Working, S(20), look, true), None);
        assert_eq!(correct(AgentStatus::Working, S(20), look, false), Some(AgentStatus::Idle));
    }

    #[test]
    fn a_turn_claude_starts_by_itself_counts_as_working() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 2, AgentStatus::Done, moving);
        assert_eq!(correct(AgentStatus::Done, S(100), look, false), None, "one second of spinner is not enough");
        let look = run(&mut w, t0, 2, 2, AgentStatus::Done, moving);
        assert_eq!(correct(AgentStatus::Done, S(100), look, false), Some(AgentStatus::Working));
        assert_eq!(correct(AgentStatus::Idle, S(100), look, false), Some(AgentStatus::Working));
        assert_eq!(correct(AgentStatus::Exited, S(100), look, false), None);
    }

    #[test]
    fn text_that_only_looks_like_a_spinner_is_not_work() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let still = |_: u64| (Some("· Loading…".to_string()), false);
        let look = run(&mut w, t0, 0, 30, AgentStatus::Done, still);
        assert_eq!(look.spinning_for, None);
        assert_eq!(correct(AgentStatus::Done, S(100), look, false), None);
        // And it does not keep a finished turn "working".
        assert_eq!(correct(AgentStatus::Working, S(30), look, false), Some(AgentStatus::Idle));
    }

    #[test]
    fn an_answered_question_goes_back_to_working() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 5, AgentStatus::Waiting, |_| (None, true));
        assert_eq!(correct(AgentStatus::Waiting, S(5), look, false), None);
        let look = run(&mut w, t0, 5, 4, AgentStatus::Waiting, moving);
        assert_eq!(correct(AgentStatus::Waiting, S(9), look, false), Some(AgentStatus::Working));
    }

    #[test]
    fn a_dismissed_dialog_stops_waiting_but_an_unreadable_one_keeps_it() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 30, AgentStatus::Waiting, |_| (None, true));
        assert_eq!(correct(AgentStatus::Waiting, S(30), look, false), None, "the menu is still there");
        let look = run(&mut w, t0, 30, 10, AgentStatus::Waiting, nothing);
        assert_eq!(correct(AgentStatus::Waiting, S(40), look, false), Some(AgentStatus::Idle));

        // A dialog the menu detection never recognised: stay "needs you".
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 60, AgentStatus::Waiting, nothing);
        assert_eq!(correct(AgentStatus::Waiting, S(60), look, false), None);
    }

    #[test]
    fn a_menu_blocks_every_correction() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        let look = run(&mut w, t0, 0, 20, AgentStatus::Working, |i| (moving(i).0, true));
        assert_eq!(correct(AgentStatus::Working, S(20), look, false), None);
        assert_eq!(correct(AgentStatus::Done, S(20), look, false), None);
    }

    #[test]
    fn the_seen_menu_is_forgotten_when_the_session_leaves_waiting() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        run(&mut w, t0, 0, 3, AgentStatus::Waiting, |_| (None, true));
        run(&mut w, t0, 3, 3, AgentStatus::Working, moving);
        let look = run(&mut w, t0, 6, 20, AgentStatus::Waiting, nothing);
        assert!(!look.menu_was_seen);
    }

    /// The owner's screen of 2026-12-11 (Claude Code 2.1.345, terminal mode, background agents):
    /// a safety-check dialog was answered in the terminal and a Bash command runs for a minute.
    /// No hook comes until it ends. `i`: seconds since it began.
    fn owner_screen(i: u64) -> String {
        let rule = "─".repeat(104);
        format!(
            "⏺ Agent \"C: sub-pages on new frame\" finished · 19m 1s\n\n  Read 2 files, ran 1 shell command\n\n⏺ Die Unterseiten sind solide.\n\n✻ Waiting for 1 background agent to finish\n\n⏺ Agent \"A1: shared site frame\" finished · 32m 44s\n\n⏺ Die Startseite ist gebaut.\n\n  Ran 1 shell command\n\n⏺ Nur noch 2,9 GB frei – Jetzt die Startseite:\n\n  Restarting dev server and shoot new landing · {a}s\n  ⎿  $ kill $(lsof -tiTCP:5392 -sTCP:LISTEN) 2>/dev/null; sleep 1; cd\n     /Users/x/apps/web && (npx vite --port 5392 --strictPort --force >\n     (ctrl+b to run in background)\n\n✻ Bunning… ({b}s · ↓ 889 tokens)\n  ⎿  Tip: Use --agent <agent_name> to start a session as one of your agents\n{rule}\n❯ \n{rule}\n  Opus 5.5 (high) · ctx 158k (35%) · NH session $45.52 | weekly 28%\n  ⏵⏵ bypass permissions on · 1 shell · esc to interrupt · ← 1 agent · ↓ to manage\n",
            a = i,
            b = i + 5
        )
    }

    /// The same moment before the answer: the dialog in place of the input box.
    fn owner_dialog(_: u64) -> String {
        let rule = "─".repeat(104);
        format!(
            "⏺ Nur noch 2,9 GB frei – Jetzt die Startseite:\n\n{rule}\n Bash command\n\n   kill $(lsof -tiTCP:5392 -sTCP:LISTEN) 2>/dev/null; sleep 1; rm -f $S/*.png\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. No, and tell Claude what to do differently (esc)\n\n  ⏵⏵ bypass permissions on · 1 shell · esc to interrupt · ← 1 agent · ↓ to manage\n"
        )
    }

    fn shown_of(screen: &str) -> Shown {
        Shown {
            spinner: crate::cv_screen::spinner(screen),
            busy: crate::cv_screen::busy_hint(screen),
            print: crate::cv_screen::conversation_print(screen),
            menu: crate::cv_action::menu_now(screen).is_some(),
        }
    }

    #[test]
    fn a_dialog_answered_in_the_terminal_is_working_while_the_tool_runs() {
        let t0 = Instant::now();
        let mut w = Watch::new(t0);
        // The dialog: needs you, whatever the footer says.
        let look = looks(&mut w, t0, 0, 8, AgentStatus::Waiting, |i| shown_of(&owner_dialog(i)));
        assert!(look.menu);
        assert_eq!(correct(AgentStatus::Waiting, S(8), look, false), None);
        // Answered: the command runs, the spinner and its clock move. No hook says so.
        let look = looks(&mut w, t0, 8, 3, AgentStatus::Waiting, |i| shown_of(&owner_screen(i)));
        assert_eq!(correct(AgentStatus::Waiting, S(11), look, false), Some(AgentStatus::Working));
        // The same without ever reading the dialog (a dialog this code does not know).
        let mut w = Watch::new(t0);
        let look = looks(&mut w, t0, 0, 4, AgentStatus::Waiting, |i| shown_of(&owner_screen(i)));
        assert_eq!(correct(AgentStatus::Waiting, S(4), look, true), Some(AgentStatus::Working));
    }

    /// Plays hooks against `ask_step` the way `Core::on_hook` maps them to a status.
    /// Events: (event, notification_type, agent_id, tool_use_id).
    fn play(steps: &[(&str, &str, Option<&str>, Option<&str>)]) -> (AgentStatus, Option<Ask>) {
        let mut ask = None;
        let mut status = AgentStatus::Idle;
        for (event, kind, agent, id) in steps {
            let step = ask_step(&mut ask, event, kind, "", *agent, *id);
            status = match (*event, step) {
                (_, AskStep::Opens) => AgentStatus::Waiting,
                ("SubagentStop", AskStep::Clear) if status == AgentStatus::Waiting => AgentStatus::Working,
                ("PreToolUse" | "PostToolUse" | "PostToolUseFailure", AskStep::Holds) if status == AgentStatus::Waiting => status,
                ("PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "UserPromptSubmit", _) => AgentStatus::Working,
                ("Stop", _) => AgentStatus::Done,
                _ => status,
            };
        }
        (status, ask)
    }

    const MAIN: Option<&str> = None;

    #[test]
    fn an_idle_reminder_is_never_an_ask() {
        // Background agent wait → idle reminder → the agent finishes → Claude goes on by itself.
        let (status, ask) = play(&[
            ("UserPromptSubmit", "", MAIN, None),
            ("SubagentStart", "", Some("a1"), None),
            ("Stop", "", MAIN, None),
            ("Notification", "idle_prompt", MAIN, None),
        ]);
        assert_eq!((status, ask), (AgentStatus::Done, None));
        let (status, ask) = play(&[
            ("UserPromptSubmit", "", MAIN, None),
            ("SubagentStart", "", Some("a1"), None),
            ("Notification", "idle_prompt", MAIN, None),
            ("SubagentStop", "", Some("a1"), None),
            ("UserPromptSubmit", "", MAIN, None),
            ("PreToolUse", "", MAIN, Some("t1")),
        ]);
        assert_eq!((status, ask), (AgentStatus::Working, None));
        assert!(!is_ask_notification("idle_prompt", "Claude is waiting for your input"));
        assert!(!is_ask_notification("auth_success", "permission granted"));
        assert!(is_ask_notification("elicitation_dialog", ""));
        assert!(is_ask_notification("", "Claude needs your permission to use Bash"));
    }

    #[test]
    fn the_owners_case_by_hooks_alone() {
        // Permission for t1 answered in the terminal; it runs, then its result comes.
        let asked =
            [("UserPromptSubmit", "", MAIN, None), ("PreToolUse", "", MAIN, Some("t1")), ("PermissionRequest", "", MAIN, Some("t1"))];
        let (status, ask) = play(&asked);
        assert_eq!(status, AgentStatus::Waiting);
        assert_eq!(ask, Some(Ask { agent: None, tool_use_id: Some("t1".into()) }));
        let mut done = asked.to_vec();
        done.push(("Notification", "permission_prompt", MAIN, None));
        done.push(("PostToolUse", "", MAIN, Some("t1")));
        assert_eq!(play(&done), (AgentStatus::Working, None));
        // Denied, Claude goes on with another tool.
        let mut denied = asked.to_vec();
        denied.push(("PreToolUse", "", MAIN, Some("t2")));
        assert_eq!(play(&denied), (AgentStatus::Working, None));
        // Denied, the turn ends.
        let mut ended = asked.to_vec();
        ended.push(("Stop", "", MAIN, None));
        assert_eq!(play(&ended), (AgentStatus::Done, None));
    }

    #[test]
    fn another_threads_work_does_not_hide_an_open_ask() {
        // The main conversation asks; a background subagent keeps calling tools.
        let (status, ask) = play(&[
            ("SubagentStart", "", Some("a1"), None),
            ("PreToolUse", "", MAIN, Some("t1")),
            ("PermissionRequest", "", MAIN, Some("t1")),
            ("PreToolUse", "", Some("a1"), Some("s1")),
            ("PostToolUse", "", Some("a1"), Some("s1")),
        ]);
        assert_eq!(status, AgentStatus::Waiting);
        assert!(ask.is_some());
        // A parallel call of the main conversation finishing does not answer it either.
        let (status, _) = play(&[
            ("PreToolUse", "", MAIN, Some("t1")),
            ("PermissionRequest", "", MAIN, Some("t1")),
            ("PostToolUse", "", MAIN, Some("t0")),
        ]);
        assert_eq!(status, AgentStatus::Waiting);
        // A subagent asks; the main conversation's work does not answer it, its own does.
        let sub = [
            ("SubagentStart", "", Some("a1"), None),
            ("PreToolUse", "", Some("a1"), Some("s1")),
            ("PermissionRequest", "", Some("a1"), Some("s1")),
        ];
        let mut main_works = sub.to_vec();
        main_works.push(("PreToolUse", "", MAIN, Some("t5")));
        assert_eq!(play(&main_works).0, AgentStatus::Waiting);
        let mut answered = sub.to_vec();
        answered.push(("PostToolUse", "", Some("a1"), Some("s1")));
        assert_eq!(play(&answered), (AgentStatus::Working, None));
        // The subagent that asked stops: nothing is open any more.
        let mut stopped = sub.to_vec();
        stopped.push(("SubagentStop", "", Some("a1"), None));
        assert_eq!(play(&stopped), (AgentStatus::Working, None));
    }

    #[test]
    fn an_ask_without_a_call_id_ends_with_any_result_of_its_thread() {
        // Older CLIs: only the notification, no PermissionRequest, no call id.
        let (status, ask) = play(&[("PreToolUse", "", MAIN, Some("t1")), ("Notification", "", MAIN, None)]);
        assert_eq!(status, AgentStatus::Working, "a notification without a type or the word permission is not an ask");
        assert!(ask.is_none());
        let mut ask = None;
        assert_eq!(ask_step(&mut ask, "Notification", "", "Claude needs your permission to use Bash", None, None), AskStep::Opens);
        assert_eq!(ask_step(&mut ask, "PostToolUse", "", "", None, Some("t1")), AskStep::Clear);
        assert!(ask.is_none());
        // An elicitation (MCP server asks for input) is an ask too.
        assert_eq!(play(&[("Notification", "elicitation_dialog", MAIN, None)]).0, AgentStatus::Waiting);
    }

    #[test]
    fn a_terminal_works_while_a_command_runs() {
        let t0 = Instant::now();
        let at = |ms: u64| t0 + Duration::from_millis(ms);
        let mut w = ShellWork::default();
        let mut r = Running::default();
        // Printing at the prompt (a redraw, a background job) is not work.
        assert_eq!(w.look(at(0), Foreground::Prompt, true, &r), Some(false));
        // `ls`: gone by the next look.
        assert_eq!(w.look(at(333), Foreground::Command(7), true, &r), Some(false));
        assert_eq!(w.look(at(666), Foreground::Prompt, true, &r), Some(false));
        // `sleep 5`: silent, but it works; a moment after it ends it does not.
        assert_eq!(w.look(at(2000), Foreground::Command(8), false, &r), Some(false));
        assert_eq!(w.look(at(2333), Foreground::Command(8), false, &r), Some(true));
        assert_eq!(w.look(at(7000), Foreground::Command(8), false, &r), Some(true));
        assert_eq!(w.look(at(7333), Foreground::Prompt, false, &r), Some(true));
        assert_eq!(w.look(at(7999), Foreground::Prompt, false, &r), Some(false));
        // A loop of short commands is one job.
        for (i, fg) in
            [Foreground::Command(9), Foreground::Command(10), Foreground::Prompt, Foreground::Command(11)].into_iter().enumerate()
        {
            assert_eq!(w.look(at(9000 + 333 * i as u64), fg, false, &r), Some(i > 0), "look {i}");
        }
        // An editor waits for keys; a dev server works while it builds, not while it waits.
        assert_eq!(w.look(at(20_000), Foreground::Interactive(12), false, &r), Some(false));
        w.serves(Foreground::Command(13));
        assert_eq!(w.look(at(21_000), Foreground::Command(13), true, &r), Some(true));
        assert_eq!(w.look(at(25_000), Foreground::Command(13), false, &r), Some(false));
        // A build that prints an address on the way goes on working (it computes) …
        let job = |id: u32, name: &str, cpu: u64| crate::running::Job::test(id, name, Duration::from_secs(cpu));
        r.look(at(26_000), Some(crate::running::Seen::test(vec![job(14, "make", 0)])));
        w.serves(Foreground::Command(14));
        r.look(at(28_000), Some(crate::running::Seen::test(vec![job(14, "make", 1)])));
        assert_eq!(w.look(at(28_000), Foreground::Command(14), false, &r), Some(true));
        r.look(at(30_000), Some(crate::running::Seen::test(vec![job(14, "make", 1)])));
        assert_eq!(w.look(at(30_000), Foreground::Command(14), false, &r), Some(false));
        // … and `tail -f` only shows what others do.
        r.look(at(31_000), Some(crate::running::Seen::test(vec![job(15, "tail", 0)])));
        for i in 0..5 {
            assert_eq!(w.look(at(31_000 + 333 * i), Foreground::Command(15), false, &r), Some(false));
        }
        // Windows, SSH: the caller goes by the output.
        assert_eq!(w.look(at(30_000), Foreground::Unknown, true, &r), None);
    }
}
