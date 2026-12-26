//! Tests: the service never loses what belongs to the person, and says so when something went wrong.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use na_protocol::*;
use serde_json::{Value, json};

use crate::core::{Core, test_core_in};

fn root() -> PathBuf {
    let d = std::env::temp_dir().join(format!("na-keeps-{}-{}", std::process::id(), rand::random::<u32>()));
    std::fs::create_dir_all(&d).unwrap();
    d.canonicalize().unwrap()
}

fn workspace(core: &Core, id: &str, path: &Path) {
    let w = json!({ "id": id, "name": id, "path": path, "approved": true, "pinned": false, "order": 0, "created_at": 0 });
    core.emit(Event::WorkspaceUpsert { workspace: serde_json::from_value(w).unwrap() });
}

fn names(core: &Core) -> Vec<String> {
    core.read(|s| s.workspaces.iter().map(|w| w.id.clone()).collect())
}

fn put_aside(root: &Path) -> Vec<Vec<u8>> {
    std::fs::read_dir(root)
        .unwrap()
        .flatten()
        .filter(|e| e.file_name().to_string_lossy().contains("unreadable"))
        .map(|e| std::fs::read(e.path()).unwrap())
        .collect()
}

// ───────────── the saved state ─────────────

#[tokio::test]
async fn a_damaged_state_file_costs_nothing_older_than_the_last_start() {
    let root = root();
    let core = test_core_in(root.clone());
    workspace(&core, "one", &root);
    core.save_if_dirty().unwrap();
    // The next start found it in order …
    let core = test_core_in(root.clone());
    workspace(&core, "two", &root);
    core.save_if_dirty().unwrap();
    // … and then the disk lost its end.
    let whole = std::fs::read(root.join("state.json")).unwrap();
    std::fs::write(root.join("state.json"), &whole[..whole.len() / 2]).unwrap();
    let core = test_core_in(root.clone());
    assert_eq!(names(&core), ["one"], "the copy of the last good start");
    workspace(&core, "three", &root);
    core.save_if_dirty().unwrap();
    assert_eq!(put_aside(&root), [&whole[..whole.len() / 2]], "the damaged file is kept");
    assert_eq!(names(&test_core_in(root.clone())), ["one", "three"]);
    std::fs::remove_dir_all(&root).ok();
}

/// The service runs for weeks without a start.
#[tokio::test]
async fn the_copy_is_a_day_old_at_most() {
    let root = root();
    let last = root.join("state.last.json");
    let core = test_core_in(root.clone());
    workspace(&core, "one", &root);
    core.save_if_dirty().unwrap();
    workspace(&core, "two", &root);
    core.save_if_dirty().unwrap();
    assert!(!std::fs::read_to_string(&last).unwrap().contains("\"two\""), "not with every save");
    let f = std::fs::File::options().write(true).open(&last).unwrap();
    f.set_modified(std::time::SystemTime::now() - Duration::from_secs(25 * 3600)).unwrap();
    workspace(&core, "three", &root);
    core.save_if_dirty().unwrap();
    std::fs::write(root.join("state.json"), "").unwrap();
    assert_eq!(names(&test_core_in(root.clone())), ["one", "two", "three"]);
    std::fs::remove_dir_all(&root).ok();
}

/// Back on an older version, which does not know a value the newer one wrote.
#[tokio::test]
async fn one_unknown_value_does_not_cost_the_rest() {
    let root = root();
    let core = test_core_in(root.clone());
    workspace(&core, "one", &root);
    workspace(&core, "two", &root);
    let settings = Settings { resume_on_start: !Settings::default().resume_on_start, ..Default::default() };
    core.emit(Event::SettingsSet { settings: settings.clone() });
    core.save_if_dirty().unwrap();
    let mut v: Value = serde_json::from_slice(&std::fs::read(root.join("state.json")).unwrap()).unwrap();
    v["settings"]["keep_awake"] = json!("from_the_future");
    v["workspaces"][0]["order"] = json!("first");
    let written = serde_json::to_vec(&v).unwrap();
    std::fs::write(root.join("state.json"), &written).unwrap();
    let core = test_core_in(root.clone());
    assert_eq!(names(&core), ["two"]);
    assert_eq!(core.read(|s| s.settings.resume_on_start), settings.resume_on_start);
    core.save_if_dirty().unwrap();
    assert_eq!(put_aside(&root), [written]);
    std::fs::remove_dir_all(&root).ok();
}

#[tokio::test]
async fn a_failed_save_is_tried_again() {
    let root = root();
    let core = test_core_in(root.clone());
    // Nothing can be written where the new file would be put together (as with a full disk).
    std::fs::create_dir(root.join("state.tmp")).unwrap();
    workspace(&core, "one", &root);
    assert!(core.save_if_dirty().is_err());
    std::fs::remove_dir(root.join("state.tmp")).unwrap();
    core.save_if_dirty().unwrap();
    assert_eq!(names(&test_core_in(root.clone())), ["one"]);
    std::fs::remove_dir_all(&root).ok();
}

// ───────────── a client that comes back ─────────────

#[tokio::test]
async fn a_new_start_never_continues_the_events_of_the_one_before() {
    let root = root();
    let before = test_core_in(root.clone());
    for i in 0..60 {
        workspace(&before, &format!("w{i}"), &root);
    }
    let seen = match before.subscribe(None).first {
        ServerMsg::Snapshot { seq, .. } => seq,
        m => panic!("{m:?}"),
    };
    let after = test_core_in(root.clone());
    for i in 0..80 {
        workspace(&after, &format!("n{i}"), &root);
    }
    let sub = after.subscribe(Some(seen));
    assert!(matches!(sub.first, ServerMsg::Snapshot { .. }), "{} events of the new start on top of the old state", sub.replay.len());
    // Within one start it still goes on where it was.
    let ServerMsg::Snapshot { seq, .. } = sub.first else { unreachable!() };
    workspace(&after, "last", &root);
    assert_eq!(after.subscribe(Some(seq)).replay.len(), 1);
    std::fs::remove_dir_all(&root).ok();
}

// ───────────── agents with a worktree ─────────────

fn sh(dir: &Path, line: &str) -> String {
    let out = std::process::Command::new("/bin/sh")
        .args(["-ec", line])
        .current_dir(dir)
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", dir.join("no-config"))
        .output()
        .unwrap();
    assert!(out.status.success(), "{line}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).trim().to_string()
}

struct Agent {
    core: Arc<Core>,
    repo: PathBuf,
    id: Id,
    wt: PathBuf,
    events: tokio::sync::broadcast::Receiver<(u64, Event)>,
}

impl Agent {
    /// A shell in a worktree of its own.
    async fn new() -> Agent {
        let root = root();
        let repo = root.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        sh(
            &repo,
            "git init -q -b main; git config user.name t; git config user.email t@example.invalid; echo one > a.txt; git add .; git commit -qm init",
        );
        let core = test_core_in(root.join("home"));
        workspace(&core, "w", &repo);
        let events = core.subscribe(None).rx;
        let mut a = Agent { core, repo, id: String::new(), wt: PathBuf::new(), events };
        let s =
            a.ask(json!({ "m": "session_start", "p": { "workspace_id": "w", "profile_id": "shell", "worktree": true } })).await.unwrap();
        a.id = s["id"].as_str().unwrap().into();
        a.wt = s["worktree"]["path"].as_str().unwrap().into();
        a
    }

    async fn ask(&self, req: Value) -> Result<Value, ApiError> {
        let me = ClientInfo { kind: ClientKind::Desktop, name: "t".into(), device_id: None };
        self.core.handle(&me, serde_json::from_value(req).unwrap()).await
    }

    async fn on(&self, what: &str) -> Result<Value, ApiError> {
        let key = if what.starts_with("worktree") { "session_id" } else { "id" };
        self.ask(json!({ "m": what, "p": { key: self.id } })).await
    }

    /// Messages that an agent failed.
    async fn errors(&mut self) -> Vec<String> {
        tokio::time::sleep(Duration::from_millis(600)).await;
        let mut out = vec![];
        while let Ok((_, ev)) = self.events.try_recv() {
            if let Event::Attention { kind: AttentionKind::Error, text, .. } = ev {
                out.push(text);
            }
        }
        out
    }
}

#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_merge_that_fails_leaves_the_agent_running() {
    let mut a = Agent::new().await;
    std::fs::write(a.wt.join("a.txt"), "agent\n").unwrap();
    sh(&a.repo, "echo mine > a.txt; git commit -qam mine");
    let e = a.on("worktree_merge").await.unwrap_err();
    assert!(e.code == ErrorCode::Conflict && e.message.contains("a.txt"), "{}", e.message);
    assert_eq!(a.errors().await, [""; 0]);
    assert!(a.core.pty(&a.id).is_ok(), "the agent that should now merge was ended");
    assert_eq!(sh(&a.repo, "cat a.txt; git status --porcelain"), "mine");
    // It does what the message says, and then it works.
    sh(&a.wt, "git merge -q main || true; echo both > a.txt; git commit -qam both");
    a.on("worktree_merge").await.unwrap();
    assert_eq!(sh(&a.repo, "cat a.txt"), "both");
    assert!(!a.wt.exists() && a.core.pty(&a.id).is_err());
    assert_eq!(a.errors().await, [""; 0]);
}

#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_agent_ended_on_request_did_not_fail() {
    let mut a = Agent::new().await;
    for i in 0..12 {
        a.on("session_restart").await.unwrap();
        tokio::time::sleep(Duration::from_millis(60 * (i % 4))).await;
        assert!(a.core.pty(&a.id).is_ok(), "restart {i}: runs, but nobody knows it any more");
    }
    assert_eq!(a.errors().await, [""; 0]);
    a.on("worktree_discard").await.unwrap();
    assert!(!a.wt.exists());
    assert_eq!(a.errors().await, [""; 0]);
}

#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn an_agent_that_cannot_start_leaves_nothing_behind() {
    use std::os::unix::fs::PermissionsExt;
    let a = Agent::new().await;
    let cli = a.repo.with_file_name("cli.sh");
    let write = |text: &str| {
        std::fs::write(&cli, text).unwrap();
        std::fs::set_permissions(&cli, std::fs::Permissions::from_mode(0o755)).unwrap();
    };
    let profile =
        json!({ "id": "p", "name": "p", "engine": "custom", "command": cli, "args": [], "env": {}, "icon": "x", "builtin": false });
    a.ask(json!({ "m": "profile_save", "p": { "profile": profile } })).await.unwrap();
    let start = json!({ "m": "session_start", "p": { "workspace_id": "w", "profile_id": "p", "worktree": true } });
    write("#!/nowhere/sh\n");
    let trees = sh(&a.repo, "git worktree list; git branch");
    assert!(a.ask(start.clone()).await.unwrap_err().message.contains("could not start p"));
    assert_eq!(sh(&a.repo, "git worktree list; git branch"), trees);
    // Started once, and then its program broke: it is over, not running without anybody in it.
    write("#!/bin/sh\nexec cat\n");
    let id = a.ask(start).await.unwrap()["id"].as_str().unwrap().to_string();
    write("#!/nowhere/sh\n");
    a.ask(json!({ "m": "session_restart", "p": { "id": id } })).await.unwrap_err();
    assert!(!a.core.read(|s| s.sessions[&id].alive));
}

/// Somebody is in the middle of a merge of their own: it is not ours to abort.
#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_merge_of_the_person_is_never_aborted() {
    let a = Agent::new().await;
    std::fs::write(a.wt.join("b.txt"), "agent\n").unwrap();
    sh(
        &a.repo,
        "git checkout -qb side; echo side > a.txt; git commit -qam side; git checkout -q main; echo mine > a.txt; git commit -qam mine",
    );
    sh(&a.repo, "git merge -q side || true; echo half resolved > a.txt");
    a.on("worktree_merge").await.unwrap_err();
    assert_eq!(sh(&a.repo, "cat a.txt; test -e .git/MERGE_HEAD && echo merging"), "half resolved\nmerging");
    assert!(a.wt.join("b.txt").exists());
}

/// Several finished agents at once, and one of them from two devices: each goes in once, and nobody hears of git's locks.
#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn merges_at_the_same_time_take_turns() {
    let a = Agent::new().await;
    let mut ids = vec![a.id.clone()];
    std::fs::write(a.wt.join("0.txt"), "x\n").unwrap();
    for i in 1..5 {
        let start = json!({ "m": "session_start", "p": { "workspace_id": "w", "profile_id": "shell", "worktree": true } });
        let s = a.ask(start).await.unwrap();
        std::fs::write(Path::new(s["worktree"]["path"].as_str().unwrap()).join(format!("{i}.txt")), "x\n").unwrap();
        ids.push(s["id"].as_str().unwrap().into());
    }
    let me = ClientInfo { kind: ClientKind::Desktop, name: "t".into(), device_id: None };
    let all = ids.iter().chain([&ids[0]]).map(|id| {
        let (core, me) = (a.core.clone(), me.clone());
        let req = serde_json::from_value(json!({ "m": "worktree_merge", "p": { "session_id": id } })).unwrap();
        tokio::spawn(async move { core.handle(&me, req).await })
    });
    let mut said = vec![];
    for t in all.collect::<Vec<_>>() {
        said.push(t.await.unwrap().unwrap().as_str().unwrap().to_string());
    }
    said.sort();
    assert_eq!(said[0], "It is already merged or closed.");
    assert!(said[1..].iter().all(|m| m == "Merged 1 commit into main."), "{said:?}");
    assert_eq!(sh(&a.repo, "ls; git status --porcelain"), "0.txt\n1.txt\n2.txt\n3.txt\n4.txt\na.txt");
}

/// A second agent in the folder, or the folder opened as a workspace: it stays.
#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_folder_somebody_else_is_in_stays() {
    let a = Agent::new().await;
    workspace(&a.core, "inside", &a.wt);
    let e = a.on("worktree_discard").await.unwrap_err();
    assert!(e.message.contains("nothing was deleted"), "{}", e.message);
    assert!(a.core.pty(&a.id).is_ok(), "the agent was ended all the same");
    a.on("session_close").await.unwrap();
    tokio::time::sleep(Duration::from_millis(800)).await;
    assert!(a.wt.exists(), "removed under the open workspace");
    let left: Vec<WorktreeLeft> = serde_json::from_value(a.ask(json!({ "m": "worktrees_left" })).await.unwrap()).unwrap();
    assert!(left.is_empty(), "offered as unused");
}

/// Closed with work in its folder: it stays, under the agent's name, until somebody says what becomes of it.
#[cfg(unix)]
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_folder_nobody_uses_is_found_and_only_that_one() {
    let a = Agent::new().await;
    let left = async || -> Vec<WorktreeLeft> { serde_json::from_value(a.ask(json!({ "m": "worktrees_left" })).await.unwrap()).unwrap() };
    let path = a.wt.to_str().unwrap().to_string();
    let of = |what: &str, seen: &str| json!({ "m": what, "p": { "path": path, "seen": seen } });
    std::fs::write(a.wt.join("b.txt"), "agent\n").unwrap();
    assert!(left().await.is_empty(), "its agent is still there");
    a.ask(of("worktree_left_discard", "")).await.unwrap_err();
    a.ask(json!({ "m": "session_rename", "p": { "id": a.id, "title": "Fix the login" } })).await.unwrap();
    a.on("session_close").await.unwrap();
    // (Its name is written down a moment later.)
    let mut all = left().await;
    for _ in 0..200 {
        if all.first().is_some_and(|t| t.title.as_deref() == Some("Fix the login")) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
        all = left().await;
    }
    let work = all[0].work.clone().unwrap();
    assert_eq!((all.len(), all[0].title.as_deref(), work.only_here.files), (1, Some("Fix the login"), 1), "{all:?}");
    assert_eq!(a.ask(json!({ "m": "worktrees_left_clear", "p": { "paths": [path] } })).await.unwrap(), 0, "it has work in it");
    // It is not what the person was shown any more.
    std::fs::write(a.wt.join("c.txt"), "agent\n").unwrap();
    a.ask(of("worktree_left_discard", &work.mark)).await.unwrap_err();
    assert!(a.wt.join("c.txt").exists());
    // From a phone: only in approved projects.
    let phone = ClientInfo { kind: ClientKind::Android, name: "p".into(), device_id: None };
    let ask = || a.core.trees_left(&phone).len();
    assert_eq!(ask(), 1);
    a.ask(json!({ "m": "workspace_update", "p": { "id": "w", "approved": false } })).await.unwrap();
    assert_eq!(ask(), 0);
    let said = a.ask(of("worktree_left_merge", "")).await.unwrap();
    assert_eq!(said, "Merged 1 commit into main.");
    assert!(a.repo.join("c.txt").exists() && !a.wt.exists() && left().await.is_empty());
    // One without work goes by itself.
    let start = json!({ "m": "session_start", "p": { "workspace_id": "w", "profile_id": "shell", "worktree": true } });
    let s = a.ask(start).await.unwrap();
    a.ask(json!({ "m": "session_close", "p": { "id": s["id"] } })).await.unwrap();
    let own = Path::new(s["worktree"]["path"].as_str().unwrap());
    for _ in 0..200 {
        if !own.exists() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    assert!(!own.exists());
}
