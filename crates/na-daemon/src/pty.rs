//! One process in a pseudo terminal, mirrored by a headless VT emulator.
//!
//! The reader thread feeds every chunk into the emulator and broadcasts it, both under the same
//! lock, so `attach` can take a snapshot and subscribe without gaps or duplicates. `seq` is the
//! number of output bytes so far; clients drop frames they already have.
//!
//! Input goes through one queue and its own writer thread: it arrives in the order it was given,
//! and a program that does not read its input holds up nobody but itself.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::num::NonZeroU16;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::{Duration, Instant};

use anyhow::{Context, Result};
use parking_lot::Mutex;
use portable_pty::{Child, CommandBuilder, MasterPty, PtySize, native_pty_system};
use tokio::sync::broadcast;

use crate::reflow::{self, Cut, Redraws};

/// Input waiting for a program that does not read it; more is refused.
const MAX_QUEUED: usize = 32 << 20;
/// Agents take text and an Enter that arrive together for a paste, so Enter keeps this distance
/// from longer text before it.
const ENTER_GAP: Duration = Duration::from_millis(60);
/// Typing clients remembered per terminal (see `Pty::type_in`).
const MAX_TYPISTS: usize = 64;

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
    /// The program is the user's shell on this computer: programs run inside it.
    pub shell: bool,
    /// It runs on this computer, not over SSH.
    pub here: bool,
}

/// What runs in the terminal right now.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Foreground {
    /// The shell itself, taking single keys: it waits for a command.
    Prompt,
    /// The shell itself, but not at its prompt: between two commands of a loop, in `read`, or it computes.
    Busy,
    /// A command that runs and reads whole lines, if anything (a build, `sleep`).
    Command(i32),
    /// A program that takes single keys (an editor, a pager, an agent).
    Interactive(i32),
    /// Not a shell of this computer, or the system does not say (Windows).
    Unknown,
}

impl Foreground {
    /// The command in front, by process group.
    pub fn job(self) -> Option<i32> {
        match self {
            Foreground::Command(job) | Foreground::Interactive(job) => Some(job),
            Foreground::Prompt | Foreground::Busy | Foreground::Unknown => None,
        }
    }
}

/// How the terminal takes keys.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Keys {
    /// One by one and unseen, as a line editor wants them.
    pub single: bool,
    /// Enter arrives as the end of a line.
    pub enter: bool,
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
    /// Rows cut at a narrower width (see `reflow`).
    cuts: Vec<Cut>,
}

/// The way into the program: a queue that the writer thread empties.
struct Input {
    tx: std::sync::mpsc::Sender<Vec<u8>>,
    /// Bytes not written yet.
    queued: Arc<AtomicUsize>,
    /// The program is gone.
    broken: Arc<AtomicBool>,
    /// Per typing client: the number of its last input taken, and when.
    typists: HashMap<String, (u64, Instant)>,
}

pub struct Pty {
    term: Arc<Mutex<Term>>,
    tx: broadcast::Sender<Chunk>,
    input: Mutex<Input>,
    shell: bool,
    here: bool,
    pid: Option<u32>,
    /// `None` once closed after the child exited (Windows, see `spawn`).
    master: Mutex<Option<Box<dyn MasterPty + Send>>>,
    /// Shared with the reader thread, which reaps the child even after the session was closed.
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
    /// Automatic cursor position answers: (ms after the request, bytes read then). For diagnosis.
    answers: Mutex<Vec<(u128, u64)>>,
    last_input: Arc<Mutex<Option<Instant>>>,
    /// The newest size asked for and not applied yet (see `want_size`).
    wanted: Mutex<Option<(u16, u16)>>,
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
            let _ = p.write(format!("\x1b[{};{}R", row + 1, col + 1).as_bytes());
        }
    });
}

/// Writes the queued input, one piece per `write` call, until the terminal is dropped.
fn write_input(mut w: Box<dyn Write + Send>, rx: std::sync::mpsc::Receiver<Vec<u8>>, input: InputState) {
    let mut text: Option<Instant> = None;
    while let Ok(data) = rx.recv() {
        if data == b"\r"
            && let Some(wait) = text.and_then(|t| ENTER_GAP.checked_sub(t.elapsed()))
        {
            std::thread::sleep(wait);
        }
        *input.last.lock() = Some(Instant::now());
        let done = w.write_all(&data).and_then(|_| w.flush());
        // Arrow keys and the like are several bytes too, but no text.
        let key = data.starts_with(b"\x1b") && !data.starts_with(b"\x1b[200~");
        text = (data.len() > 1 && !key).then(Instant::now);
        input.queued.fetch_sub(data.len(), Ordering::Relaxed);
        if done.is_err() {
            input.broken.store(true, Ordering::Relaxed);
            return;
        }
    }
}

/// Starts the program in the terminal, as `SlavePty::spawn_command` does, but with the limits it would
/// have without us (`limits`): nothing else can be done between fork and exec there.
#[cfg(unix)]
fn start(tty: &std::path::Path, cmd: &CommandBuilder) -> Result<Box<dyn Child + Send + Sync>> {
    use std::os::unix::fs::OpenOptionsExt;
    use std::os::unix::process::CommandExt;
    let tty = std::fs::OpenOptions::new().read(true).write(true).custom_flags(libc::O_NOCTTY).open(tty)?;
    let argv = cmd.get_argv();
    let mut c = std::process::Command::new(argv.first().context("no program")?);
    c.args(&argv[1..]).env_clear().envs(cmd.iter_full_env_as_str());
    let dir = cmd.get_cwd().map(std::path::PathBuf::from).filter(|d| d.is_dir());
    c.current_dir(dir.or_else(dirs::home_dir).unwrap_or_else(|| "/".into()));
    c.stdin(tty.try_clone()?).stdout(tty.try_clone()?).stderr(tty);
    // SAFETY: only system calls between fork and exec.
    unsafe {
        c.pre_exec(|| {
            for s in [libc::SIGCHLD, libc::SIGHUP, libc::SIGINT, libc::SIGQUIT, libc::SIGTERM, libc::SIGALRM] {
                libc::signal(s, libc::SIG_DFL);
            }
            let mut none: libc::sigset_t = std::mem::zeroed();
            libc::sigemptyset(&mut none);
            libc::sigprocmask(libc::SIG_SETMASK, &none, std::ptr::null_mut());
            // Its own session, with this terminal in charge of it.
            if libc::setsid() == -1 || libc::ioctl(0, libc::TIOCSCTTY as _, 0) == -1 {
                return Err(std::io::Error::last_os_error());
            }
            // Nothing of ours stays open in it. (Marked, not closed: std still reports a failed exec.)
            for fd in 3..crate::limits::WANT as libc::c_int {
                libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC);
            }
            Ok(())
        });
    }
    crate::limits::original(&mut c);
    Ok(Box::new(c.spawn()?))
}

/// Says when the process has ended, whoever still holds its terminal, unless the reader was faster.
#[cfg(unix)]
fn watch_end(
    pid: u32,
    child: std::sync::Weak<Mutex<Box<dyn Child + Send + Sync>>>,
    exited: Arc<AtomicBool>,
    tell: impl Fn(Option<i32>) + Send + 'static,
) -> Result<()> {
    let wait = move || {
        // Sleeps until it ends and leaves it to be reaped below or by the reader.
        loop {
            // SAFETY: writes to `info` only.
            let r = unsafe {
                let mut info: libc::siginfo_t = std::mem::zeroed();
                libc::waitid(libc::P_PID, pid as libc::id_t, &mut info, libc::WEXITED | libc::WNOWAIT)
            };
            if r == 0 || std::io::Error::last_os_error().kind() != std::io::ErrorKind::Interrupted {
                break;
            }
        }
        // The reader gets a moment for the last words.
        std::thread::sleep(Duration::from_millis(300));
        let code = child.upgrade().and_then(|c| c.lock().try_wait().ok().flatten()).map(|s| s.exit_code() as i32);
        if !exited.swap(true, Ordering::SeqCst) {
            tell(code);
        }
    };
    std::thread::Builder::new().name("pty-wait".into()).spawn(wait).context("spawn wait thread")?;
    Ok(())
}

struct InputState {
    queued: Arc<AtomicUsize>,
    broken: Arc<AtomicBool>,
    last: Arc<Mutex<Option<Instant>>>,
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
        #[cfg(unix)]
        let child = match pair.master.tty_name() {
            Some(tty) => start(&tty, &cmd),
            None => pair.slave.spawn_command(cmd),
        };
        #[cfg(not(unix))]
        let child = pair.slave.spawn_command(cmd);
        let child = child.with_context(|| format!("spawn {}", spec.program))?;
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().context("pty reader")?;
        let writer = pair.master.take_writer().context("pty writer")?;
        let (tx, _) = broadcast::channel(1024);
        let term = Arc::new(Mutex::new(Term {
            parser: vt100::Parser::new_with_callbacks(
                nz(size.rows, 24),
                nz(size.cols, 80),
                reflow::scrollback(size.cols),
                Hooks::default(),
            ),
            seq: 0,
            cuts: vec![],
        }));
        let (input, input_rx) = std::sync::mpsc::channel();
        let (queued, broken, last_input) = (Arc::default(), Arc::default(), Arc::default());
        let state = InputState { queued: Arc::clone(&queued), broken: Arc::clone(&broken), last: Arc::clone(&last_input) };
        std::thread::Builder::new()
            .name("pty-write".into())
            .spawn(move || write_input(writer, input_rx, state))
            .context("spawn writer thread")?;

        let pty = Arc::new(Pty {
            term: term.clone(),
            tx: tx.clone(),
            input: Mutex::new(Input { tx: input, queued, broken, typists: HashMap::new() }),
            shell: spec.shell,
            here: spec.here,
            pid: child.process_id(),
            master: Mutex::new(Some(pair.master)),
            child: Arc::new(Mutex::new(child)),
            last_input,
            wanted: Mutex::new(None),
            answers: Mutex::new(Vec::new()),
        });

        let weak = Arc::downgrade(&pty);
        let (note, done, reap) = (notify.clone(), exited.clone(), pty.child.clone());
        std::thread::Builder::new()
            .name("pty-read".into())
            .spawn(move || {
                let notify = note;
                let mut pause = Duration::from_millis(2);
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
                // Never `wait` here: a program can give up its terminal and live on, and whoever
                // stops it needs this lock.
                let code = loop {
                    match reap.lock().try_wait() {
                        Ok(Some(st)) => break Some(st.exit_code() as i32),
                        Ok(None) => {}
                        Err(_) => break None,
                    }
                    // (Usually it is gone already, or within a few milliseconds.)
                    std::thread::sleep(pause);
                    pause = (pause * 2).min(Duration::from_millis(100));
                };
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
        // On Linux the terminal stays open while anything started in it still runs (`npm run dev &`,
        // then `exit`), so there the reader may never see the end either. (macOS closes the terminal
        // together with its first process.) `master` stays: `mode` reads from it.
        #[cfg(unix)]
        if let (false, Some(pid)) = (cfg!(target_os = "macos"), pty.pid) {
            watch_end(pid, Arc::downgrade(&pty.child), exited, move |code| notify(PtyNote::Exited(code)))?;
        }

        Ok(pty)
    }

    /// ANSI that rebuilds scrollback, screen, cursor and input modes on a fresh terminal of the
    /// same size, plus the matching sequence number and a live receiver.
    pub fn attach(&self) -> (String, u64, (u16, u16), broadcast::Receiver<Chunk>) {
        let t = self.term.lock();
        let rx = self.tx.subscribe();
        let screen = t.parser.screen();
        let (rows, cols) = screen.size();
        (snapshot(screen, &t.cuts), t.seq, (cols.get(), rows.get()), rx)
    }

    /// How much the program has printed (`Chunk.seq`): unchanged = it has drawn nothing since.
    pub fn seq(&self) -> u64 {
        self.term.lock().seq
    }

    /// Queues input: never waits, whatever the program does. Separate calls reach it as separate
    /// writes, in this order.
    pub fn write(&self, data: &[u8]) -> Result<()> {
        self.write_all(&[data])
    }

    /// Several pieces of input that nobody else's comes between.
    pub fn write_all(&self, parts: &[&[u8]]) -> Result<()> {
        push(&self.input.lock(), parts)
    }

    /// Input from a client that numbers it: `typist` is the client, `n` grows with everything it
    /// types. Sent again after a lost connection it is taken only once (false: it was here before).
    pub fn type_in(&self, data: &[u8], typist: &str, n: u64) -> Result<bool> {
        let mut input = self.input.lock();
        if input.typists.get(typist).is_some_and(|(last, _)| n <= *last) {
            return Ok(false);
        }
        push(&input, &[data])?;
        if input.typists.len() >= MAX_TYPISTS
            && !input.typists.contains_key(typist)
            && let Some(old) = input.typists.iter().min_by_key(|(_, (_, at))| *at).map(|(k, _)| k.clone())
        {
            input.typists.remove(&old);
        }
        input.typists.insert(typist.to_string(), (n, Instant::now()));
        Ok(true)
    }

    /// Output right now is only the answer to a key, not work.
    pub fn echoing(&self, bytes: usize) -> bool {
        bytes < 64 && self.last_input.lock().is_some_and(|t| t.elapsed() < Duration::from_millis(120))
    }

    /// The user is using the keyboard here.
    pub fn typing(&self) -> bool {
        self.last_input.lock().is_some_and(|t| t.elapsed() < Duration::from_millis(1500))
    }

    /// Input went in lately, or is still on its way in.
    pub fn typed_within(&self, d: Duration) -> bool {
        self.input.lock().queued.load(Ordering::Relaxed) > 0 || self.last_input.lock().is_some_and(|t| t.elapsed() < d)
    }

    /// Whether the terminal hands out whole lines (`Some(true)`) or single keys. Unix only.
    fn line_mode(&self) -> Option<bool> {
        #[cfg(unix)]
        return Some(self.mode()?.c_lflag & libc::ICANON != 0);
        #[cfg(not(unix))]
        None
    }

    pub fn keys(&self) -> Keys {
        #[cfg(unix)]
        if let Some(t) = self.mode() {
            return Keys { single: t.c_lflag & (libc::ICANON | libc::ECHO) == 0, enter: t.c_iflag & libc::ICRNL != 0 };
        }
        Keys::default()
    }

    #[cfg(unix)]
    fn mode(&self) -> Option<libc::termios> {
        let fd = self.master.lock().as_ref()?.as_raw_fd()?;
        // SAFETY: on unix the terminal keeps `master`, and with it this fd, as long as it lives.
        let mut t = unsafe { std::mem::zeroed::<libc::termios>() };
        let ok = unsafe { libc::tcgetattr(fd, &mut t) } == 0;
        ok.then_some(t)
    }

    /// The user's shell on this computer runs in it.
    pub fn is_shell(&self) -> bool {
        self.shell
    }

    /// The process, if it is one of this computer.
    pub fn pid(&self) -> Option<u32> {
        self.pid.filter(|_| self.here)
    }

    pub fn foreground(&self) -> Foreground {
        #[cfg(unix)]
        if self.shell {
            let job = self.master.lock().as_ref().and_then(|m| m.process_group_leader());
            if let (Some(job), Some(shell)) = (job, self.pid) {
                return match (job as u32 == shell, self.line_mode()) {
                    (true, _) if self.keys().single => Foreground::Prompt,
                    (true, _) => Foreground::Busy,
                    (false, Some(false)) => Foreground::Interactive(job),
                    (false, _) => Foreground::Command(job),
                };
            }
        }
        Foreground::Unknown
    }

    /// Announces a size before `resize` gets to it: while a window edge is dragged, sizes that a
    /// newer one has replaced are skipped (rewrapping a long history takes some milliseconds).
    pub fn want_size(&self, cols: u16, rows: u16) {
        *self.wanted.lock() = Some((cols, rows));
    }

    pub fn resize(&self, cols: u16, rows: u16) -> Result<()> {
        {
            let mut wanted = self.wanted.lock();
            if wanted.is_some_and(|w| w != (cols, rows)) {
                return Ok(());
            }
            *wanted = None;
        }
        let (cols, rows) = (cols.clamp(10, 1000), rows.clamp(2, 500));
        let redraws = match (self.line_mode(), self.foreground()) {
            (Some(true), _) => Redraws::Nobody,
            (_, Foreground::Prompt | Foreground::Busy) => Redraws::Prompt,
            _ => Redraws::Program,
        };
        // Screen and terminal change together, or two clients could leave them at different sizes.
        let mut t = self.term.lock();
        let (r, c) = t.parser.screen().size();
        if (r.get(), c.get()) == (rows, cols) {
            return Ok(());
        }
        let Term { parser, cuts, .. } = &mut *t;
        reflow::resize(parser, cuts, nz(cols, 80), nz(rows, 24), redraws);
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

fn push(input: &Input, parts: &[&[u8]]) -> Result<()> {
    let bytes: usize = parts.iter().map(|p| p.len()).sum();
    anyhow::ensure!(!input.broken.load(Ordering::Relaxed), "the program in this terminal has ended");
    anyhow::ensure!(input.queued.load(Ordering::Relaxed) + bytes <= MAX_QUEUED, "the program in this terminal does not take input");
    input.queued.fetch_add(bytes, Ordering::Relaxed);
    for p in parts.iter().filter(|p| !p.is_empty()) {
        input.tx.send(p.to_vec()).context("the program in this terminal has ended")?;
    }
    Ok(())
}

fn snapshot(screen: &vt100::Screen, cuts: &[Cut]) -> String {
    let mut out = String::from("\x1b[0m\x1b[H\x1b[2J\x1b[3J");
    if screen.alternate_screen() {
        out.push_str("\x1b[?1049h");
    } else {
        out.push_str(&reflow::history(screen, cuts));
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
        let snap = snapshot(p.screen(), &[]);

        let mut q = vt100::Parser::new(nz(5, 5), nz(20, 20), 100);
        q.process(snap.as_bytes());
        assert_eq!(q.screen().contents(), p.screen().contents());
        assert_eq!(q.screen().cursor_position(), p.screen().cursor_position());
        assert_eq!(q.screen().scrollback_len(), p.screen().scrollback_len());
        q.screen_mut().set_scrollback(100);
        assert!(q.screen().contents().starts_with("line 0"));
    }

    #[cfg(unix)]
    fn sh(script: &str, notify: impl Fn(PtyNote) + Send + Sync + 'static) -> Arc<Pty> {
        let spec = Spawn {
            program: "/bin/sh".into(),
            args: vec!["-c".into(), script.into()],
            cwd: std::env::temp_dir().to_string_lossy().into_owned(),
            env: vec![],
            env_remove: vec![],
            cols: 80,
            rows: 24,
            shell: false,
            here: true,
        };
        Pty::spawn(spec, notify).unwrap()
    }

    #[cfg(unix)]
    #[test]
    fn a_program_that_gave_up_its_terminal_can_be_stopped() {
        let (tx, rx) = std::sync::mpsc::channel();
        let pty = sh("exec sleep 60 </dev/null >/dev/null 2>&1", move |n| {
            if let PtyNote::Exited(c) = n {
                let _ = tx.send(c);
            }
        });
        assert!(rx.recv_timeout(Duration::from_millis(1000)).is_err(), "it still runs");
        let (killed, done) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            pty.kill();
            let _ = killed.send(());
        });
        done.recv_timeout(Duration::from_secs(5)).expect("stopping it hangs");
        rx.recv_timeout(Duration::from_secs(5)).expect("its end is not reported");
    }

    #[cfg(unix)]
    #[test]
    fn the_end_of_a_process_is_seen_without_its_terminal() {
        let child = std::process::Command::new("/bin/sh").args(["-c", "sleep 0.3; exit 7"]).spawn().unwrap();
        let (pid, child) = (child.id(), Arc::new(Mutex::new(Box::new(child) as Box<dyn Child + Send + Sync>)));
        let (tx, rx) = std::sync::mpsc::channel();
        watch_end(pid, Arc::downgrade(&child), Default::default(), move |code| tx.send(code).unwrap()).unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(100)).is_err(), "too early");
        assert_eq!(rx.recv_timeout(Duration::from_secs(5)), Ok(Some(7)));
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
                shell: false,
                here: true,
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
            let wrote = pty.write(b"\x1b[1;1R").map_err(|e| e.to_string());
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
