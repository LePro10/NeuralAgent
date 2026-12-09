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

/// No sign of work for this long (no moving spinner, no footer hint, no new text in the
/// conversation): the turn is over.
pub const CALM: Duration = Duration::from_secs(8);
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
            looked: None,
        }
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
        let last = [self.moved, self.busy_last, self.changed].into_iter().flatten().max();
        Look {
            spinning_for: self.spinning_since.map(|t| now.duration_since(t)),
            hint_for: self.busy_since.map(|t| now.duration_since(t)),
            calm_for: now.duration_since(last.unwrap_or(self.born)),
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
        // Claude started a turn by itself, or the hook that says so never came.
        AgentStatus::Done | AgentStatus::Idle | AgentStatus::Error if spinning || hinted => Some(AgentStatus::Working),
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
}
