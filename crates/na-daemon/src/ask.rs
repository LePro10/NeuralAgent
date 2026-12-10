//! What an agent's permission question asks, in plain words: the `attention` line of a
//! `PermissionRequest` hook, which the desktop shows as the notification's body and Neural and
//! Autopilot read ("Wants to run: npm test", "Wants to edit src/app.ts"). Never a raw protocol
//! word: the question and plan tools get their own sentence.
use serde_json::Value;
use std::path::Path;

/// Longest command or detail kept in the line.
const MAX: usize = 120;

/// The line for `tool` asking with `input` (the hook's `tool_input`); paths relative to `cwd`.
pub fn ask_text(tool: &str, input: &Value, cwd: Option<&str>) -> String {
    let s = |k: &str| input.get(k).and_then(Value::as_str).map(str::trim).filter(|v| !v.is_empty());
    let path = |k: &str| s(k).map(|p| relative(p, cwd));
    let said = match tool {
        "Bash" | "PowerShell" => s("command").map(|c| format!("Wants to run: {}", clip(first_line(c)))),
        "Edit" | "MultiEdit" => path("file_path").map(|p| format!("Wants to edit {p}")),
        "NotebookEdit" => path("notebook_path").map(|p| format!("Wants to edit {p}")),
        "Write" => path("file_path").map(|p| format!("Wants to write {p}")),
        "Read" => path("file_path").map(|p| format!("Wants to read {p}")),
        "WebFetch" => s("url").map(|u| format!("Wants to open {}", host(u))),
        "WebSearch" => s("query").map(|q| format!("Wants to search the web for “{}”", clip(q))),
        "Glob" | "Grep" => s("pattern").map(|p| format!("Wants to search for “{}”", clip(p))),
        "Task" | "Agent" => Some(match s("description") {
            Some(d) => format!("Wants to start a subagent: {}", clip(d)),
            None => "Wants to start a subagent".into(),
        }),
        "AskUserQuestion" => Some(
            input["questions"][0]["question"]
                .as_str()
                .map(|q| format!("Asks: {}", clip(q)))
                .unwrap_or_else(|| "Has a question for you".into()),
        ),
        "ExitPlanMode" => Some("Wants its plan approved".into()),
        _ => None,
    };
    said.unwrap_or_else(|| match tool.strip_prefix("mcp__").and_then(|r| r.split_once("__")) {
        Some((server, name)) => format!("Wants to use {name} from {server}"),
        None => format!("Wants to use {tool}"),
    })
}

fn first_line(s: &str) -> &str {
    s.lines().find(|l| !l.trim().is_empty()).map_or(s, str::trim)
}

fn clip(s: &str) -> String {
    let s = s.trim();
    if s.chars().count() <= MAX {
        return s.to_string();
    }
    let mut out: String = s.chars().take(MAX - 1).collect();
    out.push('…');
    out
}

/// `p` relative to `cwd` when it lies inside it; else as it is.
fn relative(p: &str, cwd: Option<&str>) -> String {
    cwd.and_then(|c| Path::new(p).strip_prefix(c).ok())
        .map(|r| r.to_string_lossy().into_owned())
        .filter(|r| !r.is_empty())
        .unwrap_or_else(|| p.to_string())
}

/// The host of a web address ("https://docs.rs/serde" → "docs.rs"), or the address clipped.
fn host(u: &str) -> String {
    url_host(u).unwrap_or_else(|| clip(u))
}

fn url_host(u: &str) -> Option<String> {
    let rest = u.split_once("://")?.1;
    let h = rest.split(['/', '?', '#']).next()?.rsplit('@').next()?;
    (!h.is_empty()).then(|| h.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn says_what_the_tool_wants() {
        let cwd = Some("/work/app");
        assert_eq!(ask_text("Bash", &json!({ "command": "npm test" }), cwd), "Wants to run: npm test");
        assert_eq!(ask_text("Bash", &json!({ "command": "\n  cargo fmt\ncargo test" }), cwd), "Wants to run: cargo fmt");
        assert_eq!(ask_text("Edit", &json!({ "file_path": "/work/app/src/app.ts" }), cwd), "Wants to edit src/app.ts");
        assert_eq!(ask_text("Write", &json!({ "file_path": "/tmp/x.md" }), cwd), "Wants to write /tmp/x.md");
        assert_eq!(ask_text("NotebookEdit", &json!({ "notebook_path": "/work/app/a.ipynb" }), cwd), "Wants to edit a.ipynb");
        assert_eq!(ask_text("WebFetch", &json!({ "url": "https://docs.rs/serde/latest" }), cwd), "Wants to open docs.rs");
        assert_eq!(ask_text("Grep", &json!({ "pattern": "TODO" }), cwd), "Wants to search for “TODO”");
        assert_eq!(ask_text("Task", &json!({ "description": "Scan the repo" }), cwd), "Wants to start a subagent: Scan the repo");
    }

    #[test]
    fn plain_words_for_questions_plans_and_others() {
        let q = json!({ "questions": [{ "question": "Which database?", "options": [] }] });
        assert_eq!(ask_text("AskUserQuestion", &q, None), "Asks: Which database?");
        assert_eq!(ask_text("ExitPlanMode", &json!({ "plan": "# Plan" }), None), "Wants its plan approved");
        assert_eq!(ask_text("mcp__github__create_issue", &json!({}), None), "Wants to use create_issue from github");
        assert_eq!(ask_text("Bash", &Value::Null, None), "Wants to use Bash");
        assert_eq!(ask_text("a tool", &Value::Null, None), "Wants to use a tool");
    }

    #[test]
    fn long_commands_are_clipped() {
        let long = "x".repeat(300);
        let t = ask_text("Bash", &json!({ "command": long }), None);
        assert!(t.chars().count() <= "Wants to run: ".len() + MAX, "{t}");
        assert!(t.ends_with('…'));
    }
}
