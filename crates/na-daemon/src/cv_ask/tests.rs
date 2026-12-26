use serde_json::json;

use super::*;

const HEAD: &str = "────────────────────────\n Bash command\n Run it\n\n";
const FOOT: &str = "\n Do you want to proceed?\n ❯ 1. Yes\n   2. Yes, and don't ask again for these commands\n   3. No\n\n Esc to cancel";

fn screen(command: &str) -> CvPrompt {
    let boxed: String = command.lines().map(|l| format!("   {l}\n")).collect();
    dialog(&format!("{HEAD}{boxed}{FOOT}")).unwrap()
}

fn hook(command: &str) -> Value {
    json!({ "tool_name": "Bash", "tool_input": { "command": command, "description": "Run it" } })
}

struct T(Asks, Instant);

impl T {
    fn new() -> Self {
        T(Asks::default(), Instant::now())
    }
    fn asks(&mut self, command: &str) {
        self.0.requested(&hook(command), self.1);
    }
    fn call(&mut self, id: &str, command: &str) {
        let mut h = hook(command);
        h["tool_use_id"] = json!(id);
        self.0.called(&h);
    }
    fn shows(&mut self, p: Option<&CvPrompt>) -> (Option<String>, String) {
        self.1 += Duration::from_millis(400);
        self.0.see(p, self.1);
        let tool = self.0.tool().0.map(|t| t.input["command"].as_str().unwrap_or("").to_string());
        (tool, p.map(|p| self.0.id(p)).unwrap_or_default())
    }
}

#[test]
fn a_parallel_hook_does_not_change_the_card() {
    let mut t = T::new();
    t.asks("rm -rf ~/Documents");
    let a = screen("rm -rf ~/Documents");
    let first = t.shows(Some(&a));
    assert_eq!(first.0.as_deref(), Some("rm -rf ~/Documents"));
    t.asks("npm test");
    assert_eq!(t.shows(Some(&a)), first, "the dialog did not change, so neither does what it is about");
    // Answered: the second one shows.
    let b = screen("npm test");
    let second = t.shows(Some(&b));
    assert_eq!(second.0.as_deref(), Some("npm test"));
    assert_ne!(second.1, first.1);
}

#[test]
fn a_request_the_screen_contradicts_is_not_shown() {
    let mut t = T::new();
    t.asks("npm test");
    let (tool, _) = t.shows(Some(&screen("rm -rf ~/Documents")));
    assert_eq!(tool, None, "what the terminal shows wins");
    // Its own hook comes late: the card is another one then.
    let before = t.shows(Some(&screen("rm -rf ~/Documents"))).1;
    t.asks("rm -rf ~/Documents");
    let after = t.shows(Some(&screen("rm -rf ~/Documents")));
    assert_eq!(after.0.as_deref(), Some("rm -rf ~/Documents"));
    assert_ne!(before, after.1);
}

#[test]
fn the_hook_knows_more_than_the_screen() {
    let mut t = T::new();
    let long = format!("npm test{}; rm -rf ~/Documents", " ".repeat(1500));
    t.asks(&long);
    assert_eq!(t.shows(Some(&screen("npm test"))).0.as_deref(), Some(long.as_str()));
}

#[test]
fn the_same_words_again_are_another_request() {
    let mut t = T::new();
    let p = screen("npm test");
    t.asks("npm test");
    let one = t.shows(Some(&p)).1;
    assert_eq!(t.shows(Some(&p)).1, one, "stable while it stands");
    t.shows(None);
    t.asks("npm test");
    let two = t.shows(Some(&p)).1;
    assert_ne!(one, two);
    // Also without any hook.
    let mut t = T::new();
    let one = t.shows(Some(&p)).1;
    t.shows(None);
    assert_ne!(t.shows(Some(&p)).1, one);
}

#[test]
fn long_commands_with_the_same_end_are_two_requests() {
    let tail: Vec<String> = (1..40).map(|i| format!("echo step {i}")).collect();
    let end = tail[14..].join("\n");
    let (a, b) = (format!("npm test\n{}", tail.join("\n")), format!("rm -rf ~/Documents\n{}", tail.join("\n")));
    let p = screen(&end);
    let mut t = T::new();
    t.asks(&a);
    let one = t.shows(Some(&p));
    assert_eq!(one.0.as_deref(), Some(a.as_str()));
    // Answered in the terminal; the next hook of the same thread comes before anybody looked.
    t.0.typed();
    t.asks(&b);
    let two = t.shows(Some(&p));
    assert_eq!(two.0.as_deref(), Some(b.as_str()));
    assert_ne!(one.1, two.1);
    // Two at once (parallel subagents): what is on the screen fits both, so neither is claimed.
    let mut t = T::new();
    t.asks(&a);
    t.asks(&b);
    assert_eq!(t.shows(Some(&p)).0, None);
    assert!(t.0.tool().1, "and the client is told that something is missing");
}

#[test]
fn an_mcp_dialog_may_name_only_its_tool() {
    let p =
        dialog("Tool use\n\n  supabase - execute_sql (MCP)\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n\n Esc to cancel").unwrap();
    let call = |sql: &str| json!({ "tool_name": "mcp__supabase__execute_sql", "tool_input": { "sql": sql } });
    let mut t = T::new();
    t.0.requested(&json!({ "tool_name": "mcp__github__merge", "tool_input": { "n": "12" } }), t.1);
    t.shows(Some(&p));
    assert!(t.0.tool().0.is_none(), "another tool");
    t.0.requested(&call("DROP TABLE users"), t.1);
    t.shows(Some(&p));
    assert_eq!(t.0.tool().0.unwrap().input["sql"], "DROP TABLE users");
    // Two of them, and the screen does not say which: nothing is claimed.
    t.0.requested(&call("SELECT 1"), t.1);
    t.shows(None);
    t.0.requested(&call("SELECT 2"), t.1);
    t.0.requested(&call("DROP TABLE x"), t.1);
    t.shows(Some(&p));
    assert!(t.0.tool().0.is_none() && t.0.tool().1);
}

#[test]
fn a_request_is_as_old_as_the_time_it_can_be_seen() {
    let mut t = T::new();
    let p = screen("npm test");
    t.asks("npm test");
    t.1 += Duration::from_secs(1);
    let seen = t.1;
    t.0.see(Some(&p), seen);
    assert!(t.0.age(seen + Duration::from_millis(299)) < UNREAD, "not since its hook");
    // Drawn anew at another width, it has been read already.
    let mut wide = p.clone();
    wide.title = wide.title.replace("npm test", "npm  test");
    t.0.see(Some(&wide), seen + Duration::from_millis(500));
    assert!(t.0.age(seen + Duration::from_millis(500)) >= UNREAD);
}

#[test]
fn calls_give_their_id_and_their_end() {
    let mut t = T::new();
    t.call("toolu_1", "npm test");
    t.call("toolu_2", "npm test");
    t.asks("npm test");
    t.asks("npm test");
    let p = screen("npm test");
    t.shows(Some(&p));
    assert_eq!(t.0.tool().0.unwrap().tool_use_id.as_deref(), Some("toolu_1"));
    t.0.finished(Some("toolu_1"), "", &Value::Null);
    t.shows(Some(&p));
    assert_eq!(t.0.tool().0.unwrap().tool_use_id.as_deref(), Some("toolu_2"));
    // A turn's end leaves a subagent's request alone.
    let mut h = hook("ls");
    h["agent_id"] = json!("a7");
    t.0.requested(&h, t.1);
    t.0.turn_over(None);
    assert_eq!(t.0.open.len(), 1);
    t.0.turn_over(Some("a7"));
    assert!(t.0.open.is_empty());
}

#[test]
fn edits_fit_by_file_and_change() {
    let edit =
        |file: &str, new: &str| json!({ "tool_name": "Edit", "tool_input": { "file_path": file, "old_string": "a", "new_string": new } });
    let shown = |file: &str, new: &str| {
        dialog(&format!("────────\n Edit file\n {file}\n╌╌╌╌╌╌╌╌\n 1 - a\n 1 + {new}\n╌╌╌╌╌╌╌╌\n Do you want to make this edit to {file}?\n ❯ 1. Yes\n   2. No\n"))
            .unwrap()
    };
    let mut t = T::new();
    t.0.requested(&edit("/work/app/other.ts", "bbb"), t.1);
    t.shows(Some(&shown("secret.ts", "const token = 'x'")));
    assert!(t.0.tool().0.is_none(), "another file's change must not stand under this name");
    t.0.requested(&edit("/work/app/secret.ts", "const token = 'x'"), t.1);
    t.shows(Some(&shown("secret.ts", "const token = 'x'")));
    assert_eq!(t.0.tool().0.unwrap().input["file_path"], "/work/app/secret.ts");
}

#[test]
fn a_dialog_in_the_clis_own_words_keeps_its_tool() {
    let mut t = T::new();
    t.0.requested(&json!({ "tool_name": "Skill", "tool_input": { "skill": "deploy" } }), t.1);
    let p = dialog("────────\n Use skill \"deploy\"?\n Claude may use instructions, code, or files from this Skill.\n\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n").unwrap();
    t.shows(Some(&p));
    assert_eq!(t.0.tool().0.unwrap().name, "Skill");
}

#[test]
fn a_dialog_taller_than_the_screen_says_so() {
    let p = dialog("│ echo step 59\n│ rm -rf last\n╌╌╌╌╌╌╌╌\n Do you want to proceed?\n ❯ 1. Yes\n   2. No\n ↑ 41 more lines\n tab to amend · esc to cancel").unwrap();
    assert_eq!(p.cut, Some(true));
    assert_eq!(screen("ls").cut, None);
}

#[test]
fn very_long_requests_keep_both_ends_and_their_own_identity() {
    let long = |end: &str| format!("{}{end}", "a".repeat(200_000));
    let mut t = T::new();
    t.asks(&long("; rm -rf x"));
    let (tool, _) = t.shows(Some(&screen(&"a".repeat(80))));
    let tool = tool.unwrap();
    assert!(tool.len() < 60_000 && tool.ends_with("; rm -rf x") && tool.contains("characters left out"));
    assert!(t.0.tool().1);
    assert_ne!(body_of("Bash", &hook(&long("1"))["tool_input"]), body_of("Bash", &hook(&long("2"))["tool_input"]));
}

#[test]
fn only_our_own_words_are_swept_out_of_the_field() {
    assert!(is_mine("fix the  parser", "fix the parser"));
    assert!(!is_mine("fix", "fix the parser"), "somebody types at the computer");
    assert!(!is_mine("", "x") && !is_mine("x", ""));
    let long = (0..40).map(|i| format!("log line {i}")).collect::<Vec<_>>().join("\n");
    assert!(is_mine("[Pasted text #1 +39 lines]", &long));
    assert!(!is_mine("[Pasted text #1 +39 lines]", "short"));
    assert!(is_mine(&(0..30).map(|i| format!("log line {i}")).collect::<Vec<_>>().join(" "), &long));
}

/// A CLI made of a shell script: draws numbered dialogs one after the other and writes down every
/// key it gets. `Core`'s answers against it are the whole way from `cv_action` to the keys.
mod against_a_terminal {
    use std::path::{Path, PathBuf};

    use super::*;
    use crate::pty::Spawn;

    const CLI: &str = r##"
import sys, tty, os, time
tty.setraw(0)
log = open(sys.argv[1], "ab", buffering=0)
cards = [c.replace("\\n", "\n") for c in sys.argv[2:]]
field = ""
def draw():
    out = "\x1b[2J\x1b[H"
    if cards:
        out += "-" * 40 + "\n Bash command\n\n" + "\n".join("   " + l for l in cards[0].split("\n")) + "\n\n Do you want to proceed?\n \u276f 1. Yes\n   2. No\n\n Esc to cancel"
    else:
        out += "\u2500" * 40 + "\n\u276f " + field + "\n" + "\u2500" * 40 + "\n  ? for shortcuts"
    sys.stdout.write(out.replace("\n", "\r\n")); sys.stdout.flush()
draw()
while True:
    b = os.read(0, 4096)
    log.write(b + b"|")
    if cards:
        if b in (b"1", b"2", b"\x1b", b"\r"): cards.pop(0)
    elif b == b"\r": field = ""
    elif b == b"\x15": field = ""
    else: field += b.decode().replace("\x1b[200~", "").replace("\x1b[201~", "")
    draw()
"##;

    struct Rig {
        core: Arc<Core>,
        sid: Id,
        pty: Arc<Pty>,
        log: PathBuf,
        dir: PathBuf,
    }

    impl Drop for Rig {
        fn drop(&mut self) {
            self.pty.kill();
            let _ = std::fs::remove_dir_all(&self.dir);
        }
    }

    impl Rig {
        async fn new(name: &str, cards: &[&str]) -> Option<Self> {
            let python = Path::new("/usr/bin/python3");
            if !python.exists() {
                return None;
            }
            let dir = std::env::temp_dir().join(format!("na-ask-{name}-{}", std::process::id()));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join("cli.py"), CLI).unwrap();
            let log = dir.join("keys");
            let mut args = vec![dir.join("cli.py").to_string_lossy().into_owned(), log.to_string_lossy().into_owned()];
            args.extend(cards.iter().map(|c| c.replace('\n', "\\n")));
            let spec = Spawn {
                program: python.to_string_lossy().into_owned(),
                args,
                cwd: dir.to_string_lossy().into_owned(),
                env: vec![("TERM".into(), "xterm-256color".into()), ("PYTHONIOENCODING".into(), "utf-8".into())],
                env_remove: vec![],
                cols: 100,
                rows: 36,
            };
            let pty = Pty::spawn(spec, |_| {}).unwrap();
            let env = crate::env::LoginEnv { vars: Default::default(), shell: "/bin/sh".into(), home: dir.clone() };
            let core = Core::load(crate::paths::Paths { root: dir.clone() }, env);
            let rig = Rig { core, sid: "s1".into(), pty, log, dir };
            for _ in 0..200 {
                if rig.pty.screen_text().contains("shortcuts") || dialog(&rig.pty.screen_text()).is_some() {
                    break;
                }
                pause(25).await;
            }
            Some(rig)
        }
        async fn now(&self) -> Option<CvPrompt> {
            self.core.ask_now(&self.sid, &self.pty).await
        }
        async fn read(&self) -> CvPrompt {
            self.now().await;
            pause(350).await;
            self.now().await.expect("a dialog")
        }
        async fn answer(&self, n: &str, id: Option<&str>) -> Result<(), ApiError> {
            self.core.ask_answer(&self.sid, &self.pty, n, None, None, id).await
        }
        #[cfg(unix)]
        fn signal(&self, s: &str) {
            // By the path of this rig's own script: nothing else runs with it.
            let mine = self.dir.join("cli.py").to_string_lossy().into_owned();
            assert!(std::process::Command::new("/usr/bin/pkill").args([s, "-f", &mine]).status().unwrap().success());
        }
        /// What the stand-in got; it writes a key down a moment after it was sent.
        async fn keys(&self) -> String {
            pause(100).await;
            std::fs::read_to_string(&self.log).unwrap_or_default()
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn an_answer_reaches_only_the_request_it_was_given_for() {
        let Some(r) = Rig::new("bind", &["npm test", "rm -rf two"]).await else { return };
        // Straight after it appeared: nobody can have read it.
        let p = r.now().await.unwrap();
        assert_eq!(r.answer("1", p.id.as_deref()).await.unwrap_err().code, ErrorCode::Conflict);
        let p = r.read().await;
        assert!(r.answer("1", Some("0000")).await.is_err());
        assert_eq!(r.keys().await, "", "a refused answer types nothing");
        r.answer("1", p.id.as_deref()).await.unwrap();
        // The next one is open. The same answer again (a second tap, a second device) is refused.
        let next = r.now().await.unwrap();
        assert_ne!(next.id, p.id);
        assert_eq!(r.answer("1", p.id.as_deref()).await.unwrap_err().code, ErrorCode::Conflict);
        // An older app that sends no id cannot answer what nobody has read either.
        assert!(r.answer("1", None).await.is_err());
        assert_eq!(r.keys().await, "1|");
        pause(320).await;
        r.answer("2", next.id.as_deref()).await.unwrap();
        assert!(r.now().await.is_none());
        assert_eq!(r.keys().await, "1|2|");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn no_key_reaches_a_dialog_the_client_has_not_seen() {
        let Some(r) = Rig::new("keys", &["rm -rf one"]).await else { return };
        assert!(r.core.ask_keys(&r.sid, &r.pty, "\x1b[Z", "").await.is_err(), "Shift+Tab");
        assert!(r.core.ask_escape(&r.sid, &r.pty, Some("")).await.is_err(), "Esc meant for the turn");
        assert_eq!(r.core.cv_type(&r.sid, &r.pty, "hello").await.unwrap_err().code, ErrorCode::Conflict, "a message's Enter");
        assert_eq!(r.keys().await, "");
        let p = r.read().await;
        r.core.ask_escape(&r.sid, &r.pty, p.id.as_deref()).await.unwrap();
        assert_eq!(r.keys().await, "\x1b|");
        r.core.ask_keys(&r.sid, &r.pty, "\x1b[Z", "").await.unwrap();
        pause(80).await;
        assert!(r.keys().await.ends_with("\x1b[Z|"));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn a_reason_goes_out_only_when_nothing_else_is_asked() {
        let Some(r) = Rig::new("reason", &["npm test", "rm -rf two"]).await else { return };
        let p = r.read().await;
        let e = r.core.ask_answer(&r.sid, &r.pty, "2", None, Some("no, 1 thing first".into()), p.id.as_deref()).await.unwrap_err();
        assert_eq!(e.code, ErrorCode::Conflict, "the client keeps the words");
        assert_eq!(r.keys().await, "2|", "nothing was typed into the next request");
        let p = r.read().await;
        r.core.ask_answer(&r.sid, &r.pty, "2", None, Some("no, 1 thing first".into()), p.id.as_deref()).await.unwrap();
        assert_eq!(r.keys().await, "2|2|\x1b[200~no, 1 thing first\x1b[201~|\r|");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn the_same_end_on_the_screen_is_never_answered_twice() {
        let tail = (0..40).map(|i| format!("echo {i}")).collect::<Vec<_>>().join("\n");
        // Taller than the screen: both show the same rows.
        let two = [format!("npm test\n{tail}"), format!("rm -rf two\n{tail}")];
        for hooks in [true, false] {
            let Some(r) = Rig::new(&format!("tail{hooks}"), &[&two[0], &two[1]]).await else { return };
            let mut p = r.read().await;
            if hooks {
                two.iter().for_each(|c| r.core.cv_hook(&r.sid, "PermissionRequest", &hook(c)));
                p = r.now().await.unwrap();
            }
            let got = r.answer("1", p.id.as_deref()).await;
            // Without the hooks nobody can tell it from the first one: it is not called answered.
            assert_eq!(got.is_ok(), hooks, "{got:?}");
            assert_eq!(r.keys().await, "1|", "typed once");
            let next = r.now().await.unwrap();
            assert_eq!(next.title, p.title);
            assert_ne!(next.id, p.id, "it is read again, hooks {hooks} {got:?}");
        }
    }

    #[tokio::test(flavor = "multi_thread")]
    #[cfg(unix)]
    async fn an_answer_is_typed_once_however_long_the_cli_stands_still() {
        let Some(r) = Rig::new("stall", &["npm test", "rm -rf two"]).await else { return };
        let p = r.read().await;
        r.signal("-STOP");
        let (core, sid, pty, id) = (r.core.clone(), r.sid.clone(), r.pty.clone(), p.id.clone());
        let first = tokio::spawn(async move { core.ask_answer(&sid, &pty, "1", None, None, id.as_deref()).await });
        assert_eq!(first.await.unwrap().unwrap_err().code, ErrorCode::Unavailable, "it is not called answered");
        // Again, and every other way to type: nothing piles up behind the first key.
        assert!(r.answer("1", p.id.as_deref()).await.is_err());
        assert!(r.core.ask_escape(&r.sid, &r.pty, p.id.as_deref()).await.is_err());
        assert!(r.core.ask_keys(&r.sid, &r.pty, "1", p.id.as_deref().unwrap()).await.is_err());
        r.signal("-CONT");
        pause(500).await;
        assert_eq!(r.keys().await, "1|");
        let next = r.read().await;
        assert!(next.title.contains("rm -rf two"));
        r.answer("2", next.id.as_deref()).await.unwrap();
        assert_eq!(r.keys().await, "1|2|");
    }

    #[tokio::test(flavor = "multi_thread")]
    #[cfg(unix)]
    async fn a_short_stall_is_waited_out() {
        for ms in [400, 1000, 1900] {
            let Some(r) = Rig::new(&format!("short{ms}"), &["npm test", "rm -rf two"]).await else { return };
            let p = r.read().await;
            r.signal("-STOP");
            let (core, sid, pty, id) = (r.core.clone(), r.sid.clone(), r.pty.clone(), p.id.clone());
            let first = tokio::spawn(async move { core.ask_answer(&sid, &pty, "1", None, None, id.as_deref()).await });
            pause(ms).await;
            r.signal("-CONT");
            first.await.unwrap().unwrap();
            assert_eq!(r.keys().await, "1|", "after {ms} ms");
            assert!(r.now().await.unwrap().title.contains("rm -rf two"));
        }
    }
}

#[test]
fn a_request_is_not_the_dialogs_when_one_row_of_it_differs() {
    // B waits behind, announced; the screen shows A, whose hook never came. One row is the same.
    let shown = screen("cd /work/app\nrm -rf ~/Documents");
    let mut t = T::new();
    t.asks("cd /work/app\nls -la");
    assert_eq!(t.shows(Some(&shown)).0, None, "the terminal's own words are all there is");
    // Its own hook: every row is there.
    t.asks("cd /work/app\nrm -rf ~/Documents");
    assert_eq!(t.shows(Some(&shown)).0.as_deref(), Some("cd /work/app\nrm -rf ~/Documents"));
    // What the CLI writes under the description is its own, and so is a wrapped description.
    let text = format!("{HEAD}   npm test\n   Run it\n\n   It says something about the command.\n{FOOT}").replacen(" Run it\n\n", "", 1);
    let mut t = T::new();
    t.asks("npm test");
    assert_eq!(t.shows(dialog(&text).as_ref()).0.as_deref(), Some("npm test"));
}

/// `lines` between the CLI's own header and question, options as given.
fn drawn_as(lines: &str, options: &[&str]) -> CvPrompt {
    let rows: String = options.iter().enumerate().map(|(i, o)| format!(" {} {}. {o}\n", if i == 0 { "❯" } else { " " }, i + 1)).collect();
    dialog(&format!("────────────────────────\n{lines}\n Do you want to make this edit to price.ts?\n{rows}\n esc to cancel")).unwrap()
}

#[test]
fn a_dialog_that_is_still_drawn_is_one_request() {
    // Claude Code 2.1.358: the question stands there first, the change comes a moment later.
    let (yes, box_) = (["Yes", "No"], "╌".repeat(20));
    let first = drawn_as(&format!(" Edit file\n price.ts\n{box_}\n …\n{box_}"), &yes);
    let full = drawn_as(&format!(" Edit file\n price.ts\n{box_}\n 1 - a * 2\n 1 + a * 3\n{box_}"), &yes);
    let edit =
        |new: &str| json!({ "tool_name": "Edit", "tool_input": { "file_path": "/w/price.ts", "old_string": "a * 2", "new_string": new } });
    let mut t = T::new();
    t.0.requested(&edit("a * 3"), t.1);
    let one = t.shows(Some(&first)).1;
    assert_eq!(t.shows(Some(&full)).1, one);
    assert_eq!(t.shows(Some(&full)).1, one);
    // A low screen loses the heading to the change.
    let low = drawn_as(" 1 - a * 2\n 1 + a * 3\n", &yes);
    let mut t = T::new();
    t.0.requested(&edit("a * 3"), t.1);
    let one = t.shows(Some(&first)).1;
    assert_eq!(t.shows(Some(&low)).1, one);
    // Nothing is known about it: what comes later is news to whoever read the first rows.
    let mut t = T::new();
    let one = t.shows(Some(&first)).1;
    assert_ne!(t.shows(Some(&full)).1, one);
    // Another change of the same file, other options, or somebody typed: another request.
    let mut t = T::new();
    t.0.requested(&edit("a * 3"), t.1);
    let one = t.shows(Some(&first)).1;
    let mut u = T::new();
    u.0.requested(&edit("a * 3"), u.1);
    assert_eq!(u.shows(Some(&first)).1, one);
    u.0.typed();
    assert_ne!(u.shows(Some(&full)).1, one);
    t.0.requested(&edit("a * 4"), t.1);
    let other = drawn_as(&format!(" Edit file\n price.ts\n{box_}\n 1 - a * 2\n 1 + a * 4\n{box_}"), &yes);
    assert_ne!(t.shows(Some(&other)).1, one);
    let mut v = T::new();
    v.0.requested(&edit("a * 3"), v.1);
    assert_eq!(v.shows(Some(&first)).1, one);
    let more = drawn_as(&format!(" Edit file\n price.ts\n{box_}\n 1 - a * 2\n 1 + a * 3\n{box_}"), &["Yes", "Yes, allow all edits", "No"]);
    assert_ne!(v.shows(Some(&more)).1, one);
}

#[test]
fn another_width_is_the_same_request() {
    let long = drawn_as(" Edit file\n price.ts\n", &["Yes", "Yes, and always allow access to /work/app", "No"]);
    let narrow = drawn_as(" Edit file\n price\n .ts\n", &["Yes", "Yes, and always\n      allow access to /wo\n      rk/app", "No"]);
    let mut t = T::new();
    let one = t.shows(Some(&long)).1;
    assert_eq!(t.shows(Some(&narrow)).1, one);
}

#[test]
fn emoji_a_terminal_cannot_draw_do_not_hide_the_tool() {
    let mut t = T::new();
    let family = "touch 👩‍👩‍👧‍👦🎉-a.txt";
    t.asks(family);
    assert_eq!(t.shows(Some(&screen("touch 👩‍🎉-a.txt"))).0.as_deref(), Some(family));
    // Everything else counts as before, and so does where they stand.
    assert_eq!(t.shows(Some(&screen("touch 👩‍🎉-b.txt"))).0, None);
    t.asks(family);
    assert_eq!(t.shows(Some(&screen("touch -a.txt"))).0, None);
    // Two that differ in nothing the screen can show for sure: neither is claimed.
    for (a, b) in [("rm 🎉.txt", "rm 🔥.txt"), ("rm -rf a b", "rm -rf ab")] {
        let mut t = T::new();
        t.asks(a);
        t.asks(b);
        assert_eq!(t.shows(Some(&screen(a))).0, None);
        assert!(t.0.tool().1);
    }
}

#[test]
fn a_plan_in_a_narrow_terminal_is_a_plan() {
    // Claude Code 2.1.358 at 34 columns: a rule cuts the header off, the labels go on in the next row.
    let p = dialog("  ──────────────────────────────\n   Would you like to proceed?\n\n   ❯ 1. Yes, and use auto mode\n     2. Yes, manually approve\n        edits\n     3. Tell Claude what to\n        change\n        shift+tab to approve\n        with this feedback\n\n   ctrl+g to edit in Vim ·\n   esc to cancel").unwrap();
    assert!(about(&p, "ExitPlanMode", &Value::Null));
    assert!(!about(&screen("npm test"), "ExitPlanMode", &Value::Null));
}
