//! Claude view: more that is read off the CLI's screen. The busy spinner (Claude Code drops
//! "esc to interrupt" when a statusline is configured, so the spinner glyph is what is left),
//! menus without numbers (folder trust, some pickers), checkbox rows and what kind of question
//! a menu is.

use na_protocol::*;

/// The glyphs Claude Code's spinner cycles through.
const SPINNER: &[char] = &['·', '✢', '✳', '✶', '✻', '✽', '*', '∗'];

fn row(l: &str) -> &str {
    l.trim().trim_matches('│').trim()
}

/// "✶ Roosting… (12s · ↓ 300 tokens)" → that text while Claude works. A finished turn's line
/// ("✻ Baked for 14s · done") has no "…" and does not count. A real spinner row wins over a
/// row that only carries "esc to interrupt" (newer CLIs put that hint into the footer).
pub fn spinner(screen: &str) -> Option<String> {
    let rows: Vec<&str> = screen.lines().rev().take(24).map(row).collect();
    rows.iter().find(|t| is_spinner_row(t)).or_else(|| rows.iter().find(|t| t.contains(HINT))).map(|t| t.to_string())
}

const HINT: &str = "esc to interrupt";

/// A spinner glyph, a capitalised verb and "…".
fn is_spinner_row(t: &str) -> bool {
    let mut it = t.chars();
    let Some(g) = it.next() else { return false };
    if !SPINNER.contains(&g) || it.next() != Some(' ') {
        return false;
    }
    let rest: String = it.collect();
    // The verb: a capitalised word (sometimes two) right before the ellipsis.
    let Some(dots) = rest.find('…') else { return false };
    let verb = &rest[..dots];
    !verb.is_empty()
        && verb.chars().count() <= 40
        && verb.chars().next().is_some_and(|c| c.is_uppercase())
        && verb.chars().all(|c| c.is_alphabetic() || c == ' ' || c == '-' || c == '\'')
}

/// A rule of the input box ("────…").
fn is_rule(l: &str) -> bool {
    let t = l.trim();
    t.chars().count() >= 20 && t.chars().all(|c| matches!(c, '─' | '━' | '╌' | '═'))
}

/// The screen cut at the input box: the conversation above it and the footer below it. Without
/// a box everything is conversation.
fn cut(screen: &str) -> (Vec<&str>, Vec<&str>) {
    let lines: Vec<&str> = screen.lines().collect();
    let rules: Vec<usize> = lines.iter().enumerate().filter(|(_, l)| is_rule(l)).map(|(i, _)| i).collect();
    match rules.as_slice() {
        [.., top, bottom] => (lines[..*top].to_vec(), lines[bottom + 1..].to_vec()),
        _ => (lines, Vec::new()),
    }
}

/// The footer under the input box says a turn can be interrupted: Claude works. Claude Code
/// 2.1 shows this for the whole turn, also while the answer streams and no spinner row is drawn.
/// Only the footer counts: the same words in the conversation or in the input mean nothing.
pub fn busy_hint(screen: &str) -> bool {
    cut(screen).1.iter().any(|l| l.contains(HINT))
}

/// A fingerprint of the conversation above the input box: it changes while an answer streams.
/// The input and the footer are left out (typing, a clock in a statusline).
pub fn conversation_print(screen: &str) -> u64 {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    for l in cut(screen).0 {
        l.trim_end().hash(&mut h);
    }
    h.finish()
}

/// "[ ] Option", "[✓] Option", "☒ Option" → (checked, label without the box).
pub fn checkbox(label: &str) -> (Option<bool>, String) {
    for (p, on) in [
        ("[ ]", false),
        ("[✓]", true),
        ("[✔]", true),
        ("[x]", true),
        ("[X]", true),
        ("☐", false),
        ("☒", true),
        ("☑", true),
        ("◯", false),
        ("◉", true),
    ] {
        if let Some(rest) = label.strip_prefix(p) {
            return (Some(on), rest.trim().to_string());
        }
    }
    (None, label.to_string())
}

/// Choosing this option makes the CLI ask for typed text.
pub fn wants_text(label: &str) -> bool {
    let l = label.to_lowercase();
    l.contains("tell claude what to do")
        || l.starts_with("type something")
        || l.starts_with("type here")
        || l == "other"
        || l.contains("tell claude what to change")
}

fn pointer(t: &str) -> Option<&str> {
    t.strip_prefix('❯').or_else(|| t.strip_prefix('›')).map(str::trim_start)
}

/// A menu without numbers: a `❯` row and its siblings at the same indent, with a key hint below
/// ("Enter to confirm · Esc to cancel"). Options answer with arrow keys: `nav` is the number of
/// Down presses from the highlighted row (negative: Up).
pub fn detect_menu(screen: &str) -> Option<CvPrompt> {
    let lines: Vec<&str> = screen.lines().collect();
    let last = lines.iter().rposition(|l| !row(l).is_empty())?;
    let from = last.saturating_sub(30);
    let hint = (from..=last).rev().find(|&i| {
        let t = row(lines[i]).to_lowercase();
        t.contains("enter to confirm") || t.contains("enter to select") || t.contains("↑/↓") || t.contains("↑↓")
    })?;
    // The highlighted row above the hint.
    let sel = (from..hint).rev().take(20).find(|&i| pointer(row(lines[i])).is_some_and(|r| !r.is_empty()))?;
    let text_col = {
        let l = lines[sel];
        let p = l.find(['❯', '›'])?;
        l[..p].chars().count() + 2
    };
    let lead = |l: &str| l.chars().take_while(|c| *c == ' ' || *c == '│').count();
    let is_sib = |l: &str| !row(l).is_empty() && pointer(row(l)).is_none() && lead(l) == text_col;
    // A dimmed line under an option (deeper indent) describes it.
    let is_desc = |l: &str| !row(l).is_empty() && pointer(row(l)).is_none() && lead(l) > text_col;
    let mut start = sel;
    while start > from && (is_sib(lines[start - 1]) || is_desc(lines[start - 1])) {
        start -= 1;
    }
    while start < sel && !is_sib(lines[start]) {
        start += 1;
    }
    let mut end = sel;
    while end + 1 < hint && (is_sib(lines[end + 1]) || is_desc(lines[end + 1])) {
        end += 1;
    }
    let mut options: Vec<CvOption> = vec![];
    let mut sel_ix = 0i32;
    for (i, l) in lines.iter().enumerate().take(end + 1).skip(start) {
        let l = *l;
        if i != sel && is_desc(l) {
            if let Some(o) = options.last_mut() {
                let d = row(l).to_string();
                o.description = Some(match o.description.take() {
                    Some(p) => format!("{p}\n{d}"),
                    None => d,
                });
            }
            continue;
        }
        let t = row(l);
        let label = pointer(t).unwrap_or(t);
        let (checked, label) = checkbox(label);
        let label = label.trim_end_matches('│').trim().to_string();
        if i == sel {
            sel_ix = options.len() as i32;
        }
        options.push(CvOption {
            n: String::new(),
            selected: i == sel,
            checked,
            text: wants_text(&label).then_some(true),
            label,
            ..Default::default()
        });
    }
    if options.len() < 2 {
        return None;
    }
    for (k, o) in options.iter_mut().enumerate() {
        o.nav = Some(k as i32 - sel_ix);
    }
    // The question: the text lines above, up to a rule (the box's top edge).
    let mut title: Vec<String> = vec![];
    for l in lines[..start].iter().rev().take(16) {
        let t = row(l);
        if !t.is_empty() && t.chars().all(|c| "─━═╌╍┄┅┈┉╭╮╰╯-".contains(c)) {
            break;
        }
        if t.is_empty() && (title.is_empty() || title.last().is_some_and(String::is_empty)) {
            continue;
        }
        title.push(t.to_string());
    }
    while title.last().is_some_and(String::is_empty) {
        title.pop();
    }
    title.reverse();
    Some(CvPrompt { title: title.join("\n"), options, ..Default::default() })
}

/// The line the user types into: a pointer at its start, with or without words behind it.
pub fn input_field(l: &str) -> bool {
    let t = row(l);
    t.starts_with(['❯', '›']) || t == ">" || t.starts_with("> ")
}

/// Is the menu `p` one that an agent without hooks waits at? Its screen is all there is to go by, and
/// a list typed into the input field looks just like a menu. A real one is the last thing on the
/// screen, or says which key answers it: in a line below ("Press enter to confirm or esc to cancel")
/// or in a row ("No, suggest changes (esc)").
pub fn agent_waits(screen: &str, p: &CvPrompt) -> bool {
    let key = |l: &str| {
        let l = l.to_lowercase();
        // "esc to interrupt", "(esc to cancel, 12s)": that is an agent at work.
        let l = l.replace("esc to interrupt", "").replace("esc to cancel, ", "");
        l.contains('↑') || l.split(|c: char| !c.is_alphanumeric()).any(|w| matches!(w, "enter" | "esc" | "escape"))
    };
    let Some(end) = p.options.last() else { return false };
    let last = end.description.as_deref().and_then(|d| d.lines().last()).unwrap_or(&end.label);
    let lines: Vec<&str> = screen.lines().collect();
    let below = &lines[lines.iter().rposition(|l| l.contains(last)).map_or(0, |i| i + 1)..];
    // (Numbered menus were asked this when they were read.)
    if end.n.is_empty() && below.iter().any(|l| input_field(l)) {
        return false;
    }
    let rule = |l: &str| row(l).chars().all(|c| "─━═╭╮╰╯┌┐└┘ ".contains(c));
    below.iter().all(|l| rule(l)) || below.iter().any(|l| key(l)) || p.options.iter().any(|o| o.label.contains("(esc)"))
}

/// A prompt's fingerprint: its title and option labels as shown (not the highlighted row or the
/// checkbox state), FNV-1a, hex. The same screen always gives the same id.
pub fn fingerprint(p: &CvPrompt) -> String {
    let norm = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut h: u64 = 0xcbf29ce484222325;
    let mut eat = |s: &str| {
        for b in s.bytes().chain([0u8]) {
            h = (h ^ b as u64).wrapping_mul(0x100000001b3);
        }
    };
    eat(&norm(&p.title));
    for o in &p.options {
        eat(&o.n);
        eat(&norm(&o.label));
        eat(&norm(o.description.as_deref().unwrap_or("")));
    }
    format!("{h:016x}")
}

/// An option's words in one line. (In a narrow terminal a label goes on in the next rows, which are
/// read as the option's description.)
pub fn whole_label(o: &CvOption) -> String {
    [o.label.as_str(), o.description.as_deref().unwrap_or("")].join(" ").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// What a menu asks, from its words (the hooks and the pending tool call refine this).
pub fn classify(p: &CvPrompt) -> &'static str {
    // The labels as they stand; if they say nothing, with the rows below them.
    match classify_by(p, |o| o.label.clone()) {
        "menu" => classify_by(p, whole_label),
        kind => kind,
    }
}

fn classify_by(p: &CvPrompt, words: impl Fn(&CvOption) -> String) -> &'static str {
    let title = p.title.to_lowercase();
    let labels: Vec<String> = p.options.iter().map(|o| words(o).to_lowercase()).collect();
    let any = |n: &str| labels.iter().any(|l| l.contains(n));
    if any("keep planning") || any("auto-accept edits") && title.contains("plan") || title.contains("ready to code") {
        "plan"
    } else if any("don't ask again") || any("don\u{2019}t ask again") || title.contains("do you want to") || any("allow") && any("deny") {
        "permission"
    } else if any("type something") || any("chat about this") || p.options.iter().any(|o| o.checked.is_some()) {
        "question"
    } else if title.contains("trust") || labels.len() == 2 && (labels[0].starts_with("yes") || labels[0].starts_with("no")) {
        "confirm"
    } else {
        "menu"
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Claude Code 2.1.340 while an answer streams: no spinner row, only the footer hint.
    const STREAMING: &str = "  again and turn the great lens in its slow, patient rotation.\n\n────────────────────────\n❯ \n────────────────────────\n  ⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt\n       a notice";
    const FINISHED: &str = "  behind her like water.\n\n✻ Worked for 32s · done 5:25 PM\n\n────────────────────────\n❯ \n────────────────────────\n  ⏵⏵ auto mode on (shift+tab to cycle)";

    #[test]
    fn the_footer_hint_means_busy_and_only_the_footer() {
        assert!(busy_hint(STREAMING));
        assert!(!busy_hint(FINISHED));
        // The words in the conversation or typed into the input are not the hint.
        let quoted = "  press esc to interrupt the run\n\n────────────────────────\n❯ esc to interrupt\n────────────────────────\n  ⏵⏵ auto mode on (shift+tab to cycle)";
        assert!(!busy_hint(quoted));
        assert!(!busy_hint("✻ Thinking… (12s · esc to interrupt)\n❯ "));
    }

    #[test]
    fn the_conversation_print_ignores_the_input_and_the_footer() {
        let typed = STREAMING.replace("❯ ", "❯ hello").replace("a notice", "12:41:07");
        assert_eq!(conversation_print(STREAMING), conversation_print(&typed));
        let more = STREAMING.replace("patient rotation.", "patient rotation. The light");
        assert_ne!(conversation_print(STREAMING), conversation_print(&more));
    }

    #[test]
    fn spinner_with_and_without_the_hint() {
        let busy = "● Counting\n\n✶ Roosting… \n\n────\n❯ \n────\n  Haiku · ctx 26k (3%)\n  ⏵⏵ bypass permissions on (shift+tab to cycle)";
        assert_eq!(spinner(busy).as_deref(), Some("✶ Roosting…"));
        let old = "✻ Thinking… (12s · esc to interrupt)\n❯ ";
        assert_eq!(spinner(old).as_deref(), Some("✻ Thinking… (12s · esc to interrupt)"));
        let done = "✻ Baked for 14s · done 12:40 PM\n\n────\n❯ \n────\n  ⏵⏵ bypass permissions on (shift+tab to cycle)";
        assert_eq!(spinner(done), None);
        // Claude Code 2.1: the hint sits in the footer, the spinner row above the box wins.
        let new = "❯ Write a story\n\n· Enchanting… (2s · ↓ 159 tokens · thinking)\n\n────────────────────────\n❯ \n────────────────────────\n  ⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt";
        assert_eq!(spinner(new).as_deref(), Some("· Enchanting… (2s · ↓ 159 tokens · thinking)"));
        assert!(is_spinner_row("· Shimmying… (3s · ↓ 12 tokens)"));
        assert!(!is_spinner_row("* a list item… that trails"));
        assert!(!is_spinner_row("● Done…"));
    }

    #[test]
    fn trust_dialog_without_numbers() {
        let s = "╭────────╮\n│ Do you trust the files in this folder?\n│\n│ /tmp/x\n│\n│ ❯ No, exit\n│   Yes, I trust this folder\n│\n│ Enter to confirm · Esc to cancel\n╰────────╯";
        let p = detect_menu(s).unwrap();
        assert_eq!(p.options.len(), 2);
        assert_eq!((p.options[0].label.as_str(), p.options[0].selected, p.options[0].nav), ("No, exit", true, Some(0)));
        assert_eq!((p.options[1].label.as_str(), p.options[1].nav), ("Yes, I trust this folder", Some(1)));
        assert_eq!(p.title, "Do you trust the files in this folder?\n\n/tmp/x");
        assert_eq!(classify(&p), "confirm");
        let r = "Rewind\n\n  ❯ fix the bug\n      2 files changed\n    add a test\n      No code changes\n    (current)\n\n  Enter to continue · Esc to exit · ↑/↓ to navigate";
        let p = detect_menu(r).unwrap();
        let labels: Vec<_> = p.options.iter().map(|o| (o.label.as_str(), o.nav, o.description.as_deref())).collect();
        assert_eq!(
            labels,
            vec![
                ("fix the bug", Some(0), Some("2 files changed")),
                ("add a test", Some(1), Some("No code changes")),
                ("(current)", Some(2), None)
            ]
        );
        // The input box is not a menu.
        assert!(detect_menu("────\n❯ hello\n────\n  ⏵⏵ bypass permissions on (shift+tab to cycle)").is_none());
    }

    #[test]
    fn checkboxes_and_kinds() {
        assert_eq!(checkbox("[ ] Red"), (Some(false), "Red".into()));
        assert_eq!(checkbox("[✓] Blue"), (Some(true), "Blue".into()));
        assert_eq!(checkbox("Plain"), (None, "Plain".into()));
        assert!(wants_text("No, and tell Claude what to do differently (esc)"));
        assert!(wants_text("Type something."));
        let opt = |l: &str| CvOption { n: "1".into(), label: l.into(), ..Default::default() };
        let perm = CvPrompt {
            title: "Bash command\nls\nDo you want to proceed?".into(),
            options: vec![opt("Yes"), opt("Yes, and don't ask again for ls"), opt("No")],
            ..Default::default()
        };
        assert_eq!(classify(&perm), "permission");
        let plan = CvPrompt {
            title: "Would you like to proceed?".into(),
            options: vec![opt("Yes, and auto-accept edits"), opt("No, keep planning")],
            ..Default::default()
        };
        assert_eq!(classify(&plan), "plan");
        let q = CvPrompt { title: "Which color?".into(), options: vec![opt("Red"), opt("Type something.")], ..Default::default() };
        assert_eq!(classify(&q), "question");
        let m = CvPrompt { title: "Select model".into(), options: vec![opt("Default"), opt("Opus"), opt("Haiku")], ..Default::default() };
        assert_eq!(classify(&m), "menu");
        // The fingerprint ignores the highlight and whitespace, not the words.
        let mut moved = m.clone();
        moved.options[0].selected = true;
        moved.title = "Select  model".into();
        assert_eq!(fingerprint(&m), fingerprint(&moved));
        assert_ne!(fingerprint(&m), fingerprint(&perm));
        assert_eq!(fingerprint(&m).len(), 16);
    }

    /// Screens of agents without hooks, as Codex 0.177 and Gemini CLI draw them (their own snapshot
    /// tests), OpenCode 2.2 and Aider. `Some(n)`: it waits, with `n` options.
    #[test]
    fn an_agent_without_hooks_waits_at_a_menu_and_not_at_a_list() {
        let ask = |s: &str| crate::cv_action::menu_now(s).filter(|p| agent_waits(s, p)).map(|p| p.options.len());
        let codex = |s: &str| format!("{s}\n\n› Ask Codex to do anything\n\n  gpt-5.4-codex high · 87% context left");
        let asks = [
            (
                "codex command",
                "  Would you like to run the following command?\n\n  Reason: it writes outside the folder\n\n  $ touch /tmp/x\n\n› 1. Yes, proceed (y)\n  2. Yes, and don't ask again for commands that start with `touch` (p)\n  3. No, and tell Codex what to do differently (esc)\n\n  Press enter to confirm or esc to cancel",
                3,
            ),
            (
                "codex question",
                "  Question 1/1 (1 unanswered)\n  Choose an option.\n\n  › 1. Option 1           First choice.\n    2. Option 2           Second choice.\n    3. None of the above  Optionally, add details in notes (tab)\n\n  tab to add notes | enter to submit answer | esc to interrupt",
                3,
            ),
            (
                "codex plan",
                "  Implement this plan?\n\n\n› 1. Yes, implement this plan          Switch to Default and start coding\n  2. No, stay in Plan mode             Continue planning with the model\n\n  enter select · esc back",
                2,
            ),
            (
                "codex, highlight moved, a sent list above",
                "› 1. fix the login\n  2. add a test\n\n• I need to run the tests.\n\n  Would you like to run the following command?\n\n  $ npm test\n\n  1. Yes, proceed (y)\n› 2. No, and tell Codex what to do differently (esc)\n\n  Press enter to confirm or esc to cancel",
                2,
            ),
            (
                "codex, no key line",
                "  Chat paused as a precaution\n  Review what we detected before deciding to continue.\n\n› 1. Review findings\n  2. New chat\n  3. Resume another chat\n",
                3,
            ),
            (
                "codex, notes to an answer",
                "  Choose an option.\n\n  › 1. Option 1  First choice.\n    2. Option 2  Second choice.\n\n  › Add notes\n\n  tab or esc to clear notes | enter to submit answer",
                2,
            ),
            (
                "gemini tool",
                "╭──────────────────────────────────────╮\n│ ? Shell  touch x                     │\n│ Allow execution of [touch]?          │\n│                                      │\n│ ● 1. Allow once                      │\n│   2. Allow for this session          │\n│   3. No, suggest changes (esc)       │\n╰──────────────────────────────────────╯\n\n ~/shop   no sandbox   gemini-3-pro",
                3,
            ),
            (
                "gemini question",
                "╭──────────────────────────────────────╮\n│ Select your preferred language:      │\n│                                      │\n│   1.  TypeScript                     │\n│ ● 2.  JavaScript                     │\n│                                      │\n│ Enter to submit · Esc to cancel      │\n╰──────────────────────────────────────╯",
                2,
            ),
        ];
        for (name, s, n) in asks {
            assert_eq!(ask(s), Some(n), "{name}");
        }
        let lists = [
            ("codex, a sent list", codex("› 1. fix the login\n  2. add a test\n\n• Done. Both are in.")),
            ("codex, a sent list and nothing yet", codex("› 1. fix the login\n  2. add a test")),
            ("codex, a list being typed", "• Done.\n\n› 1. fix the login\n  2. add a test\n\n  gpt-5.4-codex high · 87% context left".to_string()),
            ("codex, a list being typed while it works", "• Working (12s • esc to interrupt)\n\n› 1. fix the login\n  2. add a test\n\n  tab to queue message".to_string()),
            ("codex, a quote", codex("• You wrote:\n\n  > 1. fix the login\n  > 2. add a test")),
            ("a quote at the very end, with a key", "You wrote:\n\n> 1. press enter\n> 2. press esc\n\nenter to send".to_string()),
            ("gemini, a sent list", "▄▄▄▄▄▄▄▄▄▄▄▄\n > 1. fix the login\n   2. add a test\n▀▀▀▀▀▀▀▀▀▀▀▀\n╭──────────────────────────────╮\n│ > Type your message or @path │\n╰──────────────────────────────╯\n ~/shop   no sandbox   gemini-3-pro".to_string()),
            ("gemini, a sent list, the field hidden", " > 1. fix the login\n   2. add a test\n\n⠏ Thinking... (esc to cancel, 12s)\n\n ~/shop   no sandbox   gemini-3-pro".to_string()),
            ("gemini, a list as its answer", "✦ Two steps:\n\n● 1. fix the login\n  2. add a test\n\n > Type your message or @path (esc)".to_string()),
            ("opencode, a sent list", "┃  1. fix the login\n┃  2. add a test\n\n   Done.\n\n┃\n┃  Build  GPT-5.4 OpenAI\n╹▀▀▀▀▀▀▀▀\n   tab agents  ctrl+p commands".to_string()),
            ("aider, a pasted list", "> 1. fix the login\n> 2. add a test\n\nTokens: 2.1k sent, 310 received.\n────────────\n> ".to_string()),
            ("aider, a list in two lines", "────────────\n> 1. fix the login\n  2. add a test\n\nTokens: 2.1k sent, 310 received.\n────────────\n> ".to_string()),
        ];
        for (name, s) in &lists {
            assert_eq!(ask(s), None, "{name}");
        }
        // The chat (Claude) reads the same screens: a sent list above the field is no question there either.
        assert!(
            crate::cv_action::menu_now("❯ 1. fix the login\n  2. add a test\n\n⏺ Done.\n────────\n❯ \n────────\n  ? for shortcuts")
                .is_none()
        );
    }
}
