//! One process in a pseudo terminal, mirrored by a headless VT emulator.
//!
//! The reader thread feeds every chunk into the emulator and broadcasts it, both under the same
//! lock, so `attach` can take a snapshot and subscribe without gaps or duplicates. `seq` is the
//! number of output bytes so far; clients drop frames they already have.

use std::io::{Read, Write};
use std::num::NonZeroU16;
use std::sync::Arc;
use std::time::Instant;

use anyhow::{Context, Result};
use parking_lot::Mutex;
use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};
use tokio::sync::broadcast;

const SCROLLBACK: usize = 5000;

#[derive(Clone, Debug)]
pub struct Chunk {
    /// Sequence number after this chunk.
    pub seq: u64,
    pub data: Arc<[u8]>,
}

pub struct Spawn {
    pub program: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub env: Vec<(String, String)>,
    pub env_remove: Vec<String>,
    pub cols: u16,
    pub rows: u16,
}

/// What the reader thread reports to the owner.
pub enum PtyNote {
    Output {
        bytes: usize,
    },
    Title(String),
    Bell,
    /// A local web address was printed (a dev server started).
    Url(String),
    Exited(Option<i32>),
}

#[derive(Default)]
struct Hooks {
    title: Option<String>,
    bell: bool,
}

impl vt100::Callbacks for Hooks {
    fn set_window_title(&mut self, _: &mut vt100::Screen, title: &[u8]) {
        self.title = Some(String::from_utf8_lossy(title).into_owned());
    }
    fn audible_bell(&mut self, _: &mut vt100::Screen) {
        self.bell = true;
    }
}

struct Term {
    parser: vt100::Parser<Hooks>,
    seq: u64,
}

pub struct Pty {
    term: Arc<Mutex<Term>>,
    tx: broadcast::Sender<Chunk>,
    writer: Mutex<Box<dyn Write + Send>>,
    /// `None` once closed after the child exited (Windows, see `spawn`).
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    /// Shared with the reader thread, which reaps the child even after the session was closed.
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
    /// Automatic cursor position answers: (ms after the request, bytes read then). For diagnosis.
    answers: Mutex<Vec<(u128, u64)>>,
    pub last_input: Mutex<Option<Instant>>,
}

fn nz(v: u16, fallback: u16) -> NonZeroU16 {
    NonZeroU16::new(v).or(NonZeroU16::new(fallback)).expect("fallback is non-zero")
}

/// Answers a cursor position request. ConPTY can miss an answer that arrives while it is still
/// starting up, so answer again (twice at most) while no further output shows it got through.
fn answer_cursor(pty: std::sync::Weak<Pty>, row: u16, col: u16) {
    let _ = std::thread::Builder::new().name("pty-cursor".into()).spawn(move || {
        let mut seen = None;
        let asked = Instant::now();
        // Until output moves on: ConPTY may not read its input yet right after starting.
        for wait in [0, 300, 700, 1500, 2500, 4000] {
            std::thread::sleep(std::time::Duration::from_millis(wait));
            let Some(p) = pty.upgrade() else { return };
            let seq = p.term.lock().seq;
            if seen.is_some_and(|s| s != seq) {
                return;
            }
            seen = Some(seq);
            p.answers.lock().push((asked.elapsed().as_millis(), seq));
            // One write: `write!` would send the pieces separately, and ConPTY does not
            // recognise a reply that arrives split up.
            let reply = format!("\x1b[{};{}R", row + 1, col + 1);
            let mut w = p.writer.lock();
            let _ = w.write_all(reply.as_bytes());
            let _ = w.flush();
        }
    });
}

impl Pty {
    pub fn spawn(spec: Spawn, notify: impl Fn(PtyNote) + Send + Sync + 'static) -> Result<Arc<Pty>> {
        let notify = Arc::new(notify);
        // Exactly one Exited note, from whichever thread sees the end first.
        let exited = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let size = PtySize { rows: spec.rows.max(2), cols: spec.cols.max(10), pixel_width: 0, pixel_height: 0 };
        let pair = native_pty_system().openpty(size).context("openpty")?;

        let mut cmd = CommandBuilder::new(&spec.program);
        cmd.args(&spec.args);
        cmd.cwd(&spec.cwd);
        for k in &spec.env_remove {
            cmd.env_remove(k);
        }
        for (k, v) in &spec.env {
            cmd.env(k, v);
        }
        let child = pair.slave.spawn_command(cmd).with_context(|| format!("spawn {}", spec.program))?;
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().context("pty reader")?;
        let writer = pair.master.take_writer().context("pty writer")?;
        let (tx, _) = broadcast::channel(1024);
        let term = Arc::new(Mutex::new(Term {
            parser: vt100::Parser::new_with_callbacks(nz(size.rows, 24), nz(size.cols, 80), SCROLLBACK, Hooks::default()),
            seq: 0,
        }));

        let pty = Arc::new(Pty {
            term: term.clone(),
            tx: tx.clone(),
            writer: Mutex::new(writer),
            master: Mutex::new(Some(pair.master)),
            child: Arc::new(Mutex::new(child)),
            last_input: Mutex::new(None),
            answers: Mutex::new(Vec::new()),
        });

        let weak = Arc::downgrade(&pty);
        let (note, done, reap) = (notify.clone(), exited.clone(), pty.child.clone());
        std::thread::Builder::new()
            .name("pty-read".into())
            .spawn(move || {
                let notify = note;
                let mut buf = vec![0u8; 64 * 1024];
                loop {
                    let n = match reader.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => n,
                    };
                    let (title, bell, cursor) = {
                        let mut t = term.lock();
                        t.parser.process(&buf[..n]);
                        t.seq += n as u64;
                        let _ = tx.send(Chunk { seq: t.seq, data: Arc::from(&buf[..n]) });
                        // Nobody is watching to answer a cursor position request (ConPTY sends one
                        // at startup and waits for it), so answer from our own screen.
                        let ask = tx.receiver_count() == 0 && buf[..n].windows(4).any(|w| w == b"\x1b[6n");
                        let cursor = ask.then(|| t.parser.screen().cursor_position());
                        let cb = t.parser.callbacks_mut();
                        (cb.title.take(), std::mem::take(&mut cb.bell), cursor)
                    };
                    if let Some((row, col)) = cursor {
                        answer_cursor(weak.clone(), row, col);
                    }
                    notify(PtyNote::Output { bytes: n });
                    if let Some(title) = title {
                        notify(PtyNote::Title(title));
                    }
                    if bell {
                        notify(PtyNote::Bell);
                    }
                    if buf[..n].windows(4).any(|w| w == b"http")
                        && let Some(url) = crate::preview::find_url(&buf[..n])
                    {
                        notify(PtyNote::Url(url));
                    }
                }
                let code = reap.lock().wait().ok().map(|s| s.exit_code() as i32);
                if !done.swap(true, std::sync::atomic::Ordering::SeqCst) {
                    notify(PtyNote::Exited(code));
                }
            })
            .context("spawn reader thread")?;

        // ConPTY may keep the output pipe open after the child exits, so the reader cannot be
        // trusted to see EOF. Watch the child instead: give the reader a moment to drain the last
        // output, report the exit, then close the pseudo console.
        #[cfg(windows)]
        {
            let weak = Arc::downgrade(&pty);
            std::thread::Builder::new()
                .name("pty-wait".into())
                .spawn(move || {
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(100));
                        let Some(p) = weak.upgrade() else { break };
                        let status = p.child.lock().try_wait();
                        if let Ok(Some(st)) = status {
                            std::thread::sleep(std::time::Duration::from_millis(300));
                            if !exited.swap(true, std::sync::atomic::Ordering::SeqCst) {
                                notify(PtyNote::Exited(Some(st.exit_code() as i32)));
                            }
                            drop(p.master.lock().take());
                            break;
                        }
                    }
                })
                .context("spawn wait thread")?;
        }
        #[cfg(not(windows))]
        let _ = (notify, exited);

        Ok(pty)
    }

    /// ANSI that rebuilds scrollback, screen, cursor and input modes on a fresh terminal of the
    /// same size, plus the matching sequence number and a live receiver.
    pub fn attach(&self) -> (String, u64, (u16, u16), broadcast::Receiver<Chunk>) {
        let t = self.term.lock();
        let rx = self.tx.subscribe();
        let screen = t.parser.screen();
        let (rows, cols) = screen.size();
        (snapshot(screen), t.seq, (cols.get(), rows.get()), rx)
    }

    /// How much the program has printed (`Chunk.seq`): unchanged = it has drawn nothing since.
    pub fn seq(&self) -> u64 {
        self.term.lock().seq
    }

    pub fn write(&self, data: &[u8]) -> Result<()> {
        *self.last_input.lock() = Some(Instant::now());
        let mut w = self.writer.lock();
        w.write_all(data)?;
        w.flush()?;
        Ok(())
    }

    /// `rewrap`: long lines wrap into the new width, like in any terminal window. Not for agents'
    /// screens: they redraw themselves by going up as many lines as they printed at the old width,
    /// and rewrapped lines would leave ghosts of the old frame.
    pub fn resize(&self, cols: u16, rows: u16, rewrap: bool) -> Result<()> {
        let (cols, rows) = (cols.clamp(10, 1000), rows.clamp(2, 500));
        {
            let mut t = self.term.lock();
            let (r, c) = t.parser.screen().size();
            if (r.get(), c.get()) == (rows, cols) {
                return Ok(());
            }
            if rewrap && c.get() != cols && !t.parser.screen().alternate_screen() {
                let hooks = std::mem::take(t.parser.callbacks_mut());
                t.parser = rewrapped(t.parser.screen(), rows, cols, hooks);
            } else {
                t.parser.screen_mut().set_size(nz(rows, 24), nz(cols, 80));
            }
        }
        if let Some(m) = self.master.lock().as_ref() {
            m.resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })?;
        }
        Ok(())
    }

    pub fn size(&self) -> (u16, u16) {
        let (r, c) = self.term.lock().parser.screen().size();
        (c.get(), r.get())
    }

    pub fn kill(&self) {
        let _ = self.child.lock().kill();
    }

    /// Plain text of the last non-empty line at or above the cursor.
    pub fn last_line(&self) -> Option<String> {
        let t = self.term.lock();
        let screen = t.parser.screen();
        let (_, cols) = screen.size();
        let rows: Vec<String> = screen.rows(0, cols.get()).collect();
        let (cur, _) = screen.cursor_position();
        rows.iter()
            .take(cur as usize + 1)
            .rev()
            .chain(rows.iter().skip(cur as usize + 1).rev())
            .map(|r| r.trim())
            .find(|r| r.chars().any(|c| c.is_alphanumeric()))
            .map(|r| r.chars().take(200).collect())
    }

    /// The visible rows as plain text, and where an app that hides the terminal's cursor draws
    /// its own (the last inverse-video cell): that row and its text before the cursor.
    pub fn rows_and_cursor(&self) -> (Vec<String>, Option<(usize, String)>) {
        let t = self.term.lock();
        let screen = t.parser.screen();
        let (rows, cols) = screen.size();
        let text: Vec<String> = screen.rows(0, cols.get()).collect();
        let cursor = (0..rows.get()).rev().find_map(|r| {
            (0..cols.get())
                .rev()
                .find(|&c| screen.cell(r, c).is_some_and(|x| x.inverse()))
                .map(|c| (r as usize, screen.contents_between(r, 0, r, c)))
        });
        (text, cursor)
    }

    /// The visible screen as plain text (for the orchestrator and tests).
    #[allow(dead_code)]
    pub fn screen_text(&self) -> String {
        self.term.lock().parser.screen().contents()
    }
}

/// The same terminal at another width. `set_size` cuts every line at a narrower one for good, and
/// the view repaints from here: text printed in a wide pane stayed cut after it had been narrow.
fn rewrapped(screen: &vt100::Screen, rows: u16, cols: u16, hooks: Hooks) -> vt100::Parser<Hooks> {
    let (old_rows, old_cols) = (screen.size().0.get(), screen.size().1.get());
    let (row, col) = screen.cursor_position();
    let last = screen.rows(0, old_cols).enumerate().filter(|(_, r)| !r.trim_end().is_empty()).map(|(i, _)| i as u16).last().unwrap_or(0);
    let below = old_rows - 1 - last.max(row);
    let trimmed = |mut s: String| {
        for _ in 0..below {
            while s.ends_with("\x1b[m") {
                s.truncate(s.len() - 3);
            }
            if s.ends_with('\n') {
                s.pop();
            }
        }
        s.replace('\n', "\r\n")
    };
    let mut all = String::new();
    let mut state = vt100::capture::BasicFormattedCaptureState::new();
    let _ = screen.write_contents_formatted_basic(&mut all, vt100::capture::BasicFormattedCaptureRange::Full(&mut state));

    let mut p = vt100::Parser::new_with_callbacks(nz(rows, 24), nz(cols, 80), SCROLLBACK, hooks);
    p.process(trimmed(all).as_bytes());
    if screen.scrollback_len() > 0 && below > 0 {
        // A cleared screen stays cleared: what had scrolled away does not come back into view.
        let mut shown = vt100::Parser::new(nz(500, 500), nz(cols, 80), 0);
        shown.process(trimmed(screen.contents_formatted_basic()).as_bytes());
        let free = rows.saturating_sub(shown.screen().cursor_position().0 + 1);
        if free > 0 {
            p.process(format!("{}\x1b[{free}A", "\n".repeat(free.into())).as_bytes());
        }
    }
    // The cursor stands in the same place of the same line, wherever that line wraps now.
    let line_start = |s: &vt100::Screen, mut r: u16| {
        while r > 0 && s.row_wrapped(r - 1) {
            r -= 1;
        }
        r
    };
    let below_it = (row..last).filter(|r| !screen.row_wrapped(*r)).count();
    let at = (row - line_start(screen, row)) * old_cols + col;
    let mut start = line_start(p.screen(), p.screen().cursor_position().0);
    for _ in 0..below_it {
        start = line_start(p.screen(), start.saturating_sub(1));
    }
    p.process(format!("\x1b[{};{}H", (start + at / cols).min(rows - 1) + 1, at % cols + 1).as_bytes());
    if screen.hide_cursor() {
        p.process(b"\x1b[?25l");
    }
    p.process(screen.attributes_formatted().as_bytes());
    p.process(screen.input_mode_formatted().as_bytes());
    p
}

fn snapshot(screen: &vt100::Screen) -> String {
    let mut out = String::from("\x1b[0m\x1b[H\x1b[2J\x1b[3J");
    if screen.alternate_screen() {
        out.push_str("\x1b[?1049h");
    } else {
        let mut basic = String::new();
        let mut state = vt100::capture::BasicFormattedCaptureState::new();
        let _ = screen.write_contents_formatted_basic(&mut basic, vt100::capture::BasicFormattedCaptureRange::Full(&mut state));
        out.push_str(&basic.replace('\n', "\r\n"));
        out.push_str("\x1b[0m");
    }
    out.push_str(&screen.contents_formatted());
    out.push_str(&screen.input_mode_formatted());
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_rebuilds_screen_and_scrollback() {
        let mut p = vt100::Parser::new(nz(5, 5), nz(20, 20), 100);
        for i in 0..12 {
            p.process(format!("line {i}\r\n").as_bytes());
        }
        p.process(b"\x1b[31mred\x1b[0m");
        let snap = snapshot(p.screen());

        let mut q = vt100::Parser::new(nz(5, 5), nz(20, 20), 100);
        q.process(snap.as_bytes());
        assert_eq!(q.screen().contents(), p.screen().contents());
        assert_eq!(q.screen().cursor_position(), p.screen().cursor_position());
        assert_eq!(q.screen().scrollback_len(), p.screen().scrollback_len());
        q.screen_mut().set_scrollback(100);
        assert!(q.screen().contents().starts_with("line 0"));
    }

    #[test]
    fn a_narrow_pane_does_not_cut_the_text_for_good() {
        let at = |rows, cols| vt100::Parser::new_with_callbacks(nz(rows, 24), nz(cols, 80), SCROLLBACK, Hooks::default());
        let text = |p: &vt100::Parser<Hooks>| p.screen().contents().trim_end().to_string();
        let long = "cargo test -p neuralagentd --lib status_watch::tests::a_long_name";
        let mut p = at(10, 80);
        p.process(format!("\x1b[32m$\x1b[0m {long}\r\nok\r\n$ ").as_bytes());
        let narrow = rewrapped(p.screen(), 10, 30, Hooks::default());
        assert_eq!(narrow.screen().size().1.get(), 30);
        assert_eq!(
            narrow.screen().rows(0, 30).take(4).collect::<Vec<_>>().concat().replace(' ', ""),
            format!("${long}ok").replace(' ', "")
        );
        assert_eq!(narrow.screen().cursor_position().1, 2);
        let wide = rewrapped(narrow.screen(), 10, 80, Hooks::default());
        assert_eq!(text(&wide), text(&p));
        assert_eq!(wide.screen().cursor_position(), p.screen().cursor_position());

        // A half typed command that wraps, the cursor at its end and inside it, both ways.
        let typed = "x".repeat(60);
        for back in [0u16, 25] {
            let mut p = at(10, 40);
            p.process(format!("one\r\n$ {typed}").as_bytes());
            let end = 62 - back;
            p.process(format!("\x1b[{};{}H", 2 + end / 40, end % 40 + 1).as_bytes());
            let wide = rewrapped(p.screen(), 10, 80, Hooks::default());
            assert_eq!(wide.screen().cursor_position(), (1, end), "wide, {back} back");
            let narrow = rewrapped(p.screen(), 10, 25, Hooks::default());
            assert_eq!(narrow.screen().cursor_position(), (1 + end / 25, end % 25), "narrow, {back} back");
        }

        // The cursor above other lines (a progress display).
        let mut p = at(10, 40);
        p.process(format!("a\r\nb\r\n{typed}\r\nc\x1b[2;2H\x1b[?25l").as_bytes());
        let wide = rewrapped(p.screen(), 10, 80, Hooks::default());
        assert_eq!((wide.screen().cursor_position(), wide.screen().hide_cursor()), ((1, 1), true));

        // Cleared with history above: the history stays above.
        let mut p = at(5, 40);
        for i in 0..12 {
            p.process(format!("line {i}\r\n").as_bytes());
        }
        p.process(b"\x1b[H\x1b[2Jfresh\r\n$ ");
        let narrow = rewrapped(p.screen(), 5, 20, Hooks::default());
        assert_eq!(text(&narrow), "fresh\n$");
        assert_eq!(narrow.screen().cursor_position(), (1, 2));

        // A full screen that scrolls: the last lines stay in view.
        let mut p = at(5, 40);
        for i in 0..12 {
            p.process(format!("line {i}\r\n").as_bytes());
        }
        p.process(b"$ ls");
        let narrow = rewrapped(p.screen(), 5, 20, Hooks::default());
        assert_eq!(text(&narrow), text(&p));
        assert_eq!(narrow.screen().cursor_position(), p.screen().cursor_position());
    }

    #[test]
    fn spawn_echo_and_attach() {
        let (tx, rx) = std::sync::mpsc::channel();
        let pty = Pty::spawn(
            Spawn {
                program: if cfg!(windows) { "cmd".into() } else { "/bin/sh".into() },
                args: if cfg!(windows) { vec!["/c".into(), "echo hello-pty".into()] } else { vec!["-c".into(), "echo hello-pty".into()] },
                cwd: std::env::temp_dir().to_string_lossy().into_owned(),
                env: vec![],
                env_remove: vec![],
                cols: 80,
                rows: 24,
            },
            move |n| {
                if let PtyNote::Exited(c) = n {
                    let _ = tx.send(c);
                }
            },
        )
        .unwrap();
        let code = rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap_or_else(|_| {
            // Say what state things are in, so a CI-only hang can be told apart.
            let child =
                pty.child.try_lock().map(|mut c| format!("{:?}", c.try_wait())).unwrap_or_else(|| "locked (reader is waiting)".into());
            let (_, seq, _, _) = pty.attach();
            let raw = pty.attach().0;
            // Answer the cursor request by hand: if that unblocks it, the automatic answer never ran.
            let wrote = {
                let mut w = pty.writer.lock();
                write!(w, "\x1b[1;1R").and_then(|_| w.flush()).map_err(|e| e.to_string())
            };
            let later = rx.recv_timeout(std::time::Duration::from_secs(3));
            let (_, seq2, _, _) = pty.attach();
            panic!(
                "no exit after 10 s; child: {child}; bytes read: {seq}; auto answers: {:?}; snapshot: {raw:?}; manual answer: {wrote:?} -> exit {later:?}, bytes {seq2}, screen {:?}",
                pty.answers.lock(),
                pty.screen_text()
            )
        });
        assert_eq!(code, Some(0));
        assert!(pty.screen_text().contains("hello-pty"));
        let (snap, seq, _, _) = pty.attach();
        assert!(snap.contains("hello-pty"));
        assert!(seq > 0);
    }
}
