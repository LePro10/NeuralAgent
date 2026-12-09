//! Keeps a Claude session's status honest against what its screen shows.
//!
//! Hooks say when a turn starts and ends, but not always: Esc ends a turn without a `Stop`, a
//! turn Claude starts by itself (a background task reported back) has no `UserPromptSubmit`, a
//! permission dialog closed with Esc sends nothing, an answered question sends nothing until the
//! next tool. Left alone, such a session shows "working" for days (and keeps the computer awake)
//! or works without anyone seeing it.
//!
//! The screen knows better: while Claude works the CLI draws a spinner line that changes every
//! second (the glyph, the timer, the token count); while it asks, a menu. `Watch` remembers the
//! spinner between looks, `correct` says which status the session should have. Pure, tested here;
//! `Core::tick` does the looking (about once a second per session).

use std::time::{Duration, Instant};

use na_protocol::AgentStatus;

/// No moving spinner for this long: the turn is over.
pub const CALM: Duration = Duration::from_secs(8);
/// A spinner that moved for this long: Claude works.
pub const SPIN: Duration = Duration::from_secs(2);
/// A spinner line that did not change for this long is not a spinner (text that looks like one).
const STILL: Duration = Duration::from_secs(3);
/// Subagents count as running only while hooks keep coming (a lost `SubagentStop` must not pin
/// the session to "working").
pub const SUBAGENT_QUIET: Duration = Duration::from_secs(600);

/// What one look at the screen gives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Look {
    /// How long the spinner has been moving without a break.
    pub spinning_for: Option<Duration>,
    /// How long since the spinner last moved (since the watch began, if it never did).
    pub calm_for: Duration,
    /// A menu is on screen right now.
    pub menu: bool,
    /// A menu was on screen at some point while the session has been waiting.
    pub menu_was_seen: bool,
}

/// Spinner memory of one session.
#[derive(Debug)]
pub struct Watch {
    born: Instant,
    text: Option<String>,
    moved: Option<Instant>,
    spinning_since: Option<Instant>,
    menu_seen: bool,
    /// When the screen was last read.
    pub looked: Option<Instant>,
}

impl Watch {
    pub fn new(now: Instant) -> Self {
        Self { born: now, text: None, moved: None, spinning_since: None, menu_seen: false, looked: None }
    }

    /// Takes one look: the spinner line on screen (if any), whether a menu shows, the status now.
    pub fn observe(&mut self, now: Instant, spinner: Option<String>, menu: bool, status: AgentStatus) -> Look {
        self.looked = Some(now);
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
        Look {
            spinning_for: self.spinning_since.map(|t| now.duration_since(t)),
            calm_for: now.duration_since(self.moved.unwrap_or(self.born)),
            menu,
            menu_was_seen: self.menu_seen,
        }
    }
}

/// The status a hooks-driven Claude session should have instead of `status`, if the screen
/// disagrees with it.
/// - `in_status`: how long it has had `status`.
/// - `background`: subagents are running in the background (their hooks keep coming); the CLI
///   shows no spinner for them, and the session still counts as working.
pub fn correct(status: AgentStatus, in_status: Duration, look: Look, background: bool) -> Option<AgentStatus> {
    let spinning = !look.menu && look.spinning_for.is_some_and(|d| d >= SPIN);
    let calm = !look.menu && look.calm_for >= CALM && in_status >= CALM;
    match status {
        // The turn ended without a Stop hook (Esc). Not "done": nobody is told about it.
        AgentStatus::Working if calm && !background => Some(AgentStatus::Idle),
        // The question was answered and Claude went on without a tool call.
        AgentStatus::Waiting if spinning => Some(AgentStatus::Working),
        // The dialog was there and is gone, and nothing runs: it was dismissed. Only when the
        // menu was seen at all: a dialog this code cannot read must not lose its "needs you".
        AgentStatus::Waiting if calm && look.menu_was_seen => Some(AgentStatus::Idle),
        // Claude started a turn by itself, or the hook that says so never came.
        AgentStatus::Done | AgentStatus::Idle | AgentStatus::Error if spinning => Some(AgentStatus::Working),
        _ => None,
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
            last = Some(w.observe(t0 + S(i), spinner, menu, status));
        }
        last.unwrap()
    }

    fn moving(i: u64) -> (Option<String>, bool) {
        (Some(format!("✻ Pondering… ({i}s · ↓ 300 tokens)")), false)
    }

    fn nothing(_: u64) -> (Option<String>, bool) {
        (None, false)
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
}
