//! The end of an agent's own folder: what is in it and nowhere else, merging it into the branch it
//! came from, throwing it away, and the ones nobody uses any more (Settings → Workspaces).
//!
//! Two rules: whatever cannot be checked counts as work (D128), and only folders NeuralAgent made
//! are looked at: they lie in `.neuralagent/worktrees` of their project and carry our note (older
//! ones: our branch of the same name).

use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant, UNIX_EPOCH};

use anyhow::{Context, Result, bail};
use na_protocol::{
    ApiError, ClientInfo, ClientKind, ErrorCode, Id, Session, WorktreeInfo, WorktreeLeft, WorktreeLoss, WorktreeSize, WorktreeWork,
};
use serde::{Deserialize, Serialize};

use crate::core::{Core, blocking, err};
use crate::git::{WORKTREE_DIR, changes, git, git_or_output, identity, parse_summary, uncommitted};

/// Our note in git's own folder for the worktree (`.git/worktrees/<name>/`): git leaves it alone and
/// removes it together with the worktree.
const NOTE: &str = "neuralagent.json";
/// Folders that programs make again by themselves. Everything else that git ignores may be somebody's.
const MADE_AGAIN: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "build",
    ".next",
    ".nuxt",
    ".svelte-kit",
    ".turbo",
    ".vite",
    ".parcel-cache",
    ".cache",
    ".gradle",
    ".venv",
    "venv",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "coverage",
    ".DS_Store",
    "Thumbs.db",
];

/// The same lines were changed on both sides. Everything is as it was; the agent can solve it.
#[derive(Debug)]
pub struct Conflict(String);
impl std::fmt::Display for Conflict {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}
impl std::error::Error for Conflict {}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct Note {
    base: String,
    branch: String,
    #[serde(default)]
    from: Option<String>,
    /// What the agent was called when it was closed.
    #[serde(default)]
    title: Option<String>,
    /// The data folder of the service that made it: another one's agents may be working in it.
    #[serde(default)]
    home: Option<PathBuf>,
}

/// A folder that NeuralAgent made.
#[derive(Debug, Clone)]
pub struct Tree {
    pub info: WorktreeInfo,
    pub title: Option<String>,
    /// Git's own folder for it.
    admin: PathBuf,
}

fn branch_there(repo: &Path, name: &str) -> bool {
    git(repo, &["show-ref", "--verify", "-q", &format!("refs/heads/{name}")]).is_ok()
}

/// The branch checked out in `dir`; none when it stands on a commit (detached).
pub fn branch_of(dir: &Path) -> Option<String> {
    git(dir, &["symbolic-ref", "-q", "--short", "HEAD"]).ok().map(|b| b.trim().to_string()).filter(|b| !b.is_empty())
}

fn count(dir: &Path, args: &[&str]) -> Result<u32> {
    let mut all = vec!["rev-list", "--count"];
    all.extend(args);
    git(dir, &all)?.trim().parse().context("counting commits")
}

/// Leaves our note with the worktree: where it came from, and what its agent is called.
pub fn note(wt: &WorktreeInfo, title: Option<&str>, home: &Path) {
    let save = || -> Result<()> {
        let admin = PathBuf::from(git(Path::new(&wt.path), &["rev-parse", "--absolute-git-dir"])?.trim());
        let note = Note {
            base: wt.base.clone(),
            branch: wt.branch.clone(),
            from: wt.from.clone(),
            title: title.map(str::to_string),
            home: Some(home.to_path_buf()),
        };
        Ok(std::fs::write(admin.join(NOTE), serde_json::to_vec(&note)?)?)
    };
    if let Err(e) = save() {
        tracing::warn!("no note in worktree {}: {e:#}", wt.path);
    }
}

/// The worktrees NeuralAgent made in the project at `repo`, also those whose folder is gone.
pub fn made_here(repo: &Path, home: &Path) -> Result<Vec<Tree>> {
    let top = PathBuf::from(git(repo, &["rev-parse", "--show-toplevel"])?.trim());
    let common = PathBuf::from(git(&top, &["rev-parse", "--git-common-dir"])?.trim());
    let ours = top.join(WORKTREE_DIR);
    let mut out = vec![];
    let Ok(all) = std::fs::read_dir(top.join(common).join("worktrees")) else { return Ok(out) };
    for admin in all.flatten().map(|e| e.path()) {
        let Ok(link) = std::fs::read_to_string(admin.join("gitdir")) else { continue };
        let link = Path::new(link.trim());
        // (Newer git can write it relative to its own folder.)
        let link = if link.is_absolute() { link.to_path_buf() } else { lexical(&admin.join(link)) };
        let Some(path) = link.parent() else { continue };
        let (Some(name), true) = (path.file_name().and_then(|n| n.to_str()), path.parent().is_some_and(|p| same(p, &ours))) else {
            continue;
        };
        let note = std::fs::read(admin.join(NOTE)).ok().and_then(|b| serde_json::from_slice::<Note>(&b).ok());
        let path = path.to_string_lossy().into_owned();
        let tree = match note {
            // Another NeuralAgent on this computer (a second data folder) made it: it is that one's.
            Some(n) if n.home.as_deref().is_some_and(|h| h != home && h.exists()) => continue,
            Some(n) => Tree { info: WorktreeInfo { path, branch: n.branch, base: n.base, from: n.from }, title: n.title, admin },
            None => {
                let branch = format!("neuralagent/{name}");
                if !branch_there(&top, &branch) {
                    continue;
                }
                // Where the branch began, else where it left the project's.
                let base = git(&top, &["reflog", "show", "--format=%H", &format!("refs/heads/{branch}")])
                    .ok()
                    .and_then(|l| l.lines().last().map(str::to_string))
                    .filter(|h| !h.is_empty())
                    .or_else(|| git(&top, &["merge-base", "HEAD", &branch]).ok().map(|h| h.trim().to_string()));
                let Some(base) = base else { continue };
                Tree { info: WorktreeInfo { path, branch, base, from: None }, title: None, admin }
            }
        };
        out.push(tree);
    }
    Ok(out)
}

fn same(a: &Path, b: &Path) -> bool {
    a == b || matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

fn lexical(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::ParentDir => {
                out.pop();
            }
            std::path::Component::CurDir => {}
            c => out.push(c),
        }
    }
    out
}

/// The branch a merge goes into: the one it came from; the project's current one when that is gone
/// or was never written down.
fn target(repo: &Path, wt: &WorktreeInfo) -> (Option<String>, Option<String>) {
    match &wt.from {
        Some(b) if branch_there(repo, b) => (Some(b.clone()), None),
        from => (branch_of(repo), from.clone()),
    }
}

/// The commit from which the agent's own work counts: where it last took over the other branch's,
/// so what it merged from there is not shown as its own.
pub fn fork(repo: &Path, wt: &WorktreeInfo) -> String {
    let head = if Path::new(&wt.path).exists() { git(Path::new(&wt.path), &["rev-parse", "HEAD"]) } else { Ok(wt.branch.clone()) };
    let found = head
        .ok()
        .zip(target(repo, wt).0)
        .and_then(|(h, into)| git(repo, &["merge-base", h.trim(), &format!("refs/heads/{into}")]).ok().map(|m| m.trim().to_string()));
    found.filter(|m| !m.is_empty()).unwrap_or_else(|| wt.base.clone())
}

/// What is in an agent's folder, and what of it is nowhere else.
pub fn inspect(repo: &Path, wt: &WorktreeInfo) -> Result<WorktreeWork> {
    let dir = Path::new(&wt.path);
    let gone = !dir.exists();
    let own = format!("refs/heads/{}", wt.branch);
    let tip = git(repo, &["rev-parse", "-q", "--verify", &own]).ok().map(|h| h.trim().to_string());
    // Asked in the folder itself: a broken one must not answer for the project around it.
    if !gone {
        let top = git(dir, &["rev-parse", "--show-toplevel"])?;
        if !same(Path::new(top.trim()), dir) {
            bail!("git cannot read {}", wt.path);
        }
    }
    let head = if gone { tip.clone() } else { Some(git(dir, &["rev-parse", "--verify", "HEAD"])?.trim().to_string()) };
    let (into, into_gone) = target(repo, wt);
    let fork = fork(repo, wt);
    let mut said = DefaultHasher::new();
    (&head, &tip, &into).hash(&mut said);

    let mut w = WorktreeWork {
        branch: wt.branch.clone(),
        into,
        into_gone,
        files: 0,
        additions: 0,
        deletions: 0,
        commits: 0,
        uncommitted: 0,
        only_here: WorktreeLoss::default(),
        gone,
        blocked: None,
        mark: String::new(),
    };
    if let Some(head) = &head {
        w.commits = match &w.into {
            Some(b) => count(repo, &[head, "--not", &format!("refs/heads/{b}")])?,
            None => count(repo, &[head, "--not", &wt.base])?,
        };
        let mut args = vec![head.as_str()];
        args.extend(tip.as_deref());
        let but = format!("--exclude={}", wt.branch);
        args.extend(["--not", &but, "--branches", "--remotes", "--tags"]);
        w.only_here.commits = count(repo, &args)?;
        if gone {
            for l in git(repo, &["diff", "--numstat", "-M", &fork, head, "--"])?.lines() {
                let mut n = l.split('\t').map(|n| n.parse::<u32>().unwrap_or(0));
                w.files += 1;
                w.additions += n.next().unwrap_or(0);
                w.deletions += n.next().unwrap_or(0);
            }
        }
    }
    if !gone {
        for f in changes(dir, Some(&fork))?.files {
            w.files += 1;
            w.additions += f.additions;
            w.deletions += f.deletions;
        }
        let status = git(dir, &["status", "--porcelain=v2", "--branch", "-z", "--untracked-files=all", "--ignore-submodules=none"])?;
        w.uncommitted = parse_summary(&status, || None).map_or(0, |s| s.changed);
        w.only_here.files = w.uncommitted;
        status.hash(&mut said);
        // The same files with other words in them are other work, too.
        for f in status.split('\0') {
            let path = match f.chars().next() {
                Some('?') => f.get(2..),
                Some('1') => f.splitn(9, ' ').nth(8),
                Some('2') => f.splitn(10, ' ').nth(9),
                _ => None,
            };
            if let Some(m) = path.and_then(|p| dir.join(p).symlink_metadata().ok()) {
                (m.len(), m.modified().ok()).hash(&mut said);
            }
        }
        let top = PathBuf::from(git(repo, &["rev-parse", "--show-toplevel"])?.trim());
        w.only_here.ignored = ignored(dir, &top)?;
        w.only_here.inside = repositories_inside(dir, &fork)?;
        for r in repos_in(dir)? {
            w.only_here.ignored.extend(ignored(&dir.join(&r), &top.join(&r))?.into_iter().map(|f| format!("{r}/{f}")));
        }
        if !unmerged(dir)?.is_empty() || rebasing(dir) {
            w.blocked = Some("It is in the middle of a merge of its own. That has to be finished first.".into());
        } else if let Some(r) = w.only_here.inside.first() {
            w.blocked =
                Some(format!("“{r}” is a repository of its own, and a merge would leave the work in it behind. Push it there first."));
        }
    }
    if w.into.is_none() {
        w.blocked =
            Some("The project's folder is not on a branch, so there is nothing to merge into. Check out a branch there first.".into());
    }
    (w.files, w.additions, w.deletions, w.uncommitted, &w.only_here.ignored, &w.only_here.inside).hash(&mut said);
    w.mark = format!("{:016x}", said.finish());
    Ok(w)
}

/// Nothing in it would be lost.
pub fn nothing_lost(l: &WorktreeLoss) -> bool {
    l.commits == 0 && l.files == 0 && l.ignored.is_empty() && l.inside.is_empty()
}

fn unmerged(dir: &Path) -> Result<Vec<String>> {
    Ok(git(dir, &["diff", "--name-only", "--diff-filter=U", "-z"])?.split('\0').filter(|f| !f.is_empty()).map(str::to_string).collect())
}

fn rebasing(dir: &Path) -> bool {
    ["rebase-merge", "rebase-apply"].iter().any(|n| git(dir, &["rev-parse", "--git-path", n]).is_ok_and(|p| dir.join(p.trim()).exists()))
}

/// Files git ignores that nothing makes again and that the project's folder does not have as well (a
/// copied `.env`). A folder of them is one entry.
fn ignored(dir: &Path, main: &Path) -> Result<Vec<String>> {
    let all = git(dir, &["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"])?;
    let found: Vec<&str> = all
        .split('\0')
        .filter(|f| !f.is_empty() && !replaceable(dir, main, Path::new(f), &mut 2000))
        .map(|f| f.trim_end_matches('/'))
        .collect();
    // (Git may name a folder and the files in it.)
    let inside = |f: &str| found.iter().any(|g| f.strip_prefix(g).is_some_and(|rest| rest.starts_with('/')));
    Ok(found.iter().filter(|f| !inside(f)).map(|f| f.to_string()).collect())
}

fn replaceable(dir: &Path, main: &Path, rel: &Path, left: &mut u32) -> bool {
    if rel.components().any(|c| c.as_os_str().to_str().is_some_and(|n| MADE_AGAIN.contains(&n))) {
        return true;
    }
    // Which commands Claude Code may run in this folder: of no use without the folder.
    if rel.ends_with(".claude/settings.local.json") {
        return true;
    }
    if *left == 0 {
        return false;
    }
    *left -= 1;
    let (here, there) = (dir.join(rel), main.join(rel));
    let Ok(m) = here.symlink_metadata() else { return false };
    if m.is_symlink() {
        // What it points to stays.
        return true;
    }
    if m.is_dir() {
        let Ok(list) = std::fs::read_dir(&here) else { return false };
        return list.into_iter().all(|e| e.is_ok_and(|e| replaceable(dir, main, &rel.join(e.file_name()), left)));
    }
    m.len() <= 4 << 20
        && there.metadata().is_ok_and(|t| t.len() == m.len())
        && matches!((std::fs::read(&here), std::fs::read(&there)), (Ok(a), Ok(b)) if a == b)
}

/// Submodules checked out in `dir`.
fn repos_in(dir: &Path) -> Result<Vec<String>> {
    Ok(git(dir, &["ls-files", "-s", "-z"])?
        .split('\0')
        .filter(|l| l.starts_with("160000 "))
        .filter_map(|l| l.split_once('\t').map(|(_, p)| p.to_string()))
        .filter(|p| dir.join(p).join(".git").exists())
        .collect())
}

/// Repositories inside (submodules, or one the agent made or cloned) with work that a merge does not
/// take along: it lives in their own history, which goes with the folder.
fn repositories_inside(dir: &Path, fork: &str) -> Result<Vec<String>> {
    let mut out: Vec<String> = git(dir, &["ls-files", "--others", "--exclude-standard", "-z"])?
        .split('\0')
        .filter(|f| f.ends_with('/'))
        .map(|f| f.trim_end_matches('/').to_string())
        .collect();
    for r in repos_in(dir)? {
        let sub = dir.join(&r);
        let was = git(dir, &["rev-parse", "-q", "--verify", &format!("{fork}:{r}")]).map(|h| h.trim().to_string());
        let mut args = vec!["HEAD", "--branches", "--not", "--remotes"];
        if let Ok(was) = &was
            && git(&sub, &["cat-file", "-e", was]).is_ok()
        {
            args.push(was);
        }
        if uncommitted(&sub).unwrap_or(true) || count(&sub, &args).map_or(true, |n| n > 0) {
            out.push(r);
        }
    }
    Ok(out)
}

fn names(files: &[String]) -> String {
    let shown = files.iter().take(3).cloned().collect::<Vec<_>>().join(", ");
    match files.len() {
        0..=3 => shown,
        n => format!("{shown} and {} more", n - 3),
    }
}

/// Commits what the agent left uncommitted (on its own branch) and merges what it has into the branch
/// it came from; the folder stays. If that fails, that branch and the project's folder are as they
/// were. The number of its commits, and the branch they are in now.
pub fn merge(repo: &Path, wt: &WorktreeInfo, message: &str) -> Result<(u32, String)> {
    let dir = Path::new(&wt.path);
    let w = inspect(repo, wt)?;
    let into = match (w.blocked, w.into) {
        (None, Some(into)) => into,
        (why, _) => bail!("{}", why.unwrap_or_default()),
    };
    if w.into_gone.is_none() && w.gone && w.commits == 0 {
        return Ok((0, into));
    }
    let here = branch_of(repo).as_deref() == Some(into.as_str());
    // A merge of the person's own that is not finished: ours could not start, and it is not ours to abort.
    if here && (git(repo, &["rev-parse", "-q", "--verify", "MERGE_HEAD"]).is_ok() || !unmerged(repo)?.is_empty()) {
        bail!("There is an unfinished merge in {into}. Finish or abort it first; nothing was changed.");
    }
    // In the middle of a rebase the branch is not open anywhere, and git puts it back at the end.
    if rebasing(repo) {
        bail!("There is an unfinished rebase in the project's folder. Finish or abort it first; nothing was changed.");
    }
    if !w.gone && uncommitted(dir)? {
        git(dir, &["add", "-A"])?;
        let mut args = identity(dir);
        args.extend(["commit", "-q", "-m", message].map(String::from));
        git(dir, &args.iter().map(String::as_str).collect::<Vec<_>>())?;
    }
    // Where the agent is now, on its branch or not.
    let head = if w.gone {
        git(repo, &["rev-parse", "--verify", &format!("refs/heads/{}", wt.branch)])?
    } else {
        git(dir, &["rev-parse", "--verify", "HEAD"])?
    };
    let head = head.trim();
    let target = format!("refs/heads/{into}");
    let commits = count(repo, &[head, "--not", &target])?;
    if commits == 0 {
        return Ok((0, into));
    }
    if here {
        merge_in(repo, &into, head, message)?;
        return Ok((commits, into));
    }
    // The person has another branch open: theirs stays open, and the merge happens beside it.
    if let Some(at) = open_elsewhere(repo, &into)? {
        bail!("{into} is open in another folder ({at}). Merge it there, or open another branch in that folder first; nothing was changed.");
    }
    let was = git(repo, &["rev-parse", "--verify", &target])?.trim().to_string();
    let result = if git(repo, &["merge-base", "--is-ancestor", &was, head]).is_ok() {
        head.to_string()
    } else {
        let top = PathBuf::from(git(repo, &["rev-parse", "--show-toplevel"])?.trim());
        let side = top.join(WORKTREE_DIR).with_file_name(format!("merge-{:08x}", rand::random::<u32>()));
        let at = side.to_string_lossy().into_owned();
        git(repo, &["worktree", "add", "-q", "--detach", &at, &was])?;
        let merged = merge_in(&side, &into, head, message).and_then(|()| git(&side, &["rev-parse", "--verify", "HEAD"]));
        if let Err(e) = git(repo, &["worktree", "remove", "--force", &at]) {
            tracing::warn!("{at} stays: {e:#}");
        }
        merged?.trim().to_string()
    };
    // (Only if nobody moved it meanwhile.)
    git(repo, &["update-ref", "-m", "merge by NeuralAgent", &target, &result, &was])?;
    Ok((commits, into))
}

/// Merges `head` into what is checked out in `dir`, or leaves `dir` as it was and says why.
fn merge_in(dir: &Path, into: &str, head: &str, message: &str) -> Result<()> {
    let mut args = identity(dir);
    args.extend(["-c", "merge.autoStash=false", "merge", "--ff", "--no-edit", "-m", message, head].map(String::from));
    let Err(said) = git_or_output(dir, &args.iter().map(String::as_str).collect::<Vec<_>>()) else { return Ok(()) };
    let conflicts = unmerged(dir).unwrap_or_default();
    // (Nothing to abort when it did not even start.)
    let _ = git(dir, &["merge", "--abort"]);
    if !conflicts.is_empty() {
        return Err(
            Conflict(format!("{into} and the agent changed the same lines in {}. {into} was not changed.", names(&conflicts))).into()
        );
    }
    // "…would be overwritten by merge:", then a file per line.
    if said.contains("would be overwritten by merge") {
        let files: Vec<String> = said
            .lines()
            .skip_while(|l| !l.contains("would be overwritten by merge"))
            .skip(1)
            .take_while(|l| l.starts_with(['\t', ' ']))
            .map(|l| l.trim().to_string())
            .collect();
        bail!(
            "You have changes of your own in the project's folder that are not committed: {}. Commit them or put them away first; nothing was changed.",
            names(&files)
        );
    }
    let why = said.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or("git gave no reason");
    bail!("It could not be merged into {into}: {}", why.trim_start_matches("fatal: ").trim_start_matches("error: "))
}

/// Another worktree in which this branch is checked out.
fn open_elsewhere(repo: &Path, branch: &str) -> Result<Option<String>> {
    let list = git(repo, &["worktree", "list", "--porcelain"])?;
    let mut at = "";
    for l in list.lines() {
        if let Some(p) = l.strip_prefix("worktree ") {
            at = p;
        } else if l.strip_prefix("branch refs/heads/") == Some(branch) {
            return Ok(Some(at.to_string()));
        }
    }
    Ok(None)
}

/// Removes the folder and its branch, whatever is in them.
pub fn discard(repo: &Path, wt: &WorktreeInfo) -> Result<()> {
    let there = Path::new(&wt.path).exists();
    // (Never `git worktree prune`: that also forgets the person's own on a drive that is not connected.)
    if let Err(e) = git(repo, &["worktree", "remove", "--force", &wt.path])
        && there
    {
        return Err(e);
    }
    let _ = git(repo, &["branch", "-D", &wt.branch]);
    Ok(())
}

/// Removes the folder if nothing in it would be lost; else what keeps it.
pub fn remove_if_empty(repo: &Path, wt: &WorktreeInfo) -> Result<Option<WorktreeLoss>> {
    let w = inspect(repo, wt)?;
    if !nothing_lost(&w.only_here) {
        return Ok(Some(w.only_here));
    }
    // Without --force git looks once more itself. (It refuses one with submodules, however clean.)
    if !w.gone && git(repo, &["worktree", "remove", &wt.path]).is_err() && uncommitted(Path::new(&wt.path))? {
        bail!("something was written into {} just now", wt.path);
    }
    discard(repo, wt)?;
    Ok(None)
}

/// "2 commits, 1 file and .env", for a sentence.
pub fn loss_words(l: &WorktreeLoss) -> String {
    let n = |n: u32, one: &str| format!("{n} {one}{}", if n == 1 { "" } else { "s" });
    let mut parts = vec![];
    if l.commits > 0 {
        parts.push(n(l.commits, "commit"));
    }
    if l.files > 0 {
        parts.push(n(l.files, "file"));
    }
    parts.extend([&l.ignored, &l.inside].into_iter().filter(|x| !x.is_empty()).map(|x| names(x)));
    match parts.split_last() {
        Some((last, rest)) if !rest.is_empty() => format!("{} and {last}", rest.join(", ")),
        _ => parts.concat(),
    }
}

/// When something last happened in it (Unix ms).
pub fn last_used(t: &Tree) -> i64 {
    let at = |p: PathBuf| p.metadata().and_then(|m| m.modified()).ok();
    [t.admin.join("logs/HEAD"), t.admin.join("index"), t.admin.join("HEAD"), PathBuf::from(&t.info.path)]
        .into_iter()
        .filter_map(at)
        .max()
        .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as i64)
}

/// The room a folder takes on the disk; `more` when it is so big that the counting stopped.
pub fn size(path: &Path, max: Duration) -> WorktreeSize {
    let until = Instant::now() + max;
    let (mut bytes, mut dirs) = (0u64, vec![path.to_path_buf()]);
    while let Some(d) = dirs.pop() {
        if Instant::now() > until {
            return WorktreeSize { bytes, more: true };
        }
        for e in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let Ok(m) = e.metadata() else { continue };
            #[cfg(unix)]
            {
                bytes += std::os::unix::fs::MetadataExt::blocks(&m) * 512;
            }
            #[cfg(not(unix))]
            {
                bytes += m.len();
            }
            if m.is_dir() && !m.is_symlink() {
                dirs.push(e.path());
            }
        }
    }
    WorktreeSize { bytes, more: false }
}

// ───────────── what the clients ask for ─────────────

type Answer<T> = std::result::Result<T, ApiError>;

fn said(e: anyhow::Error) -> ApiError {
    let code = if e.downcast_ref::<Conflict>().is_some() { ErrorCode::Conflict } else { ErrorCode::BadRequest };
    err(code, format!("{e:#}"))
}

/// Only what the person was told would be lost goes.
fn still(repo: &Path, wt: &WorktreeInfo, seen: Option<&str>) -> Answer<()> {
    match seen {
        Some(seen) if inspect(repo, wt).map_err(said)?.mark != seen => {
            Err(err(ErrorCode::BadRequest, "Something in it has changed just now. Look again before you discard it."))
        }
        _ => Ok(()),
    }
}

/// "Merged 2 commits into main", and what keeps the folder.
fn merged_words(commits: u32, into: &str, kept: Option<&WorktreeLoss>) -> String {
    let done = match commits {
        0 => format!("There was nothing to merge into {into}."),
        1 => format!("Merged 1 commit into {into}."),
        n => format!("Merged {n} commits into {into}."),
    };
    match kept {
        Some(l) => format!("{done} The folder stays: {} {} only there.", loss_words(l), if is_one(l) { "is" } else { "are" }),
        None => done,
    }
}

fn is_one(l: &WorktreeLoss) -> bool {
    l.commits + l.files + (l.ignored.len() + l.inside.len()) as u32 == 1
}

/// Removes a folder whose work is merged. It stays, with its name, when something in it is nowhere else.
fn after_merge(repo: &Path, wt: &WorktreeInfo, commits: u32, into: &str, title: Option<&str>, home: &Path) -> String {
    let kept = remove_if_empty(repo, wt).unwrap_or_else(|e| {
        tracing::warn!("merged worktree {} stays: {e:#}", wt.path);
        None
    });
    if kept.is_some() {
        note(wt, title, home);
    }
    merged_words(commits, into, kept.as_ref())
}

/// Somebody works in this folder or in one inside it.
fn in_use(used: &[PathBuf], tree: &Path) -> bool {
    let real = tree.canonicalize().unwrap_or_else(|_| tree.to_path_buf());
    used.iter().any(|u| u.starts_with(tree) || u.starts_with(&real))
}

impl Core {
    fn tree_of(&self, sid: &Id) -> Answer<(Session, WorktreeInfo, PathBuf)> {
        let s = self.session(sid)?;
        let wt = s.worktree.clone().ok_or_else(|| err(ErrorCode::BadRequest, "this agent does not have its own worktree"))?;
        let repo = self
            .read(|st| st.workspaces.iter().find(|w| w.id == s.workspace_id && w.ssh.is_none()).map(|w| w.path.clone()))
            .ok_or_else(|| err(ErrorCode::NotFound, "no such workspace"))?;
        Ok((s, wt, repo.into()))
    }

    pub(crate) async fn tree_work(&self, sid: &Id) -> Answer<WorktreeWork> {
        let (_, wt, repo) = self.tree_of(sid)?;
        blocking(move || inspect(&repo, &wt).map_err(said)).await
    }

    /// The folders somebody is in: of agents (`but` that one) and of workspaces.
    fn trees_used(&self, but: Option<&Id>) -> Vec<PathBuf> {
        let used: Vec<String> = self.read(|s| {
            let agents = s.sessions.values().filter(|x| Some(&x.id) != but);
            agents
                .flat_map(|x| x.worktree.iter().map(|w| w.path.clone()).chain([x.cwd.clone()]))
                .chain(s.workspaces.iter().filter(|w| w.ssh.is_none()).map(|w| w.path.clone()))
                .collect()
        });
        // (A path can be written in more than one way.)
        used.into_iter().flat_map(|u| [Path::new(&u).canonicalize().ok(), Some(u.into())]).flatten().collect()
    }

    pub(crate) async fn tree_merge(self: &Arc<Self>, sid: &Id) -> Answer<String> {
        self.tree_of(sid)?;
        let (core, sid) = (self.clone(), sid.clone());
        let msg = blocking(move || {
            let _one = core.trees_end.lock();
            // Merged or closed from somewhere else while this one waited.
            let Ok((s, wt, repo)) = core.tree_of(&sid) else { return Ok("It is already merged or closed.".into()) };
            let message = format!("{} (NeuralAgent)", s.title);
            // The agent goes on until its work is merged: if it cannot be, the agent is the one to ask.
            let (before, _) = merge(&repo, &wt, &message).map_err(said)?;
            core.session_kill(&sid);
            // What it wrote in its last moment, too.
            let (late, into) = merge(&repo, &wt, &message).map_err(|e| {
                said(e.context(format!("The agent's work was merged, but not what it wrote last. Its folder is kept: {}", wt.path)))
            })?;
            let msg = if in_use(&core.trees_used(Some(&sid)), Path::new(&wt.path)) {
                note(&wt, Some(&s.title), &core.paths.root);
                format!("{} The folder stays: it is still in use.", merged_words(before + late, &into, None))
            } else {
                after_merge(&repo, &wt, before + late, &into, Some(&s.title), &core.paths.root)
            };
            core.session_close(&sid);
            Ok(msg)
        })
        .await?;
        self.refresh_git();
        Ok(msg)
    }

    pub(crate) async fn tree_discard(self: &Arc<Self>, sid: &Id, seen: Option<String>) -> Answer<()> {
        self.tree_of(sid)?;
        let (core, sid) = (self.clone(), sid.clone());
        blocking(move || {
            let _one = core.trees_end.lock();
            let Ok((_, wt, repo)) = core.tree_of(&sid) else { return Ok(()) };
            if in_use(&core.trees_used(Some(&sid)), Path::new(&wt.path)) {
                return Err(err(
                    ErrorCode::BadRequest,
                    "Another agent or workspace is open in this folder. Close it first; nothing was deleted.",
                ));
            }
            still(&repo, &wt, seen.as_deref())?;
            core.session_kill(&sid);
            discard(&repo, &wt).map_err(said)?;
            core.session_close(&sid);
            Ok(())
        })
        .await
    }

    /// An agent was closed: a folder with nothing of its own in it goes too, any other one stays and
    /// remembers whose it was.
    pub(crate) fn tree_closed(self: &Arc<Self>, s: Session, end: impl FnOnce() + Send + 'static) {
        let repo = self.read(|st| st.workspaces.iter().find(|w| w.id == s.workspace_id && w.ssh.is_none()).map(|w| w.path.clone()));
        let core = self.clone();
        std::thread::spawn(move || {
            // Its process first: what it writes in its last moment counts.
            end();
            let (Some(wt), Some(repo)) = (s.worktree.clone(), repo) else { return };
            let _one = core.trees_end.lock();
            let repo = Path::new(&repo);
            if !Path::new(&wt.path).exists() && !branch_there(repo, &wt.branch) {
                return;
            }
            // (Commits that are only pushed somewhere are work too: the person may want to go on.)
            let used = in_use(&core.trees_used(Some(&s.id)), Path::new(&wt.path));
            let kept = match inspect(repo, &wt) {
                Ok(_) if used => Ok(true),
                Ok(w) if w.commits == 0 && nothing_lost(&w.only_here) => remove_if_empty(repo, &wt).map(|l| l.is_some()),
                Ok(_) => Ok(true),
                Err(e) => Err(e),
            };
            if let Err(e) = &kept {
                tracing::warn!("worktree {} stays: {e:#}", wt.path);
            }
            if !matches!(kept, Ok(false)) {
                note(&wt, Some(&s.title), &core.paths.root);
            }
        });
    }

    /// The folders no agent uses any more, in the projects this client may look into.
    fn trees_unused(&self, client: &ClientInfo) -> Vec<(Id, PathBuf, Tree)> {
        let gate = self.folder_gate(Some(client));
        let desktop = client.kind == ClientKind::Desktop;
        let projects =
            self.read(|s| s.workspaces.iter().filter(|w| w.ssh.is_none() && (desktop || w.approved)).cloned().collect::<Vec<_>>());
        // An agent that is just starting has its folder a moment before it is known.
        let _guard = self.trees_lock.lock();
        let used = self.trees_used(None);
        let mut out: Vec<(Id, PathBuf, Tree)> = vec![];
        for w in projects {
            let repo = PathBuf::from(&w.path);
            if gate.check(&repo).is_err() {
                continue;
            }
            for t in made_here(&repo, &self.paths.root).unwrap_or_default() {
                if !in_use(&used, Path::new(&t.info.path)) && !out.iter().any(|(_, _, o)| o.info.path == t.info.path) {
                    out.push((w.id.clone(), repo.clone(), t));
                }
            }
        }
        out
    }

    pub(crate) fn trees_left(&self, client: &ClientInfo) -> Vec<WorktreeLeft> {
        let trees = self.trees_unused(client);
        // A few at a time: each one is a handful of git calls.
        let next = std::sync::atomic::AtomicUsize::new(0);
        let found = parking_lot::Mutex::new(vec![]);
        std::thread::scope(|s| {
            for _ in 0..trees.len().min(4) {
                s.spawn(|| {
                    while let Some((ws, repo, t)) = trees.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
                        let work = inspect(repo, &t.info).inspect_err(|e| tracing::warn!("worktree {}: {e:#}", t.info.path)).ok();
                        found.lock().push(WorktreeLeft {
                            workspace_id: ws.clone(),
                            path: t.info.path.clone(),
                            title: t.title.clone(),
                            used_at: last_used(t),
                            work,
                        });
                    }
                });
            }
        });
        let mut found = found.into_inner();
        found.sort_by_key(|t| std::cmp::Reverse(t.used_at));
        found
    }

    /// Only a folder of that list: nothing else is ever touched.
    fn tree_unused(&self, client: &ClientInfo, path: &str) -> Answer<(PathBuf, Tree)> {
        let found = self.trees_unused(client).into_iter().find(|(_, _, t)| t.info.path == path);
        found.map(|(_, repo, t)| (repo, t)).ok_or_else(|| err(ErrorCode::NotFound, "That folder is gone or in use again."))
    }

    pub(crate) fn tree_left_size(&self, client: &ClientInfo, path: &str) -> Answer<WorktreeSize> {
        self.tree_unused(client, path)?;
        Ok(size(Path::new(path), Duration::from_secs(20)))
    }

    pub(crate) fn tree_left_merge(&self, client: &ClientInfo, path: &str) -> Answer<String> {
        let _one = self.trees_end.lock();
        let (repo, t) = self.tree_unused(client, path)?;
        let title = t.title.as_deref().unwrap_or(&t.info.branch);
        let (commits, into) = merge(&repo, &t.info, &format!("{title} (NeuralAgent)")).map_err(said)?;
        Ok(after_merge(&repo, &t.info, commits, &into, t.title.as_deref(), &self.paths.root))
    }

    pub(crate) fn tree_left_discard(&self, client: &ClientInfo, path: &str, seen: Option<&str>) -> Answer<()> {
        let _one = self.trees_end.lock();
        let (repo, t) = self.tree_unused(client, path)?;
        still(&repo, &t.info, seen)?;
        discard(&repo, &t.info).map_err(said)
    }

    pub(crate) fn trees_left_clear(&self, client: &ClientInfo, paths: &[String]) -> u32 {
        let _one = self.trees_end.lock();
        let mut gone = 0;
        for (_, repo, t) in self.trees_unused(client).into_iter().filter(|(_, _, t)| paths.contains(&t.info.path)) {
            match remove_if_empty(&repo, &t.info) {
                Ok(None) => gone += 1,
                Ok(Some(l)) => tracing::info!("worktree {} stays: {}", t.info.path, loss_words(&l)),
                Err(e) => tracing::warn!("worktree {} stays: {e:#}", t.info.path),
            }
        }
        gone
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::git::{summary, worktree_create};

    fn run(dir: &Path, args: &[&str]) -> String {
        git(dir, args).unwrap_or_else(|e| panic!("git {args:?}: {e:#}")).trim().to_string()
    }

    fn put(dir: impl AsRef<Path>, name: &str, text: &str) {
        let p = dir.as_ref().join(name);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, text).unwrap();
    }

    fn read(dir: impl AsRef<Path>, name: &str) -> String {
        std::fs::read_to_string(dir.as_ref().join(name)).unwrap()
    }

    fn commit(dir: impl AsRef<Path>, name: &str, text: &str) {
        put(&dir, name, text);
        run(dir.as_ref(), &["add", "-A"]);
        run(dir.as_ref(), &["commit", "-qm", name]);
    }

    fn init(d: &Path) {
        std::fs::create_dir_all(d).unwrap();
        run(d, &["init", "-q", "-b", "main"]);
        // (Windows runners convert line endings on checkout; the tests compare bytes.)
        for (k, v) in
            [("user.name", "t"), ("user.email", "t@example.invalid"), ("core.autocrlf", "false"), ("protocol.file.allow", "always")]
        {
            run(d, &["config", k, v]);
        }
    }

    /// A project whose folder has a space and an umlaut, with one commit.
    fn repo() -> PathBuf {
        let tmp = std::env::temp_dir().canonicalize().unwrap().to_string_lossy().into_owned();
        // (Windows answers `\\?\C:\…`, which git does not take as the place of a new folder.)
        let tmp = Path::new(tmp.strip_prefix(r"\\?\").unwrap_or(&tmp));
        let d = tmp.join(format!("na-trees-{}", rand::random::<u32>())).join("Über uns");
        init(&d);
        put(&d, ".gitignore", ".env\nnode_modules/\ndist/\n*.db\n");
        commit(&d, "a.txt", "one\ntwo\n");
        d
    }

    fn done(d: &Path) {
        std::fs::remove_dir_all(d.parent().unwrap()).unwrap();
    }

    fn home() -> PathBuf {
        PathBuf::from("/data/of/this/service")
    }

    fn branches(d: &Path) -> String {
        run(d, &["branch", "--format=%(refname:short)"]).replace('\n', " ")
    }

    #[test]
    fn what_is_in_it_and_nowhere_else() {
        let d = repo();
        let wt = worktree_create(&d, "claude-1").unwrap();
        assert_eq!(wt.from.as_deref(), Some("main"));
        assert_eq!(summary(&d).unwrap().changed, 0, "the folder shows as a change of the project");
        let w = inspect(&d, &wt).unwrap();
        assert!(nothing_lost(&w.only_here) && w.commits == 0 && w.files == 0 && w.into.as_deref() == Some("main"), "{w:?}");
        commit(&wt.path, "größe 1.txt", "a\nb\n");
        put(&wt.path, "a.txt", "one\nTWO\n");
        put(&wt.path, "neu/ä.txt", "x\n");
        let w = inspect(&d, &wt).unwrap();
        assert_eq!((w.files, w.additions, w.deletions, w.commits, w.uncommitted), (3, 4, 1, 1, 2), "{w:?}");
        assert_eq!((w.only_here.commits, w.only_here.files), (1, 2));
        assert_eq!(loss_words(&w.only_here), "1 commit and 2 files");
        // The same files with other words in them are something else to discard.
        put(&wt.path, "neu/ä.txt", "y\nz\n");
        assert_ne!(inspect(&d, &wt).unwrap().mark, w.mark);
        // A branch of its own somewhere else has the commit too.
        run(Path::new(&wt.path), &["branch", "safe"]);
        assert_eq!(inspect(&d, &wt).unwrap().only_here.commits, 0);
        // What it took over from main is not its own work.
        run(&d, &["checkout", "-q", "main"]);
        commit(&d, "mine.txt", "mine\n");
        run(Path::new(&wt.path), &["stash", "-q", "-u"]);
        run(Path::new(&wt.path), &["merge", "-q", "--no-edit", "main"]);
        assert_eq!(inspect(&d, &wt).unwrap().files, 1);
        done(&d);
    }

    #[test]
    fn ignored_files_count_unless_they_are_made_again_or_there_as_well() {
        let d = repo();
        put(&d, ".env", "KEY=1\n");
        let wt = worktree_create(&d, "claude-1").unwrap();
        put(&wt.path, "node_modules/x/index.js", "x");
        put(&wt.path, "dist/app.js", "x");
        put(&wt.path, ".env", "KEY=1\n");
        assert!(nothing_lost(&inspect(&d, &wt).unwrap().only_here), "{:?}", inspect(&d, &wt).unwrap().only_here);
        put(&wt.path, ".env", "KEY=2\n");
        put(&wt.path, "data/orders.db", "rows");
        let w = inspect(&d, &wt).unwrap();
        assert_eq!(w.only_here.ignored.len(), 2, "{:?}", w.only_here);
        assert!(remove_if_empty(&d, &wt).unwrap().is_some());
        // A merge takes along what git knows, and leaves the folder for the rest.
        put(&wt.path, "b.txt", "agent\n");
        let (n, into) = merge(&d, &wt, "Claude").unwrap();
        let kept = remove_if_empty(&d, &wt).unwrap();
        let said = merged_words(n, &into, kept.as_ref());
        assert!(
            said.starts_with("Merged 1 commit into main. The folder stays: ") && said.contains(".env") && said.ends_with("are only there."),
            "{said}"
        );
        assert_eq!(read(&wt.path, ".env"), "KEY=2\n");
        done(&d);
    }

    #[test]
    fn merge_then_remove_and_what_came_late() {
        let d = repo();
        let wt = worktree_create(&d, "claude-1").unwrap();
        put(&wt.path, "b.txt", "agent\n");
        assert_eq!(merge(&d, &wt, "Claude: add b").unwrap(), (1, "main".to_string()));
        assert_eq!(read(&d, "b.txt"), "agent\n");
        // A file it wrote a moment later: still there.
        put(&wt.path, "late.txt", "agent\n");
        assert_eq!(remove_if_empty(&d, &wt).unwrap().unwrap().files, 1);
        assert_eq!(merge(&d, &wt, "Claude: add late").unwrap().0, 1);
        assert_eq!(remove_if_empty(&d, &wt).unwrap(), None);
        assert!(d.join("late.txt").exists() && !Path::new(&wt.path).exists());
        assert_eq!(branches(&d), "main");
        done(&d);
    }

    #[test]
    fn a_conflict_changes_nothing_and_names_the_files() {
        let d = repo();
        let wt = worktree_create(&d, "codex-2").unwrap();
        put(&wt.path, "a.txt", "agent\n");
        commit(&d, "a.txt", "mine\n");
        // (A change of the person's own beside it survives, too.)
        put(&d, "note.txt", "mine\n");
        let before = run(&d, &["rev-parse", "HEAD"]);
        let e = merge(&d, &wt, "Codex").unwrap_err();
        assert!(e.downcast_ref::<Conflict>().is_some() && e.to_string().contains("same lines in a.txt"), "{e:#}");
        assert_eq!((read(&d, "a.txt").as_str(), run(&d, &["rev-parse", "HEAD"])), ("mine\n", before));
        assert_eq!(run(&d, &["status", "--porcelain"]), "?? note.txt");
        assert_eq!(read(&wt.path, "a.txt"), "agent\n");
        // In the middle of a merge of its own: conflict marks are never committed.
        let _ = git(Path::new(&wt.path), &["merge", "-q", "main"]);
        let e = merge(&d, &wt, "Codex").unwrap_err();
        assert!(e.to_string().contains("middle of a merge"), "{e:#}");
        discard(&d, &wt).unwrap();
        assert!(!Path::new(&wt.path).exists());
        assert_eq!(branches(&d), "main");
        done(&d);
    }

    #[test]
    fn changes_in_the_project_folder_are_named_and_kept() {
        let d = repo();
        let wt = worktree_create(&d, "claude-1").unwrap();
        put(&wt.path, "a.txt", "agent\n");
        put(&wt.path, "b.txt", "agent\n");
        // Something else is open there: that is no obstacle.
        put(&d, "other.txt", "mine\n");
        put(&d, "a.txt", "mine\n");
        let e = merge(&d, &wt, "Claude").unwrap_err().to_string();
        assert!(e.contains("not committed: a.txt."), "{e}");
        run(&d, &["checkout", "-q", "a.txt"]);
        put(&d, "b.txt", "mine\n");
        let e = merge(&d, &wt, "Claude").unwrap_err().to_string();
        assert!(e.contains("not committed: b.txt."), "{e}");
        assert_eq!(read(&d, "b.txt"), "mine\n");
        std::fs::remove_file(d.join("b.txt")).unwrap();
        merge(&d, &wt, "Claude").unwrap();
        assert_eq!((read(&d, "a.txt").as_str(), read(&d, "other.txt").as_str()), ("agent\n", "mine\n"));
        done(&d);
    }

    /// The person went on to another branch: the work still goes where it came from.
    #[test]
    fn it_goes_into_the_branch_it_came_from() {
        let d = repo();
        let ahead = worktree_create(&d, "ahead").unwrap();
        let beside = worktree_create(&d, "beside").unwrap();
        let clash = worktree_create(&d, "clash").unwrap();
        run(&d, &["checkout", "-q", "-b", "feature"]);
        put(&d, "a.txt", "open work\n");
        put(&ahead.path, "b.txt", "agent\n");
        assert_eq!(merge(&d, &ahead, "ahead").unwrap(), (1, "main".to_string()));
        // main went on: a real merge, beside the open folder.
        put(&beside.path, "c.txt", "agent\n");
        assert_eq!(merge(&d, &beside, "beside").unwrap(), (1, "main".to_string()));
        assert_eq!(run(&d, &["ls-tree", "--name-only", "main"]), ".gitignore\na.txt\nb.txt\nc.txt");
        assert_eq!(
            (branch_of(&d).as_deref(), read(&d, "a.txt").as_str(), d.join("b.txt").exists()),
            (Some("feature"), "open work\n", false)
        );
        assert_eq!(remove_if_empty(&d, &beside).unwrap(), None);
        put(&clash.path, "b.txt", "other\n");
        let was = run(&d, &["rev-parse", "main"]);
        assert!(merge(&d, &clash, "clash").unwrap_err().downcast_ref::<Conflict>().is_some());
        assert_eq!(run(&d, &["rev-parse", "main"]), was);
        assert!(!run(&d, &["worktree", "list"]).contains("merge-"), "the place of the merge is left behind");
        // main is open in a folder of the person's: it would show the opposite of the merge as changes.
        let at = d.with_file_name("mine");
        run(&d, &["worktree", "add", "-q", at.to_str().unwrap(), "main"]);
        std::fs::write(Path::new(&clash.path).join("b.txt"), "agent\n").unwrap();
        let e = merge(&d, &clash, "clash").unwrap_err().to_string();
        assert!(e.contains("open in another folder"), "{e}");
        // In the middle of a rebase of main it is open nowhere, but not free either.
        run(&d, &["worktree", "remove", at.to_str().unwrap()]);
        run(&d, &["checkout", "-q", "a.txt"]);
        run(&d, &["checkout", "-q", "-b", "onto", "main"]);
        commit(&d, "z.txt", "theirs\n");
        run(&d, &["checkout", "-q", "main"]);
        commit(&d, "z.txt", "mine\n");
        let _ = git(&d, &["rebase", "-q", "onto"]);
        let e = merge(&d, &clash, "clash").unwrap_err().to_string();
        assert!(e.contains("unfinished rebase"), "{e}");
        run(&d, &["rebase", "--abort"]);
        run(&d, &["checkout", "-q", "feature"]);
        // Its branch is gone: the project's current one, and that is said.
        run(&d, &["branch", "-D", "main"]);
        let w = inspect(&d, &clash).unwrap();
        assert_eq!((w.into.as_deref(), w.into_gone.as_deref()), (Some("feature"), Some("main")));
        done(&d);
    }

    #[test]
    fn detached_heads() {
        let d = repo();
        // The agent went on without a branch.
        let off = worktree_create(&d, "off").unwrap();
        run(Path::new(&off.path), &["checkout", "-q", "--detach"]);
        commit(&off.path, "c.txt", "agent\n");
        assert_eq!(inspect(&d, &off).unwrap().only_here.commits, 1);
        merge(&d, &off, "off").unwrap();
        assert!(d.join("c.txt").exists(), "merged without its commit");
        // It left its branch, and the commit on it.
        let left = worktree_create(&d, "left").unwrap();
        commit(&left.path, "e.txt", "agent\n");
        run(Path::new(&left.path), &["checkout", "-q", "--detach", "HEAD~1"]);
        assert_eq!(remove_if_empty(&d, &left).unwrap().unwrap().commits, 1);
        // The project's folder is on no branch: a merge there would hang in the air.
        run(&d, &["checkout", "-q", "--detach"]);
        let mut born = worktree_create(&d, "born").unwrap();
        assert_eq!(born.from, None);
        put(&born.path, "f.txt", "agent\n");
        let e = merge(&d, &born, "born").unwrap_err().to_string();
        assert!(e.contains("not on a branch"), "{e}");
        born.from = Some("main".into());
        merge(&d, &born, "born").unwrap();
        assert!(run(&d, &["ls-tree", "--name-only", "main"]).contains("f.txt"));
        done(&d);
    }

    /// Every way in which git may not answer, or not tell everything: the work is kept.
    #[test]
    fn work_that_cannot_be_checked_counts_as_work() {
        let d = repo();
        let lost = worktree_create(&d, "lost").unwrap();
        put(&lost.path, "b.txt", "agent\n");
        put(&lost.path, ".git", "gitdir: /nowhere\n");
        assert!(remove_if_empty(&d, &lost).is_err());
        std::fs::remove_file(Path::new(&lost.path).join(".git")).unwrap();
        assert!(remove_if_empty(&d, &lost).is_err(), "the project around it answered");
        assert!(Path::new(&lost.path).join("b.txt").exists());
        // The person's git leaves new files out of its status.
        run(&d, &["config", "status.showUntrackedFiles", "no"]);
        let quiet = worktree_create(&d, "quiet").unwrap();
        put(&quiet.path, "b.txt", "agent\n");
        assert_eq!(inspect(&d, &quiet).unwrap().only_here.files, 1);
        merge(&d, &quiet, "quiet").unwrap();
        assert!(d.join("b.txt").exists(), "merged without its new file");
        done(&d);
    }

    #[test]
    fn repositories_inside_are_not_left_behind() {
        let d = repo();
        let lib = d.with_file_name("lib");
        init(&lib);
        commit(&lib, "lib.txt", "one\n");
        run(&d, &["-c", "protocol.file.allow=always", "submodule", "--quiet", "add", lib.to_str().unwrap(), "lib"]);
        run(&d, &["commit", "-qm", "lib"]);
        let wt = worktree_create(&d, "claude-1").unwrap();
        run(Path::new(&wt.path), &["-c", "protocol.file.allow=always", "submodule", "--quiet", "update", "--init"]);
        let w = inspect(&d, &wt).unwrap();
        assert!(nothing_lost(&w.only_here), "{:?}", w.only_here);
        let sub = Path::new(&wt.path).join("lib");
        run(&sub, &["config", "user.name", "t"]);
        run(&sub, &["config", "user.email", "t@example.invalid"]);
        commit(&sub, "lib.txt", "two\n");
        assert_eq!(inspect(&d, &wt).unwrap().only_here.inside, ["lib"]);
        let e = merge(&d, &wt, "lib").unwrap_err().to_string();
        assert!(e.contains("“lib” is a repository of its own"), "{e}");
        // Pushed: now it is somewhere else as well.
        run(&sub, &["push", "-q", "origin", "HEAD:refs/heads/agent"]);
        merge(&d, &wt, "lib").unwrap();
        assert_eq!(remove_if_empty(&d, &wt).unwrap(), None, "a clean submodule keeps the folder");
        assert!(!Path::new(&wt.path).exists());
        // One the agent made itself.
        let own = worktree_create(&d, "own").unwrap();
        init(&Path::new(&own.path).join("tool"));
        put(&own.path, "tool/x.txt", "x");
        assert_eq!(inspect(&d, &own).unwrap().only_here.inside, ["tool"]);
        done(&d);
    }

    #[test]
    fn only_folders_neuralagent_made_are_found() {
        let d = repo();
        let ours = worktree_create(&d, "claude-1").unwrap();
        note(&ours, Some("Fix the login"), &home());
        let old = worktree_create(&d, "before-notes").unwrap();
        let gone = worktree_create(&d, "gone").unwrap();
        commit(&gone.path, "g.txt", "agent\n");
        std::fs::remove_dir_all(&gone.path).unwrap();
        // The person's own: anywhere, and even in our folder.
        let mine = d.with_file_name("mine");
        run(&d, &["worktree", "add", "-q", "-b", "mine", mine.to_str().unwrap()]);
        run(&d, &["worktree", "add", "-q", "-b", "hand", d.join(WORKTREE_DIR).join("by-hand").to_str().unwrap()]);
        // Another NeuralAgent's.
        let other = worktree_create(&d, "other").unwrap();
        note(&other, None, &d);
        let mut found = made_here(&d, &home()).unwrap();
        found.sort_by(|a, b| a.info.path.cmp(&b.info.path));
        let names: Vec<_> = found.iter().map(|t| (t.info.branch.as_str(), t.title.as_deref())).collect();
        assert_eq!(
            names,
            [("neuralagent/before-notes", None), ("neuralagent/claude-1", Some("Fix the login")), ("neuralagent/gone", None)]
        );
        assert_eq!((&found[0].info.base, found[1].info.from.as_deref()), (&old.base, Some("main")));
        assert!(last_used(&found[1]) > 0);
        // The folder is gone, its commit is not.
        let w = inspect(&d, &gone).unwrap();
        assert_eq!((w.gone, w.files, w.additions, w.only_here.commits), (true, 1, 1, 1), "{w:?}");
        std::fs::remove_dir_all(&mine).unwrap();
        merge(&d, &found[2].info, "gone").unwrap();
        assert_eq!(remove_if_empty(&d, &gone).unwrap(), None);
        assert!(d.join("g.txt").exists());
        let left = run(&d, &["worktree", "list"]);
        assert!(left.contains("mine") && !left.contains("worktrees/gone"), "it forgot one of the person's: {left}");
        done(&d);
    }

    #[test]
    fn a_folder_is_measured_with_a_limit() {
        let d = repo();
        put(&d, "big.bin", &"x".repeat(300_000));
        let s = size(&d, Duration::from_secs(5));
        assert!(s.bytes >= 300_000 && !s.more, "{s:?}");
        assert!(size(&d, Duration::ZERO).more);
        done(&d);
    }
}
