//! Search over past agent conversations on this computer, so they can be resumed: Claude Code
//! (`~/.claude/projects/<folder>/<id>.jsonl`) and Codex (`~/.codex/sessions/Y/M/D/*.jsonl`).
//! Only titles and the user's own prompts are indexed, never tool output or answers. The index
//! lives in memory and reads only what was added to a file since the last look.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::SystemTime;

use na_protocol::HistoryEntry;
use parking_lot::Mutex;
use serde_json::Value;

use crate::usage::Roots;

/// Prompts kept per conversation and characters per prompt.
const MAX_PROMPTS: usize = 200;
const MAX_PROMPT_CHARS: usize = 600;
/// Lines longer than this are tool output or attachments, never a typed prompt.
const MAX_LINE: usize = 64 * 1024;

struct Convo {
    engine: &'static str,
    id: String,
    cwd: String,
    title: Option<String>,
    prompts: Vec<String>,
    updated_at: i64,
}

/// Per transcript file: modified time and size when read, and what it contained.
struct Indexed {
    mtime: SystemTime,
    len: u64,
    /// Read up to here (the end of a line): the next look goes on from there.
    offset: u64,
    convo: Convo,
}

#[derive(Default)]
pub struct History {
    files: Mutex<HashMap<PathBuf, Indexed>>,
    /// The newest search: one that is no longer it stops reading, nobody waits for its answer.
    newest: AtomicU64,
}

impl History {
    /// Newest first; every word of `query` must appear (case-insensitive). `allow` filters by cwd.
    pub fn search(&self, roots: &Roots, query: &str, limit: usize, allow: impl Fn(&str) -> bool) -> Vec<HistoryEntry> {
        let me = self.newest.fetch_add(1, Ordering::SeqCst) + 1;
        self.refresh(roots, || self.newest.load(Ordering::SeqCst) != me);
        let words: Vec<String> = query.split_whitespace().map(str::to_lowercase).collect();
        let files = self.files.lock();
        let mut hits: Vec<HistoryEntry> = files
            .values()
            .map(|f| &f.convo)
            .filter(|c| !c.id.is_empty() && !c.prompts.is_empty() && allow(&c.cwd))
            .filter_map(|c| matches(c, &words))
            .collect();
        hits.sort_by_key(|h| std::cmp::Reverse(h.updated_at));
        hits.truncate(limit);
        hits
    }

    fn refresh(&self, roots: &Roots, given_up: impl Fn() -> bool) {
        let mut found = vec![];
        for dir in roots.claude.iter().flat_map(|c| subdirs(&c.join("projects"))) {
            found.extend(jsonl(&dir).into_iter().map(|p| (p, "claude")));
        }
        for y in roots.codex.iter().flat_map(|c| subdirs(&c.join("sessions"))) {
            for m in subdirs(&y) {
                for d in subdirs(&m) {
                    found.extend(jsonl(&d).into_iter().map(|p| (p, "codex")));
                }
            }
        }
        let mut files = self.files.lock();
        let live: std::collections::HashSet<&PathBuf> = found.iter().map(|(p, _)| p).collect();
        files.retain(|p, _| live.contains(p));
        for (path, engine) in &found {
            if given_up() {
                return;
            }
            let Ok(meta) = std::fs::metadata(path) else { continue };
            let (mtime, len) = (meta.modified().unwrap_or(SystemTime::UNIX_EPOCH), meta.len());
            // Transcripts only grow: what was read stays. A shorter one is another file.
            let (offset, mut convo) = match files.remove(path) {
                Some(f) if f.mtime == mtime && f.len == len => {
                    files.insert(path.clone(), f);
                    continue;
                }
                Some(f) if f.len <= len => (f.offset, f.convo),
                _ => (0, Convo::new(path, engine)),
            };
            convo.updated_at = mtime.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
            match read(path, offset, &mut convo) {
                Ok(offset) => {
                    files.insert(path.clone(), Indexed { mtime, len, offset, convo });
                }
                Err(e) => tracing::debug!("history {}: {e}", path.display()),
            }
        }
    }
}

fn subdirs(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect()
}

fn jsonl(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "jsonl"))
        .collect()
}

impl Convo {
    fn new(path: &Path, engine: &'static str) -> Convo {
        // (Codex says its id in the file.)
        let id = if engine == "claude" { path.file_stem().map(|s| s.to_string_lossy().into_owned()) } else { None };
        Convo { engine, id: id.unwrap_or_default(), cwd: String::new(), title: None, prompts: vec![], updated_at: 0 }
    }
}

/// Reads on from `offset`; returns where the last whole line ended.
fn read(path: &Path, mut offset: u64, c: &mut Convo) -> std::io::Result<u64> {
    let mut f = std::fs::File::open(path)?;
    f.seek(SeekFrom::Start(offset))?;
    let mut r = BufReader::with_capacity(256 * 1024, f);
    let mut line = Vec::new();
    loop {
        line.clear();
        let n = r.read_until(b'\n', &mut line)?;
        // A last line without an end: taken once it can be read, else when the rest is there.
        if n == 0 || (line.last() != Some(&b'\n') && serde_json::from_slice::<serde::de::IgnoredAny>(&line).is_err()) {
            return Ok(offset);
        }
        offset += n as u64;
        if line.len() > MAX_LINE {
            continue;
        }
        match c.engine {
            "claude" => claude_line(c, &line),
            _ => codex_line(c, &line),
        }
    }
}

fn has(line: &[u8], needle: &str) -> bool {
    memchr::memmem::find(line, needle.as_bytes()).is_some()
}

fn claude_line(c: &mut Convo, line: &[u8]) {
    if has(line, "\"type\":\"ai-title\"") {
        if let Ok(v) = serde_json::from_slice::<Value>(line)
            && let Some(t) = v["aiTitle"].as_str()
        {
            c.title = Some(t.to_string());
        }
        return;
    }
    if !has(line, "\"type\":\"user\"") || has(line, "tool_result") {
        return;
    }
    let Ok(v) = serde_json::from_slice::<Value>(line) else { return };
    if v["type"] != "user" || v["isMeta"] == true || v["isSidechain"] == true || v["isCompactSummary"] == true {
        return;
    }
    if c.cwd.is_empty()
        && let Some(cwd) = v["cwd"].as_str()
    {
        c.cwd = cwd.to_string();
    }
    let content = &v["message"]["content"];
    let text = match content {
        Value::String(s) => s.clone(),
        Value::Array(items) => {
            items.iter().filter_map(|i| (i["type"] == "text").then(|| i["text"].as_str()).flatten()).collect::<Vec<_>>().join("\n")
        }
        _ => return,
    };
    push_prompt(c, &text);
}

fn codex_line(c: &mut Convo, line: &[u8]) {
    let meta = has(line, "\"type\":\"session_meta\"");
    if !meta && !has(line, "\"role\":\"user\"") {
        return;
    }
    let Ok(v) = serde_json::from_slice::<Value>(line) else { return };
    let p = &v["payload"];
    if meta {
        c.id = p["id"].as_str().unwrap_or_default().to_string();
        c.cwd = p["cwd"].as_str().unwrap_or_default().to_string();
        return;
    }
    if v["type"] == "response_item" && p["role"] == "user" {
        let text = p["content"].as_array().into_iter().flatten().filter_map(|i| i["text"].as_str()).collect::<Vec<_>>().join("\n");
        push_prompt(c, &text);
    }
}

/// Keeps what the user typed; drops wrapper messages the CLIs inject (`<command-name>`,
/// `<environment_context>` and the like).
fn push_prompt(c: &mut Convo, text: &str) {
    let t = text.trim();
    if t.is_empty() || t.starts_with('<') || c.prompts.len() >= MAX_PROMPTS {
        return;
    }
    c.prompts.push(t.chars().take(MAX_PROMPT_CHARS).collect());
}

fn matches(c: &Convo, words: &[String]) -> Option<HistoryEntry> {
    let title = c.title.clone().unwrap_or_else(|| one_line(&c.prompts[0], 90));
    let mut snippet = None;
    if !words.is_empty() {
        let hay = format!("{}\n{}\n{}", title, c.cwd, c.prompts.join("\n")).to_lowercase();
        if !words.iter().all(|w| hay.contains(w.as_str())) {
            return None;
        }
        snippet = c.prompts.iter().find_map(|p| around(p, &words[0]));
    }
    Some(HistoryEntry {
        engine: c.engine.into(),
        id: c.id.clone(),
        cwd: c.cwd.clone(),
        title,
        snippet,
        prompts: c.prompts.len() as u32,
        updated_at: c.updated_at,
    })
}

fn one_line(s: &str, max: usize) -> String {
    let flat = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if flat.chars().count() <= max { flat } else { format!("{}…", flat.chars().take(max).collect::<String>().trim_end()) }
}

/// The prompt shortened to ~120 characters around the first match of `word`.
fn around(prompt: &str, word: &str) -> Option<String> {
    let flat = prompt.split_whitespace().collect::<Vec<_>>().join(" ");
    let chars: Vec<char> = flat.chars().collect();
    let lower: Vec<char> = flat.to_lowercase().chars().collect();
    let w: Vec<char> = word.chars().collect();
    // Lowercasing can change the length of some characters; then just show the start.
    let at = if lower.len() == chars.len() { lower.windows(w.len()).position(|x| x == w.as_slice())? } else { 0 };
    let start = at.saturating_sub(40);
    let end = (start + 120).min(chars.len());
    let mut s: String = chars[start..end].iter().collect();
    if start > 0 {
        s = format!("…{s}");
    }
    if end < chars.len() {
        s.push('…');
    }
    Some(s)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn indexes_prompts_and_finds_them() {
        let home = std::env::temp_dir().join(format!("na-history-{}", std::process::id()));
        let claude = home.join(".claude/projects/-w");
        let codex = home.join(".codex/sessions/2026/10/29");
        std::fs::create_dir_all(&claude).unwrap();
        std::fs::create_dir_all(&codex).unwrap();
        let lines = [
            r#"{"type":"user","cwd":"/w","isMeta":true,"message":{"role":"user","content":"<local-command-caveat>x"}}"#,
            r#"{"type":"user","cwd":"/w","message":{"role":"user","content":"Fix the login redirect bug on the website"}}"#,
            r#"{"type":"user","cwd":"/w","message":{"role":"user","content":[{"type":"tool_result","content":"secret tool output"}]}}"#,
            r#"{"type":"assistant","message":{"content":"answer text"}}"#,
            r#"{"type":"ai-title","aiTitle":"Login redirect fix","sessionId":"abc"}"#,
        ];
        std::fs::write(claude.join("abc.jsonl"), lines.join("\n")).unwrap();
        let codex_lines = [
            r#"{"type":"session_meta","payload":{"id":"019a","cwd":"/api"}}"#,
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"<environment_context>..."}]}}"#,
            r#"{"type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"Add rate limiting to the API"}]}}"#,
        ];
        std::fs::write(codex.join("rollout-1.jsonl"), codex_lines.join("\n")).unwrap();

        let h = History::default();
        let roots = Roots { claude: vec![home.join(".claude")], codex: vec![home.join(".codex")] };
        let all = h.search(&roots, "", 10, |_| true);
        assert_eq!(all.len(), 2);
        let hit = h.search(&roots, "LOGIN website", 10, |_| true);
        assert_eq!(hit.len(), 1);
        assert_eq!((hit[0].engine.as_str(), hit[0].id.as_str(), hit[0].title.as_str()), ("claude", "abc", "Login redirect fix"));
        assert_eq!(hit[0].prompts, 1, "wrapper messages and tool output are not prompts");
        assert!(hit[0].snippet.as_deref().unwrap().contains("login redirect"));
        assert!(h.search(&roots, "secret", 10, |_| true).is_empty(), "tool output is not indexed");
        assert!(h.search(&roots, "answer", 10, |_| true).is_empty(), "answers are not indexed");
        let codex_hit = h.search(&roots, "rate limiting", 10, |_| true);
        assert_eq!((codex_hit[0].engine.as_str(), codex_hit[0].id.as_str(), codex_hit[0].cwd.as_str()), ("codex", "019a", "/api"));
        assert!(h.search(&roots, "", 10, |cwd| cwd == "/api").iter().all(|e| e.cwd == "/api"));

        // It goes on where it stopped: what was read is not read again, half a line waits for its end.
        let add = |s: &str| {
            use std::io::Write;
            let mut f = std::fs::OpenOptions::new().append(true).open(claude.join("abc.jsonl")).unwrap();
            f.write_all(s.as_bytes()).unwrap();
        };
        let prompts = || h.search(&roots, "login", 10, |_| true)[0].prompts;
        let more = r#"{"type":"user","cwd":"/w","message":{"role":"user","content":"Now the signup page"}}"#;
        add(&format!("\n{}", &more[..40]));
        assert_eq!(prompts(), 1);
        add(&more[40..]);
        assert_eq!(prompts(), 2);
        add("\n");
        assert_eq!(prompts(), 2);
        // Another, shorter file in its place starts over.
        std::fs::write(claude.join("abc.jsonl"), more).unwrap();
        assert!(h.search(&roots, "login", 10, |_| true).is_empty());
        assert_eq!(h.search(&roots, "signup", 10, |_| true)[0].prompts, 1);
        let _ = std::fs::remove_dir_all(home);
    }
}
