//! Git through the `git` CLI: a summary per workspace, the changed files and their diff, and one
//! worktree per agent (`<repo>/.neuralagent/worktrees/<name>`, hidden via `.git/info/exclude`)
//! that can be merged back or thrown away.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{Context, Result, bail};
use na_protocol::{GitChanges, GitDiff, GitFile, GitFileStatus, GitSummary, WorktreeInfo};

/// Diffs bigger than this are cut (the UI says so).
const MAX_DIFF: usize = 512 * 1024;
/// `git hash-object -t tree /dev/null`: what to diff against before the first commit.
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
pub const WORKTREE_DIR: &str = ".neuralagent/worktrees";

fn command() -> Command {
    let mut c = Command::new("git");
    crate::limits::original(&mut c);
    // Tests do not depend on the setup of whoever runs them (signed commits, hooks, diff options).
    #[cfg(test)]
    c.env("GIT_CONFIG_NOSYSTEM", "1").env("GIT_CONFIG_GLOBAL", std::env::temp_dir().join("na-git-no-config"));
    c
}

fn git(dir: &Path, args: &[&str]) -> Result<String> {
    let out = command()
        .arg("-C")
        .arg(dir)
        .args(["-c", "core.quotepath=off"])
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .output()
        .context("running git (is it installed?)")?;
    if !out.status.success() {
        let msg = String::from_utf8_lossy(&out.stderr);
        bail!("{}", msg.trim().lines().last().unwrap_or("git failed").trim_start_matches("fatal: "));
    }
    Ok(String::from_utf8_lossy(&out.stdout).into_owned())
}

pub fn is_repo(dir: &Path) -> bool {
    git(dir, &["rev-parse", "--is-inside-work-tree"]).is_ok_and(|s| s.trim() == "true")
}

/// Branch, number of changed files, ahead/behind upstream. `None` if not a repository.
pub fn summary(dir: &Path) -> Option<GitSummary> {
    let out = git(dir, &["status", "--porcelain=v2", "--branch", "-z"]).ok()?;
    parse_summary(&out, || git(dir, &["rev-parse", "--short", "HEAD"]).ok())
}

/// The summary from `git status --porcelain=v2 --branch -z` (also run on another computer over
/// SSH). `head` names a detached HEAD.
pub fn parse_summary(out: &str, head: impl FnOnce() -> Option<String>) -> Option<GitSummary> {
    let mut s = GitSummary { branch: String::new(), changed: 0, ahead: 0, behind: 0 };
    let mut fields = out.split('\0');
    while let Some(f) = fields.next() {
        if let Some(b) = f.strip_prefix("# branch.head ") {
            s.branch = b.to_string();
        } else if let Some(ab) = f.strip_prefix("# branch.ab ") {
            let mut it = ab.split(' ');
            s.ahead = it.next().and_then(|a| a.trim_start_matches('+').parse().ok()).unwrap_or(0);
            s.behind = it.next().and_then(|b| b.trim_start_matches('-').parse().ok()).unwrap_or(0);
        } else if f.starts_with("2 ") {
            // A rename is followed by its original path.
            fields.next();
            s.changed += 1;
        } else if f.starts_with(['1', 'u', '?']) {
            s.changed += 1;
        }
    }
    if s.branch == "(detached)" {
        s.branch = head().map(|h| h.trim().to_string()).unwrap_or(s.branch);
    }
    Some(s)
}

fn head_or_empty(dir: &Path) -> String {
    git(dir, &["rev-parse", "--verify", "-q", "HEAD"]).map(|h| h.trim().to_string()).unwrap_or_else(|_| EMPTY_TREE.into())
}

/// Files changed in `dir` compared to `base` (default: HEAD), including untracked ones.
pub fn changes(dir: &Path, base: Option<&str>) -> Result<GitChanges> {
    if !is_repo(dir) {
        bail!("this folder is not a git repository");
    }
    let base = base.map(str::to_string).unwrap_or_else(|| head_or_empty(dir));
    let mut files: Vec<GitFile> = Vec::new();
    // `--name-status -z`: status NUL path [NUL new-path for renames/copies]
    let names = git(dir, &["diff", "--name-status", "-z", "-M", &base, "--"])?;
    let mut it = names.split('\0').filter(|f| !f.is_empty());
    while let Some(st) = it.next() {
        let Some(path) = it.next() else { break };
        let (status, path, from) = match st.chars().next() {
            Some('A') => (GitFileStatus::Added, path.to_string(), None),
            Some('D') => (GitFileStatus::Deleted, path.to_string(), None),
            Some('R' | 'C') => (GitFileStatus::Renamed, it.next().unwrap_or(path).to_string(), Some(path.to_string())),
            Some('U') => (GitFileStatus::Conflicted, path.to_string(), None),
            _ => (GitFileStatus::Modified, path.to_string(), None),
        };
        files.push(GitFile { path, from, status, additions: 0, deletions: 0 });
    }
    // `--numstat -z`: "add\tdel\tpath" NUL, or for renames "add\tdel\t" NUL from NUL to
    let nums = git(dir, &["diff", "--numstat", "-z", "-M", &base, "--"])?;
    let mut it = nums.split('\0').filter(|f| !f.is_empty());
    while let Some(rec) = it.next() {
        let mut p = rec.splitn(3, '\t');
        let (a, d, path) = (p.next().unwrap_or("-"), p.next().unwrap_or("-"), p.next().unwrap_or(""));
        let path = if path.is_empty() {
            it.next();
            it.next().unwrap_or("").to_string()
        } else {
            path.to_string()
        };
        if let Some(f) = files.iter_mut().find(|f| f.path == path) {
            f.additions = a.parse().unwrap_or(0);
            f.deletions = d.parse().unwrap_or(0);
        }
    }
    for path in git(dir, &["ls-files", "--others", "--exclude-standard", "-z"])?.split('\0').filter(|f| !f.is_empty()) {
        let lines = std::fs::read(dir.join(path)).map(|b| if b.contains(&0) { 0 } else { bytecount_lines(&b) }).unwrap_or(0);
        files.push(GitFile { path: path.to_string(), from: None, status: GitFileStatus::Untracked, additions: lines, deletions: 0 });
    }
    files.sort_by(|a, b| a.path.cmp(&b.path));
    let s = summary(dir);
    Ok(GitChanges {
        branch: s.as_ref().map(|s| s.branch.clone()).unwrap_or_default(),
        ahead: s.as_ref().map_or(0, |s| s.ahead),
        behind: s.as_ref().map_or(0, |s| s.behind),
        files,
    })
}

fn bytecount_lines(b: &[u8]) -> u32 {
    let n = b.iter().filter(|&&c| c == b'\n').count();
    (n + usize::from(!b.is_empty() && !b.ends_with(b"\n"))) as u32
}

/// Unified diff of everything (or one file) in `dir` compared to `base`; untracked files show
/// as added.
pub fn diff(dir: &Path, base: Option<&str>, file: Option<&str>) -> Result<GitDiff> {
    let base = base.map(str::to_string).unwrap_or_else(|| head_or_empty(dir));
    let mut args = vec!["diff", "-M", "--no-color", "--no-ext-diff", &base, "--"];
    if let Some(f) = file {
        args.push(f);
    }
    let mut text = git(dir, &args)?;
    let untracked = git(dir, &["ls-files", "--others", "--exclude-standard", "-z"])?;
    for path in untracked.split('\0').filter(|p| !p.is_empty() && file.is_none_or(|f| f == *p)) {
        if text.len() > MAX_DIFF {
            break;
        }
        // Exit code 1 means "there are differences", which is the point here.
        if let Ok(out) = command().arg("-C").arg(dir).args(["diff", "--no-color", "--no-index", "--", null_device(), path]).output() {
            text.push_str(&String::from_utf8_lossy(&out.stdout));
        }
    }
    let truncated = text.len() > MAX_DIFF;
    if truncated {
        let mut cut = MAX_DIFF;
        while !text.is_char_boundary(cut) {
            cut -= 1;
        }
        text.truncate(cut);
    }
    Ok(GitDiff { text, truncated })
}

fn null_device() -> &'static str {
    if cfg!(windows) { "NUL" } else { "/dev/null" }
}

/// A new branch `neuralagent/<name>` checked out in `<repo>/.neuralagent/worktrees/<name>`.
pub fn worktree_create(repo: &Path, name: &str) -> Result<WorktreeInfo> {
    if !is_repo(repo) {
        bail!("this workspace is not a git repository");
    }
    let base = git(repo, &["rev-parse", "--verify", "-q", "HEAD"]).map_err(|_| anyhow::anyhow!("the repository has no commits yet"))?;
    let base = base.trim().to_string();
    let top = PathBuf::from(git(repo, &["rev-parse", "--show-toplevel"])?.trim());
    hide_worktrees(&top)?;
    let path = top.join(WORKTREE_DIR).join(name);
    let branch = format!("neuralagent/{name}");
    std::fs::create_dir_all(path.parent().unwrap_or(&top))?;
    git(&top, &["worktree", "add", "-q", "-b", &branch, &path.to_string_lossy(), &base])?;
    Ok(WorktreeInfo { path: path.to_string_lossy().into_owned(), branch, base })
}

/// Keeps `.neuralagent/` out of `git status` without touching the user's `.gitignore`.
fn hide_worktrees(top: &Path) -> Result<()> {
    let common = PathBuf::from(git(top, &["rev-parse", "--git-common-dir"])?.trim());
    let common = if common.is_absolute() { common } else { top.join(common) };
    let exclude = common.join("info").join("exclude");
    let current = match std::fs::read(&exclude) {
        Ok(b) => String::from_utf8_lossy(&b).into_owned(),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(e) => return Err(e).with_context(|| format!("reading {}", exclude.display())),
    };
    if !current.lines().any(|l| l.trim() == "/.neuralagent/") {
        std::fs::create_dir_all(exclude.parent().unwrap_or(&common))?;
        let sep = if current.is_empty() || current.ends_with('\n') { "" } else { "\n" };
        // Only ever added to: it is the user's file.
        let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&exclude)?;
        f.write_all(format!("{sep}# NeuralAgent agent worktrees\n/.neuralagent/\n").as_bytes())?;
    }
    Ok(())
}

/// Whether the agent changed anything in its worktree (committed or not). When git cannot say, it did:
/// what is not dirty is deleted.
pub fn worktree_dirty(wt: &WorktreeInfo) -> bool {
    let dir = Path::new(&wt.path);
    let commits = |to: &str| git(dir, &["rev-list", "--count", &format!("{}..{to}", wt.base)]).map(|n| n.trim() != "0").unwrap_or(true);
    uncommitted(dir).unwrap_or(true) || commits("HEAD") || commits(&wt.branch)
}

/// Changed or new files, whatever the user's git leaves out of its status.
fn uncommitted(dir: &Path) -> Result<bool> {
    Ok(!git(dir, &["status", "--porcelain", "--untracked-files=normal"])?.trim().is_empty())
}

/// Commits what the agent left uncommitted and merges what it has into the branch checked out in
/// `repo`; the worktree stays. On a conflict the repository is as it was. The number of its commits
/// so far, and the branch they are in now.
pub fn worktree_merge(repo: &Path, wt: &WorktreeInfo, message: &str) -> Result<(u32, String)> {
    let dir = Path::new(&wt.path);
    let target = summary(repo).map(|s| s.branch).unwrap_or_else(|| "the current branch".into());
    // A merge of the user's own that is not finished: ours could not start, and it is not ours to abort.
    let unmerged = |repo: &Path| git(repo, &["diff", "--name-only", "--diff-filter=U"]);
    if git(repo, &["rev-parse", "-q", "--verify", "MERGE_HEAD"]).is_ok() || !unmerged(repo)?.trim().is_empty() {
        bail!("there is an unfinished merge in {target}. Finish or abort it first; nothing was changed");
    }
    if uncommitted(dir)? {
        git(dir, &["add", "-A"])?;
        let mut args = identity(dir);
        args.extend(["commit", "-q", "-m", message].map(String::from));
        git(dir, &args.iter().map(String::as_str).collect::<Vec<_>>())?;
    }
    // Where the agent is now, on its branch or not.
    let head = git(dir, &["rev-parse", "--verify", "HEAD"])?.trim().to_string();
    let commits: u32 =
        git(dir, &["rev-list", "--count", &format!("{}..{head}", wt.base)])?.trim().parse().context("counting the agent's commits")?;
    if commits > 0 {
        let mut args = identity(repo);
        args.extend(["merge", "--no-edit", "-m", message, &head].map(String::from));
        if let Err(e) = git(repo, &args.iter().map(String::as_str).collect::<Vec<_>>()) {
            let conflicts = unmerged(repo).unwrap_or_default();
            // (Nothing to abort when it did not even start.)
            let _ = git(repo, &["merge", "--abort"]);
            if !conflicts.trim().is_empty() {
                let files: Vec<&str> = conflicts.lines().take(5).collect();
                bail!(
                    "merging into {target} would conflict in {}. Nothing was changed; ask the agent to merge {target} into its branch first",
                    files.join(", ")
                );
            }
            bail!("could not merge into {target}: {e}");
        }
    }
    Ok((commits, target))
}

/// Removes the worktree folder and its branch, whatever is in them.
pub fn worktree_remove(repo: &Path, wt: &WorktreeInfo) -> Result<()> {
    if Path::new(&wt.path).exists() {
        git(repo, &["worktree", "remove", "--force", &wt.path])?;
    } else {
        let _ = git(repo, &["worktree", "prune"]);
    }
    let _ = git(repo, &["branch", "-D", &wt.branch]);
    Ok(())
}

/// Removes a worktree with nothing in it that would be lost: git itself refuses the folder when a
/// file was changed meanwhile, and the branch stays when it has commits that are nowhere else.
pub fn worktree_remove_clean(repo: &Path, wt: &WorktreeInfo) -> Result<()> {
    if let Err(e) = git(repo, &["worktree", "remove", &wt.path]) {
        // (It also refuses one with submodules, however clean.)
        if uncommitted(Path::new(&wt.path))? {
            return Err(e);
        }
        git(repo, &["worktree", "remove", "--force", &wt.path])?;
    }
    let elsewhere = |other: &str| git(repo, &["merge-base", "--is-ancestor", &wt.branch, other]).is_ok();
    if elsewhere(&wt.base) || elsewhere("HEAD") {
        let _ = git(repo, &["branch", "-D", &wt.branch]);
    }
    Ok(())
}

/// `-c user.name=… -c user.email=…` when the user has not set an identity, so commits work.
fn identity(dir: &Path) -> Vec<String> {
    let set = |k: &str| git(dir, &["config", k]).is_ok_and(|v| !v.trim().is_empty());
    let mut a = Vec::new();
    if !set("user.name") {
        a.extend(["-c".into(), "user.name=NeuralAgent".into()]);
    }
    if !set("user.email") {
        a.extend(["-c".into(), "user.email=agent@neuralagent.invalid".into()]);
    }
    a
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repo() -> PathBuf {
        let d = std::env::temp_dir().join(format!("na-git-{}", rand::random::<u32>()));
        std::fs::create_dir_all(&d).unwrap();
        git(&d, &["init", "-q", "-b", "main"]).unwrap();
        // Windows runners convert line endings on checkout; the tests compare bytes.
        git(&d, &["config", "core.autocrlf", "false"]).unwrap();
        std::fs::write(d.join("a.txt"), "one\ntwo\n").unwrap();
        git(&d, &["add", "."]).unwrap();
        let mut c = identity(&d);
        c.extend(["commit", "-q", "-m", "init"].map(String::from));
        git(&d, &c.iter().map(String::as_str).collect::<Vec<_>>()).unwrap();
        d
    }

    #[test]
    fn changes_and_diff() {
        let d = repo();
        std::fs::write(d.join("a.txt"), "one\nTWO\nthree\n").unwrap();
        std::fs::write(d.join("new file.txt"), "hi\n").unwrap();
        let c = changes(&d, None).unwrap();
        assert_eq!(c.branch, "main");
        let a = c.files.iter().find(|f| f.path == "a.txt").unwrap();
        assert_eq!((a.status, a.additions, a.deletions), (GitFileStatus::Modified, 2, 1));
        let n = c.files.iter().find(|f| f.path == "new file.txt").unwrap();
        assert_eq!((n.status, n.additions), (GitFileStatus::Untracked, 1));
        assert_eq!(summary(&d).unwrap().changed, 2);
        let t = diff(&d, None, None).unwrap().text;
        assert!(t.contains("+TWO") && t.contains("-two") && t.contains("+hi"), "{t}");
        let one = diff(&d, None, Some("new file.txt")).unwrap().text;
        assert!(one.contains("+hi") && !one.contains("TWO"));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn worktree_merge_and_discard() {
        let d = repo();
        let wt = worktree_create(&d, "claude-1").unwrap();
        assert!(Path::new(&wt.path).join("a.txt").exists());
        // the worktree folder does not show up as a change in the main checkout
        assert_eq!(summary(&d).unwrap().changed, 0);
        assert!(!worktree_dirty(&wt));
        std::fs::write(Path::new(&wt.path).join("b.txt"), "agent\n").unwrap();
        assert!(worktree_dirty(&wt));
        let c = changes(Path::new(&wt.path), Some(&wt.base)).unwrap();
        assert_eq!(c.files.len(), 1);
        assert_eq!(worktree_merge(&d, &wt, "Claude: add b").unwrap(), (1, "main".to_string()));
        assert_eq!(std::fs::read_to_string(d.join("b.txt")).unwrap(), "agent\n");
        // A file it wrote a moment later: still there.
        std::fs::write(Path::new(&wt.path).join("late.txt"), "agent\n").unwrap();
        worktree_remove_clean(&d, &wt).unwrap_err();
        assert_eq!(worktree_merge(&d, &wt, "Claude: add late").unwrap().0, 2);
        worktree_remove_clean(&d, &wt).unwrap();
        assert!(d.join("late.txt").exists());
        assert!(!Path::new(&wt.path).exists());
        assert!(git(&d, &["branch", "--list", &wt.branch]).unwrap().trim().is_empty());

        // a conflicting merge changes nothing
        let wt = worktree_create(&d, "codex-2").unwrap();
        std::fs::write(Path::new(&wt.path).join("a.txt"), "agent version\n").unwrap();
        std::fs::write(d.join("a.txt"), "my version\n").unwrap();
        let mut c = identity(&d);
        c.extend(["commit", "-qam", "mine"].map(String::from));
        git(&d, &c.iter().map(String::as_str).collect::<Vec<_>>()).unwrap();
        let e = worktree_merge(&d, &wt, "Codex").unwrap_err().to_string();
        assert!(e.contains("conflict in a.txt"), "{e}");
        assert_eq!(std::fs::read_to_string(d.join("a.txt")).unwrap(), "my version\n");
        assert_eq!(summary(&d).unwrap().changed, 0);
        worktree_remove(&d, &wt).unwrap();
        assert!(!Path::new(&wt.path).exists());
        std::fs::remove_dir_all(&d).unwrap();
    }

    /// Every way in which git may not answer, or not tell everything: the work is kept.
    #[test]
    fn work_that_cannot_be_checked_counts_as_work() {
        let d = repo();
        let run = |dir: &Path, args: &[&str]| git(dir, args).unwrap();
        let file = |wt: &WorktreeInfo, name: &str| Path::new(&wt.path).join(name);
        // Not a repository any more, as far as git can tell.
        let lost = worktree_create(&d, "lost").unwrap();
        std::fs::write(file(&lost, "b.txt"), "agent\n").unwrap();
        std::fs::write(file(&lost, ".git"), "gitdir: /nowhere\n").unwrap();
        assert!(worktree_dirty(&lost));
        // The person's git leaves new files out of its status.
        run(&d, &["config", "status.showUntrackedFiles", "no"]);
        let quiet = worktree_create(&d, "quiet").unwrap();
        assert!(!worktree_dirty(&quiet));
        std::fs::write(file(&quiet, "b.txt"), "agent\n").unwrap();
        assert!(worktree_dirty(&quiet));
        worktree_merge(&d, &quiet, "quiet").unwrap();
        assert!(d.join("b.txt").exists(), "merged without its new file, and the file deleted");
        // The agent went on without a branch, or on one of its own.
        let off = worktree_create(&d, "off").unwrap();
        run(Path::new(&off.path), &["config", "user.name", "t"]);
        run(Path::new(&off.path), &["config", "user.email", "t@example.invalid"]);
        run(Path::new(&off.path), &["checkout", "-q", "--detach"]);
        std::fs::write(file(&off, "c.txt"), "agent\n").unwrap();
        run(Path::new(&off.path), &["add", "."]);
        run(Path::new(&off.path), &["commit", "-qm", "c"]);
        worktree_merge(&d, &off, "off").unwrap();
        assert!(d.join("c.txt").exists(), "merged without its commit, and the commit gone");
        let left = worktree_create(&d, "left").unwrap();
        std::fs::write(file(&left, "e.txt"), "agent\n").unwrap();
        run(Path::new(&left.path), &["add", "."]);
        run(Path::new(&left.path), &["commit", "-qm", "e"]);
        run(Path::new(&left.path), &["checkout", "-q", "--detach", "HEAD~1"]);
        assert!(worktree_dirty(&left), "its branch has a commit");
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn the_exclude_file_of_a_repository_is_only_added_to() {
        let d = repo();
        let exclude = d.join(".git/info/exclude");
        std::fs::write(&exclude, b"/caf\xe9").unwrap();
        worktree_create(&d, "one").unwrap();
        worktree_create(&d, "two").unwrap();
        let now = std::fs::read(&exclude).unwrap();
        assert!(now.starts_with(b"/caf\xe9\n"), "{:?}", String::from_utf8_lossy(&now));
        assert_eq!(String::from_utf8_lossy(&now).matches("/.neuralagent/").count(), 1);
        std::fs::remove_dir_all(&d).unwrap();
    }
}
