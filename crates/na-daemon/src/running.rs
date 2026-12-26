//! What runs in the user's sessions: in a terminal the command in front, jobs in the background and
//! stopped ones; of an agent what it started and left running (a dev server). A service switch ends
//! all of it, so the app names it before (`Session.running`), and `status_watch::ShellWork` tells a
//! busy server from a waiting one.
//!
//! The rule is: when in doubt, something runs. A terminal rests only when its shell waits at its
//! prompt, which shows in the terminal's mode: the shell takes single keys then and shows them
//! itself. Between two commands of a loop, in `read` and while it computes it does not. What was
//! there before the first line was entered belongs to the shell (helpers of the prompt), and an
//! agent has servers of its own (MCP), see `agent`.
//!
//! On unix a terminal's processes are those of the shell's session (`setsid` when it started);
//! on Windows they are the shell's descendants, and there is no mode to look at.

use std::collections::{BTreeMap, HashSet};
use std::time::{Duration, Instant};

use crate::pty::{Foreground, Keys};

/// One process, as the system lists it.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Proc {
    pub pid: u32,
    pub parent: u32,
    /// Process group: one command line of the shell. Windows: 0.
    pub group: u32,
    /// The session it belongs to (its terminal's shell). Windows: 0.
    pub session: u32,
    pub name: String,
    /// CPU time so far, with that of its finished children where the system says so.
    pub cpu: Duration,
    /// Started this long ago. Zero: the system does not say.
    pub age: Duration,
}

/// A command of a terminal, or what an agent started.
#[derive(Clone, Debug, PartialEq)]
pub struct Job {
    /// Its process group, or the process that began it.
    pub id: u32,
    pub name: String,
    /// The process with that name.
    lead: u32,
    pids: Vec<u32>,
    cpu: Duration,
    /// A shell and nothing else: at its prompt it rests like the terminal's own.
    shells: bool,
}

#[cfg(test)]
impl Job {
    pub fn test(id: u32, name: &str, cpu: Duration) -> Self {
        Job { id, name: name.into(), lead: id, pids: vec![id], cpu, shells: is_shell(name) }
    }
}

/// Is an agent that was started with a prompt `age` ago, and has not begun a turn, still on its way
/// to it? `silent`: how long ago it last drew something. One at work keeps drawing; `/cost`, a menu,
/// or a sign-in screen waits for the user in silence, and no hook says so.
pub fn starting(age: Duration, silent: Option<Duration>) -> bool {
    age < Duration::from_secs(60) && silent.is_none_or(|t| t < Duration::from_secs(20))
}

/// One look at a session's processes.
#[derive(Clone, Debug, PartialEq)]
pub struct Seen {
    /// The program the session was started with, as it is called now (`exec vim`).
    pub name: String,
    pid: u32,
    cpu: Duration,
    pub jobs: Vec<Job>,
}

#[cfg(test)]
impl Seen {
    pub fn test(jobs: Vec<Job>) -> Self {
        Seen { name: "bash".into(), pid: 1, cpu: Duration::ZERO, jobs }
    }
}

fn is_shell(name: &str) -> bool {
    let name = name.trim_start_matches('-');
    ["sh", "bash", "zsh", "fish", "dash", "ash", "ksh", "ksh93", "mksh", "tcsh", "csh", "nu", "elvish", "pwsh", "powershell", "cmd"]
        .contains(&name.to_ascii_lowercase().as_str())
}

/// The clock that says when something was started and the one of the process list differ a little.
const MARGIN: Duration = Duration::from_millis(250);

/// The commands of the terminal whose shell is `shell`. `began`: how long ago the first line was
/// entered, if one was. `None`: the system does not list it.
pub fn terminal(all: &[Proc], shell: u32, began: Option<Duration>) -> Option<Seen> {
    let sh = all.iter().find(|p| p.pid == shell)?;
    let mine: Vec<&Proc> =
        if cfg!(windows) { below(all, shell) } else { all.iter().filter(|p| p.session == shell && p.pid != shell).collect() };
    let mut groups: BTreeMap<u32, Vec<&Proc>> = BTreeMap::new();
    for p in &mine {
        // One command line is one group. Without job control (`set +m`), and on Windows, it is what
        // the shell started, with everything below it.
        let id = if p.group == 0 || p.group == shell { top(&mine, p, |_| true).pid } else { p.group };
        groups.entry(id).or_default().push(p);
    }
    let jobs = groups
        .into_iter()
        .filter(|(_, ps)| began.is_some_and(|t| ps.iter().any(|p| p.age <= t + MARGIN)) && !prompt_helper(ps))
        .map(|(id, ps)| {
            let lead = ps.iter().find(|p| p.pid == id).or_else(|| ps.iter().min_by_key(|p| p.pid)).expect("a group has a process");
            job(id, lead, &ps)
        })
        .collect();
    Some(Seen { name: sh.name.clone(), pid: shell, cpu: sh.cpu, jobs })
}

/// What an agent starts this soon may be its own.
const STARTS: Duration = Duration::from_secs(20);

/// The commands the agent with the process `pid` started and what still runs of them.
/// `began`: how long ago that turn began, if it did. `asked`: how long ago the agent was started,
/// if with a prompt.
pub fn agent(all: &[Proc], pid: u32, began: Option<Duration>, asked: Option<Duration>) -> Option<Seen> {
    let me = all.iter().find(|p| p.pid == pid)?;
    let mut seen = Seen { name: me.name.clone(), pid, cpu: me.cpu, jobs: vec![] };
    // Commands may have a session of their own, so descent counts, too.
    let mut mine = below(all, pid);
    let known: HashSet<u32> = mine.iter().map(|p| p.pid).collect();
    mine.extend(all.iter().filter(|p| p.session == pid && p.session != 0 && p.pid != pid && !known.contains(&p.pid)));
    // Claude Code gives every command a session of its own; its servers (MCP) stay in the agent's.
    let apart = |p: &Proc| p.session != me.session;
    // For other agents the time decides: what came with the first turn or later is a command.
    // Started with a prompt, their servers come up during that turn; then a command shows by its
    // shell, which leads a group. Windows has no groups, but servers run behind `cmd` there.
    let early = |p: &Proc| asked.is_some_and(|t| p.age + STARTS >= t);
    let shell = |p: &Proc| is_shell(&p.name) && (p.group == p.pid || p.group == 0 && !p.name.eq_ignore_ascii_case("cmd"));
    let new = |p: &Proc| apart(p) || began.is_some_and(|t| p.age <= t + MARGIN) && (!early(p) || shell(p));
    let mut found: BTreeMap<u32, Vec<&Proc>> = BTreeMap::new();
    for p in mine.iter().filter(|p| new(p)) {
        found.entry(top(&mine, p, new).pid).or_default().push(p);
    }
    for (id, ps) in found {
        let Some(first) = ps.iter().find(|p| p.pid == id) else { continue };
        // Claude Code keeps a Mac awake with it.
        if first.name == "caffeinate" {
            continue;
        }
        let lead = ps.iter().filter(|p| !is_shell(&p.name)).min_by_key(|p| p.pid).unwrap_or(first);
        seen.jobs.push(job(id, lead, &ps));
    }
    Some(seen)
}

fn job(id: u32, lead: &Proc, ps: &[&Proc]) -> Job {
    Job {
        id,
        name: lead.name.clone(),
        lead: lead.pid,
        pids: ps.iter().map(|p| p.pid).collect(),
        cpu: ps.iter().map(|p| p.cpu).sum(),
        shells: ps.iter().all(|p| is_shell(&p.name)),
    }
}

fn below(all: &[Proc], root: u32) -> Vec<&Proc> {
    let mut seen = HashSet::from([root]);
    let mut out = vec![];
    loop {
        let more: Vec<&Proc> = all.iter().filter(|p| seen.contains(&p.parent) && !seen.contains(&p.pid)).collect();
        if more.is_empty() {
            return out;
        }
        seen.extend(more.iter().map(|p| p.pid));
        out.extend(more);
    }
}

/// The furthest ancestor of `p` among `mine` that `counts`, over ancestors that do.
fn top<'a>(mine: &[&'a Proc], p: &'a Proc, counts: impl Fn(&Proc) -> bool) -> &'a Proc {
    let mut p = p;
    for _ in 0..mine.len() {
        let Some(up) = mine.iter().find(|x| x.pid == p.parent && counts(x)) else { break };
        p = up;
    }
    p
}

/// `gitstatusd` of the Powerlevel10k prompt and what keeps it running. It is there from the start,
/// but comes anew with `exec zsh`. (Linux cuts names off after 15 letters.)
fn prompt_helper(ps: &[&Proc]) -> bool {
    ps.iter().any(|p| p.name == "gitstatusd" || p.name.starts_with("gitstatusd-linu") || p.name.starts_with("gitstatusd-darw"))
}

/// Looks this often without a reason …
const EVERY: Duration = Duration::from_secs(2);
/// … and a command has to be there this long before it is named: `ls` is gone by then.
const STAYS: Duration = Duration::from_millis(300);
/// A command uses the processor for real work above this share of one core.
const WORKS: f64 = 0.1;
/// Where the terminal's mode does not say whether the shell rests, it does after this long without
/// a command and without work of its own.
const RESTS: Duration = Duration::from_secs(10);

/// What one session runs, followed over time.
#[derive(Default)]
pub struct Running {
    looked: Option<Instant>,
    /// When a line was entered last: what it starts may look like the prompt (`exec vim`).
    entered: Option<Instant>,
    fg: Option<Foreground>,
    keys: Keys,
    /// The terminal has not been at its prompt since.
    away: Option<Instant>,
    /// It has been at its prompt before (a shell without a line editor never is).
    prompted: bool,
    /// The last command in front that was there for long enough: a loop keeps this name.
    held: Option<String>,
    /// Without a mode to look at: when something ran last, and what.
    last: Option<(Instant, String)>,
    /// The program it was started with, for shells that `is_shell` does not know. Never learned from
    /// a look: `exec vim` may be faster than the first one.
    own: String,
    /// The last look, if the system told what runs.
    seen: Option<Seen>,
    /// First seen, by job.
    since: BTreeMap<u32, Instant>,
    /// Jobs (and the shell) that computed between the last two looks.
    works: HashSet<u32>,
}

impl Running {
    pub fn of(program: &str) -> Self {
        let name = program.rsplit(['/', '\\']).next().unwrap_or_default();
        Running { own: name.strip_suffix(".exe").unwrap_or(name).into(), ..Default::default() }
    }

    fn is_own(&self, name: &str) -> bool {
        // Linux cuts names off after 15 bytes.
        !name.is_empty() && (self.own == name || name.len() == 15 && self.own.starts_with(name))
    }

    pub fn entered(&mut self, now: Instant) {
        self.entered = Some(now);
    }

    /// Is a new look at the process list worth it? Call it about three times a second with what is
    /// in front of the terminal (`None`: an agent), it remembers that.
    pub fn due(&mut self, now: Instant, fg: Option<Foreground>, keys: Keys) -> bool {
        let new = (self.fg, self.keys) != (fg, keys) || self.entered.is_some_and(|t| now.duration_since(t) < Duration::from_secs(1));
        (self.fg, self.keys) = (fg, keys);
        if self.rests() {
            (self.away, self.held, self.prompted) = (None, None, true);
        } else {
            self.away.get_or_insert(now);
        }
        let every = if fg == Some(Foreground::Unknown) { EVERY / 2 } else { EVERY };
        self.looked.is_none_or(|t| now.duration_since(t) >= every)
            || new
            || self.since.values().any(|t| self.looked.is_some_and(|l| l.duration_since(*t) < STAYS))
    }

    /// The shell, or one started in it, waits for a command.
    fn rests(&self) -> bool {
        let Some(seen) = &self.seen else { return false };
        let shell = match self.fg {
            Some(Foreground::Prompt) if is_shell(&seen.name) || self.is_own(&seen.name) => &seen.name,
            Some(Foreground::Interactive(id)) => match seen.jobs.iter().find(|j| j.id == id as u32) {
                Some(j) if j.shells => &j.name,
                _ => return false,
            },
            _ => return false,
        };
        // bash takes Enter as it is at its prompt, and translated in `read -n1`.
        self.keys.single && (!shell.ends_with("bash") || !self.keys.enter)
    }

    pub fn look(&mut self, now: Instant, seen: Option<Seen>) {
        let old = self.seen.take();
        let time = self.looked.map(|t| now.duration_since(t));
        if let (Some(seen), Some(old), Some(time)) = (&seen, &old, time)
            && time >= STAYS
        {
            let busy = |cpu: Duration, before: Duration| cpu.saturating_sub(before).as_secs_f64() > WORKS * time.as_secs_f64();
            self.works = seen
                .jobs
                .iter()
                .filter(|j| {
                    old.jobs.iter().find(|o| o.id == j.id).is_some_and(|o| {
                        // New processes: a build starting its compilers one after the other.
                        j.pids.iter().any(|p| !o.pids.contains(p)) || busy(j.cpu, o.cpu)
                    })
                })
                .map(|j| j.id)
                .chain(busy(seen.cpu, old.cpu).then_some(seen.pid))
                .collect();
        }
        let mut seen = seen;
        if let Some(seen) = &mut seen {
            for j in &mut seen.jobs {
                // An agent's command is called after the first program in its shell, also when that is
                // over. While it is there it may still become another one (`env`, `setsid`).
                if self.fg.is_none()
                    && let Some(o) = old.as_ref().and_then(|o| o.jobs.iter().find(|o| o.id == j.id))
                    && !is_shell(&o.name)
                    && !j.pids.contains(&o.lead)
                {
                    (j.name, j.lead) = (o.name.clone(), o.lead);
                }
            }
        }
        let jobs = seen.as_ref().map(|s| s.jobs.as_slice()).unwrap_or_default();
        self.since.retain(|id, _| jobs.iter().any(|j| j.id == *id));
        for j in jobs {
            self.since.entry(j.id).or_insert(now);
        }
        (self.looked, self.seen) = (Some(now), seen);
        if let Some(front) = self.fg.and_then(Foreground::job)
            && let Some(j) = self.named().into_iter().find(|j| j.id == front as u32)
        {
            self.held = Some(j.name.clone());
        }
        if self.fg == Some(Foreground::Unknown)
            && let Some(seen) = &self.seen
        {
            if let Some(j) = seen.jobs.last() {
                self.last = Some((now, j.name.clone()));
            } else if self.works.contains(&seen.pid) {
                self.last = Some((now, seen.name.clone()));
            }
        }
        // The look may have been what it took to know a prompt by its shell.
        if self.rests() {
            (self.away, self.held, self.prompted) = (None, None, true);
        }
    }

    /// Jobs that are there for long enough, oldest first.
    fn named(&self) -> Vec<&Job> {
        let Some(seen) = &self.seen else { return vec![] };
        let resting = match self.fg {
            Some(Foreground::Interactive(id)) if self.rests() => Some(id as u32),
            _ => None,
        };
        let mut js: Vec<(&Instant, &Job)> = seen
            .jobs
            .iter()
            .filter(|j| Some(j.id) != resting)
            .filter_map(|j| Some((self.since.get(&j.id)?, j)))
            .filter(|(t, _)| self.looked.is_some_and(|l| l.duration_since(**t) >= STAYS))
            .collect();
        js.sort_by_key(|(t, j)| (**t, j.id));
        js.into_iter().map(|(_, j)| j).collect()
    }

    /// The names of what runs, oldest first. `None`: nobody knows.
    pub fn names(&self, now: Instant) -> Option<Vec<String>> {
        let seen = self.seen.as_ref()?;
        let jobs = self.named();
        let mut names: Vec<String> = jobs.iter().map(|j| j.name.clone()).collect();
        match self.fg {
            None => {}
            Some(Foreground::Unknown) => {
                if let (true, Some((at, name))) = (names.is_empty(), &self.last)
                    && now.duration_since(*at) < RESTS
                {
                    names.push(name.clone());
                }
            }
            Some(fg) => {
                let front = fg.job().is_some_and(|f| jobs.iter().any(|j| j.id == f as u32));
                if !front && self.away.is_some_and(|t| now.duration_since(t) >= STAYS) {
                    names.push(self.held.clone().unwrap_or_else(|| seen.name.trim_start_matches('-').to_string()));
                }
            }
        }
        Some(names)
    }

    /// What the session's program is called now.
    pub fn program(&self) -> Option<&str> {
        self.seen.as_ref().map(|s| s.name.as_str())
    }

    pub fn works(&self, job: i32) -> bool {
        self.works.contains(&(job as u32))
    }

    /// The shell itself computes, after it has been at its prompt.
    pub fn shell_works(&self) -> bool {
        self.prompted && self.seen.as_ref().is_some_and(|s| self.works.contains(&s.pid))
    }

    /// Commands that only show what others write, until the user ends them.
    pub fn follows(&self, job: i32) -> bool {
        self.seen.as_ref().is_some_and(|s| {
            s.jobs
                .iter()
                .any(|j| j.id == job as u32 && matches!(j.name.as_str(), "tail" | "journalctl" | "watch" | "inotifywait" | "fswatch"))
        })
    }
}

/// Every process of this computer that the system tells us about.
#[cfg(target_os = "linux")]
pub fn processes() -> Vec<Proc> {
    // SAFETY: no pointers involved.
    let tick = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as f64;
    let mut up: libc::timespec = libc::timespec { tv_sec: 0, tv_nsec: 0 };
    // SAFETY: `up` is ours.
    unsafe { libc::clock_gettime(libc::CLOCK_BOOTTIME, &mut up) };
    let up = up.tv_sec as f64 + up.tv_nsec as f64 / 1e9;
    let Ok(dir) = std::fs::read_dir("/proc") else { return vec![] };
    dir.flatten()
        .filter(|e| e.file_name().as_encoded_bytes().first().is_some_and(u8::is_ascii_digit))
        .filter_map(|e| std::fs::read_to_string(e.path().join("stat")).ok())
        .filter_map(|s| parse_stat(&s, tick, up))
        .collect()
}

/// `/proc/<pid>/stat`: the name is in brackets and may contain anything.
#[cfg(target_os = "linux")]
fn parse_stat(s: &str, tick: f64, up: f64) -> Option<Proc> {
    let (pid, rest) = s.split_once(" (")?;
    let (name, rest) = rest.rsplit_once(") ")?;
    let f: Vec<&str> = rest.split_ascii_whitespace().collect();
    // A process that has ended and waits for its parent runs no more.
    if matches!(*f.first()?, "Z" | "X") {
        return None;
    }
    let n = |i: usize| f.get(i).and_then(|x| x.parse::<u64>().ok());
    Some(Proc {
        pid: pid.parse().ok()?,
        parent: n(1)? as u32,
        group: n(2)? as u32,
        session: n(3)? as u32,
        name: name.to_string(),
        cpu: Duration::from_secs_f64((n(11)? + n(12)? + n(13)? + n(14)?) as f64 / tick),
        age: Duration::from_secs_f64((up - n(19)? as f64 / tick).max(0.0)),
    })
}

#[cfg(target_os = "macos")]
#[allow(deprecated)] // mach_timebase_info: not worth a crate of its own
pub fn processes() -> Vec<Proc> {
    // SAFETY: the kernel fills at most the bytes we name; sizes are checked before anything is read.
    unsafe {
        let n = libc::proc_listallpids(std::ptr::null_mut(), 0);
        if n <= 0 {
            return vec![];
        }
        let mut pids = vec![0i32; n as usize + 64];
        let n = libc::proc_listallpids(pids.as_mut_ptr().cast(), (pids.len() * size_of::<i32>()) as i32);
        pids.truncate(n.max(0) as usize);
        let mut base = libc::mach_timebase_info { numer: 1, denom: 1 };
        libc::mach_timebase_info(&mut base);
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
        let ns = |t: u64| (t as u128 * base.numer as u128 / base.denom.max(1) as u128) as u64;
        pids.into_iter()
            .filter(|p| *p > 0)
            .filter_map(|pid| {
                let text = |b: &[libc::c_char]| {
                    let bytes: Vec<u8> = b.iter().take_while(|c| **c != 0).map(|c| *c as u8).collect();
                    String::from_utf8_lossy(&bytes).into_owned()
                };
                let session = libc::getsid(pid).max(0) as u32;
                let mut i: libc::proc_taskallinfo = std::mem::zeroed();
                let size = size_of::<libc::proc_taskallinfo>() as i32;
                if libc::proc_pidinfo(pid, libc::PROC_PIDTASKALLINFO, 0, (&raw mut i).cast(), size) != size {
                    // Another user's (`sudo vim`): the short form is all there is, without its time.
                    let mut i: libc::proc_bsdshortinfo = std::mem::zeroed();
                    let size = size_of::<libc::proc_bsdshortinfo>() as i32;
                    if libc::proc_pidinfo(pid, libc::PROC_PIDT_SHORTBSDINFO, 0, (&raw mut i).cast(), size) != size {
                        return None; // gone
                    }
                    return Some(Proc {
                        pid: pid as u32,
                        parent: i.pbsi_ppid,
                        group: i.pbsi_pgid,
                        session,
                        name: text(&i.pbsi_comm),
                        cpu: Duration::ZERO,
                        age: Duration::ZERO,
                    });
                }
                let long = text(&i.pbsd.pbi_name);
                Some(Proc {
                    pid: pid as u32,
                    parent: i.pbsd.pbi_ppid,
                    group: i.pbsd.pbi_pgid,
                    session,
                    name: if long.is_empty() { text(&i.pbsd.pbi_comm) } else { long },
                    cpu: Duration::from_nanos(ns(i.ptinfo.pti_total_user + i.ptinfo.pti_total_system)),
                    age: now.saturating_sub(Duration::new(i.pbsd.pbi_start_tvsec, i.pbsd.pbi_start_tvusec as u32 * 1000)),
                })
            })
            .collect()
    }
}

#[cfg(windows)]
pub fn processes() -> Vec<Proc> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::*;
    let mut out = vec![];
    // SAFETY: the snapshot handle is checked and closed; the entry's size is set as asked for.
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return out;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut more = Process32FirstW(snap, &mut e);
        while more != 0 {
            let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
            let name = String::from_utf16_lossy(&e.szExeFile[..len]);
            let name = name.strip_suffix(".exe").map(str::to_string).unwrap_or(name);
            // `conhost` is the terminal window's own.
            if !name.eq_ignore_ascii_case("conhost") {
                let (cpu, age) = times(e.th32ProcessID);
                out.push(Proc { pid: e.th32ProcessID, parent: e.th32ParentProcessID, name, cpu, age, ..Default::default() });
            }
            more = Process32NextW(snap, &mut e);
        }
        CloseHandle(snap);
    }
    out
}

/// How long a process computed and how long ago it was started; zero if Windows does not say.
#[cfg(windows)]
fn times(pid: u32) -> (Duration, Duration) {
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME};
    use windows_sys::Win32::System::SystemInformation::GetSystemTimeAsFileTime;
    use windows_sys::Win32::System::Threading::{GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    // In steps of 100 ns.
    let of = |t: FILETIME| Duration::from_nanos(((t.dwHighDateTime as u64) << 32 | t.dwLowDateTime as u64).saturating_mul(100));
    let since = |a: FILETIME, b: FILETIME| {
        let n = |t: FILETIME| (t.dwHighDateTime as u64) << 32 | t.dwLowDateTime as u64;
        Duration::from_nanos(n(b).saturating_sub(n(a)).saturating_mul(100))
    };
    // SAFETY: the handle is checked and closed, the times are ours.
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return Default::default();
        }
        let zero = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let (mut start, mut end, mut kernel, mut user, mut now) = (zero, zero, zero, zero, zero);
        let ok = GetProcessTimes(h, &mut start, &mut end, &mut kernel, &mut user) != 0;
        CloseHandle(h);
        if !ok {
            return Default::default();
        }
        GetSystemTimeAsFileTime(&mut now);
        (of(kernel) + of(user), since(start, now))
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn processes() -> Vec<Proc> {
    vec![]
}

#[cfg(test)]
mod tests {
    use super::*;

    const MS: fn(u64) -> Duration = Duration::from_millis;
    /// At a prompt of zsh, bash or fish / of `read -n1` in bash / with whole lines.
    const KEYS: Keys = Keys { single: true, enter: false };
    const ONE_KEY: Keys = Keys { single: true, enter: true };
    const LINES: Keys = Keys { single: false, enter: true };

    fn p(pid: u32, parent: u32, group: u32, session: u32, name: &str) -> Proc {
        Proc { pid, parent, group, session, name: name.into(), cpu: Duration::ZERO, age: MS(1000) }
    }

    fn old(mut p: Proc) -> Proc {
        p.age = MS(60_000);
        p
    }

    #[cfg(unix)]
    fn names(all: &[Proc]) -> Vec<String> {
        terminal(all, 100, Some(MS(5000))).unwrap().jobs.into_iter().map(|j| j.name).collect()
    }

    fn seen(name: &str, jobs: &[(u32, &str)]) -> Option<Seen> {
        Some(Seen { name: name.into(), pid: 100, cpu: MS(0), jobs: jobs.iter().map(|(id, n)| Job::test(*id, n, MS(0))).collect() })
    }

    /// Looks three times a second at `steps` and gives the names after each.
    fn follow(r: &mut Running, t0: Instant, steps: &[(Foreground, Keys, Option<Seen>)]) -> Vec<Vec<String>> {
        let mut out = vec![];
        for (i, (fg, keys, s)) in steps.iter().enumerate() {
            let now = t0 + MS(333 * i as u64);
            if r.due(now, Some(*fg), *keys) {
                r.look(now, s.clone());
            }
            out.push(r.names(now).unwrap());
        }
        out
    }

    #[cfg(unix)]
    #[test]
    fn everything_in_the_terminal_counts_and_nothing_else() {
        let mut all = vec![p(1, 0, 1, 1, "init"), p(100, 1, 100, 100, "zsh"), p(300, 1, 300, 300, "vim")];
        assert_eq!(names(&all), Vec::<String>::new(), "an idle shell");
        all.push(p(101, 100, 101, 100, "npm run dev"));
        all.push(p(102, 101, 101, 100, "node"));
        all.push(p(103, 100, 103, 100, "sleep"));
        assert_eq!(names(&all), ["npm run dev", "sleep"], "one name per command line, also in the background");
        // The first of a pipe may be over while the rest still runs.
        assert_eq!(names(&[p(100, 1, 100, 100, "zsh"), p(202, 100, 201, 100, "less")]), ["less"]);
        // Without job control everything is in the shell's group.
        assert_eq!(names(&[p(100, 1, 100, 100, "bash"), p(202, 100, 100, 100, "npm"), p(203, 202, 100, 100, "node")]), ["npm"]);
        assert_eq!(names(&[p(1, 0, 1, 1, "init"), p(100, 1, 100, 100, "bash"), p(202, 1, 100, 100, "nohup")]), ["nohup"], "left alone");
    }

    #[cfg(unix)]
    #[test]
    fn helpers_of_the_prompt_are_no_command() {
        let shell = old(p(100, 1, 100, 100, "zsh"));
        // Powerlevel10k: there before the first line was entered.
        let helper = [p(110, 1, 109, 100, "zsh"), p(111, 110, 109, 100, "gitstatusd-linu"), p(112, 110, 109, 100, "sleep")];
        let early: Vec<Proc> = [p(110, 1, 109, 100, "zsh"), p(112, 110, 109, 100, "sleep")].into_iter().map(old).collect();
        assert_eq!(names(&[&[shell.clone()], &early[..]].concat()), Vec::<String>::new());
        assert_eq!(names(&[&[shell.clone()], &helper[..]].concat()), Vec::<String>::new(), "anew after `exec zsh`");
        assert_eq!(names(&[shell.clone(), p(110, 100, 110, 100, "zsh")]), ["zsh"], "a loop in the background is one");
        assert_eq!(names(&[shell.clone(), p(110, 100, 110, 100, "gitstatusd-x")]), ["gitstatusd-x"]);
        assert_eq!(names(&[&[shell], &helper[..], &[p(120, 100, 120, 100, "vim")]].concat()), ["vim"]);
    }

    #[test]
    fn a_loop_never_looks_empty() {
        use Foreground::*;
        for (short, name) in [(true, "bash"), (false, "sleep")] {
            let mut r = Running::default();
            let mut steps = vec![(Prompt, KEYS, seen("bash", &[])); 3];
            for i in 0..60u32 {
                // `sleep 0.1; date`: another process at every look. `sleep 1`: every third time.
                let id = 200 + if short { i } else { i / 3 };
                steps.push(match i % 3 {
                    0 if short => (Busy, LINES, seen("bash", &[])),
                    _ => (Command(id as i32), LINES, seen("bash", &[(id, "sleep")])),
                });
            }
            steps.push((Prompt, KEYS, seen("bash", &[])));
            let names = follow(&mut r, Instant::now(), &steps);
            assert!(names[..3].iter().all(|n| n.is_empty()), "{names:?}");
            assert!(names[4..63].iter().all(|n| n.len() == 1), "{names:?}");
            assert_eq!(names[62], [name]);
            assert_eq!(names[63], Vec::<String>::new(), "over");
        }
    }

    #[test]
    fn a_shell_rests_only_at_its_prompt() {
        use Foreground::*;
        let last = |fg, keys, name: &str, jobs: &[(u32, &str)]| {
            let mut r = Running::default();
            let first = (Prompt, KEYS, seen("bash", &[]));
            let now = (fg, keys, seen(name, jobs));
            r.entered(Instant::now());
            follow(&mut r, Instant::now(), &[&[first][..], &vec![now; 8]].concat()).pop().unwrap()
        };
        assert!(last(Prompt, KEYS, "bash", &[]).is_empty());
        assert!(last(Prompt, ONE_KEY, "zsh", &[]).is_empty() && last(Prompt, KEYS, "-zsh", &[]).is_empty());
        assert_eq!(last(Busy, LINES, "bash", &[]), ["bash"], "`read`, or it computes");
        assert_eq!(last(Prompt, ONE_KEY, "bash", &[]), ["bash"], "`read -n1`");
        assert_eq!(last(Prompt, KEYS, "vim", &[]), ["vim"], "`exec vim`");
        assert!(last(Prompt, KEYS, "fish", &[]).is_empty(), "`exec fish`");
        assert!(last(Interactive(7), KEYS, "bash", &[(7, "fish")]).is_empty(), "a shell in the shell");
        assert_eq!(last(Interactive(8), KEYS, "bash", &[(7, "bash"), (8, "vim")]), ["bash", "vim"]);
        assert_eq!(last(Command(7), LINES, "bash", &[(7, "bash")]), ["bash"], "a script");
        // Something in the background, and the prompt.
        assert_eq!(last(Prompt, KEYS, "bash", &[(7, "sleep")]), ["sleep"]);
    }

    #[test]
    fn a_command_faster_than_the_first_look_is_not_taken_for_the_shell() {
        let vim = vec![(Foreground::Prompt, KEYS, seen("vim", &[])); 8];
        assert_eq!(follow(&mut Running::of("/bin/bash"), Instant::now(), &vim).pop().unwrap(), ["vim"]);
        // A shell nobody has heard of is known by what was started.
        let own = |name| vec![(Foreground::Prompt, KEYS, seen(name, &[])); 8];
        assert!(follow(&mut Running::of("/opt/my-shell"), Instant::now(), &own("my-shell")).pop().unwrap().is_empty());
        assert!(follow(&mut Running::of("/opt/a-very-long-shell-name"), Instant::now(), &own("a-very-long-she")).pop().unwrap().is_empty());
    }

    #[test]
    fn where_only_the_processes_tell_a_gap_is_not_the_end() {
        let mut r = Running::default();
        let t0 = Instant::now();
        let mut at = |s: u64, jobs: &[(u32, &str)]| {
            let now = t0 + Duration::from_secs(s);
            assert!(r.due(now, Some(Foreground::Unknown), Keys::default()));
            r.look(now, seen("pwsh", jobs));
            r.names(now).unwrap()
        };
        assert!(at(0, &[]).is_empty());
        assert_eq!(at(1, &[(7, "ping")]), ["ping"]);
        assert_eq!(at(3, &[]), ["ping"]);
        assert_eq!(at(9, &[]), ["ping"]);
        assert!(at(12, &[]).is_empty());
    }

    #[test]
    fn an_agent_leaves_a_server_running() {
        let ago = |s: u64, mut p: Proc| {
            p.age = Duration::from_secs(s);
            p
        };
        let of = |all: &[Proc], began: Option<u64>, asked: Option<u64>| -> Vec<String> {
            let s = agent(all, 100, began.map(Duration::from_secs), asked.map(Duration::from_secs)).unwrap();
            s.jobs.into_iter().map(|j| j.name).collect()
        };
        // The CLI behind a wrapper, with an MCP server started by npx.
        let mut all = vec![
            ago(100, p(100, 1, 100, 100, "node")),
            ago(99, p(101, 100, 100, 100, "claude")),
            ago(98, p(102, 101, 100, 100, "npm exec mcp")),
            ago(97, p(103, 102, 100, 100, "sh")),
            ago(96, p(104, 103, 100, 100, "node")),
        ];
        assert!(of(&all, None, None).is_empty(), "before the first turn");
        assert!(of(&all, Some(80), None).is_empty());
        assert!(of(&all, Some(100), Some(100)).is_empty(), "started with a prompt");
        // Its commands run in a shell, in a session of their own.
        all.push(ago(50, p(200, 101, 200, 200, "zsh")));
        assert_eq!(of(&all, Some(80), None), ["zsh"]);
        all.push(ago(49, p(201, 200, 200, 200, "vite")));
        assert_eq!(of(&all, Some(80), None), ["vite"]);
        assert_eq!(of(&all, Some(100), Some(100)), ["vite"]);
        // The shell is gone, the server still belongs to the terminal.
        assert_eq!(of(&[ago(100, p(100, 1, 100, 100, "claude")), ago(9, p(300, 1, 299, 100, "python3"))], Some(80), None), ["python3"]);
        assert!(of(&[ago(100, p(100, 1, 100, 100, "claude")), ago(9, p(300, 100, 100, 100, "caffeinate"))], Some(80), None).is_empty());
    }

    #[test]
    fn a_command_of_an_agent_shows_in_its_own_session() {
        let ago = |s: u64, mut p: Proc| {
            p.age = Duration::from_secs(s);
            p
        };
        let of = |all: &[Proc], began: Option<u64>, asked: Option<u64>| -> Vec<String> {
            let s = agent(all, 100, began.map(Duration::from_secs), asked.map(Duration::from_secs)).unwrap();
            s.jobs.into_iter().map(|j| j.name).collect()
        };
        let cli = [ago(30, p(100, 1, 100, 100, "claude")), ago(29, p(101, 100, 100, 100, "node")), ago(28, p(102, 101, 100, 100, "sh"))];
        // `bash -c 'python3 -m http.server'`: bash makes way for it, soon after the start with a prompt.
        let server = [ago(26, p(200, 100, 200, 200, "python3"))];
        assert_eq!(of(&[&cli[..], &server].concat(), Some(30), Some(30)), ["python3"]);
        // With its shell still there it is called the same, and what it starts belongs to it.
        let both =
            [ago(26, p(200, 100, 200, 200, "bash")), ago(26, p(201, 200, 200, 200, "python3")), ago(25, p(202, 201, 202, 200, "uv"))];
        assert_eq!(of(&[&cli[..], &both].concat(), Some(30), Some(30)), ["python3"]);
        // `! npm run dev`, before the first message.
        assert_eq!(of(&[&cli[..], &server].concat(), None, None), ["python3"]);
        assert!(of(&cli, Some(30), Some(30)).is_empty() && of(&cli, None, None).is_empty(), "its own servers");
        // Windows has neither groups nor sessions: commands run in bash or PowerShell, servers behind cmd.
        let win = |name| [ago(30, p(100, 1, 0, 0, "claude")), ago(26, p(200, 100, 0, 0, name))];
        assert_eq!(of(&win("bash"), Some(30), Some(30)), ["bash"]);
        assert!(of(&win("cmd"), Some(30), Some(30)).is_empty() && of(&win("node"), Some(30), Some(30)).is_empty());
    }

    #[test]
    fn a_command_of_an_agent_is_called_after_the_program_it_became() {
        let t0 = Instant::now();
        let mut r = Running::default();
        let mut at = |ms: u64, ps: &[(u32, u32, &str)]| {
            let mut all = vec![p(100, 1, 100, 100, "claude")];
            all.extend(ps.iter().map(|(pid, up, name)| p(*pid, *up, 200, 200, name)));
            r.due(t0 + MS(ms), None, KEYS);
            r.look(t0 + MS(ms), agent(&all, 100, None, None));
            r.names(t0 + MS(ms)).unwrap()
        };
        // `env PORT=1 vite`, seen before `env` made way.
        at(0, &[(200, 100, "env")]);
        assert_eq!(at(1000, &[(200, 100, "vite")]), ["vite"]);
        // A script keeps the name of its first program when that is over and others follow.
        at(2000, &[(300, 100, "bash"), (301, 300, "make")]);
        assert_eq!(at(3000, &[(300, 100, "bash")]), ["make"], "between two programs");
        assert_eq!(at(4000, &[(300, 100, "bash"), (302, 300, "cp")]), ["make"]);
    }

    #[test]
    fn a_start_ends_in_silence_or_after_a_minute() {
        let s = Duration::from_secs;
        assert!(starting(s(5), None) && starting(s(30), Some(s(1))) && starting(s(19), Some(s(19))));
        assert!(!starting(s(25), Some(s(20))), "it waits for the user");
        assert!(!starting(s(60), Some(s(0))) && !starting(s(60), None), "a screen that never rests, or none");
    }

    #[test]
    fn short_commands_are_not_named_and_work_shows_in_the_processor() {
        let t0 = Instant::now();
        let at = |ms: u64| t0 + MS(ms);
        let make = Some(Foreground::Command(7));
        let prompt = Some(Foreground::Prompt);
        let job = |cpu: u64, pids: &[u32]| {
            let mut s = seen("zsh", &[(7, "make")]);
            let j = &mut s.as_mut().unwrap().jobs[0];
            (j.cpu, j.pids) = (MS(cpu), pids.to_vec());
            s
        };
        let mut r = Running::default();
        assert!(r.due(at(0), prompt, KEYS));
        r.look(at(0), seen("zsh", &[]));
        assert!(!r.due(at(333), prompt, KEYS), "nothing changed");
        assert!(r.due(at(666), make, LINES));
        r.look(at(666), job(0, &[7]));
        assert_eq!(r.names(at(666)), Some(vec![]));
        assert!(r.due(at(999), make, LINES), "still there?");
        r.look(at(999), job(0, &[7]));
        assert_eq!(r.names(at(999)).unwrap(), ["make"]);
        assert!(!r.works(7) && !r.due(at(1332), make, LINES));
        r.look(at(3000), job(900, &[7]));
        assert!(r.works(7), "it computes");
        r.look(at(5000), job(910, &[7]));
        assert!(!r.works(7), "it waits");
        r.look(at(7000), job(910, &[7, 8]));
        assert!(r.works(7), "it starts others");
        assert!(r.due(at(9000), prompt, KEYS));
        r.look(at(9000), seen("zsh", &[]));
        assert!(r.names(at(9000)) == Some(vec![]) && !r.works(7));
        r.look(at(9400), None);
        assert_eq!(r.names(at(9400)), None, "a system that does not say");
    }

    #[cfg(any(unix, windows))]
    #[test]
    fn the_system_lists_this_process() {
        let me = std::process::id();
        let all = processes();
        let p = all.iter().find(|p| p.pid == me).expect("listed");
        assert!(!p.name.is_empty());
        assert!(p.age > Duration::ZERO && p.age < Duration::from_secs(3600), "{:?}", p.age);
        #[cfg(unix)]
        {
            assert_eq!(p.parent, std::os::unix::process::parent_id());
            // SAFETY: no pointers involved.
            assert_eq!((p.group, p.session), unsafe { (libc::getpgrp() as u32, libc::getsid(0) as u32) });
        }
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn names_with_brackets_and_spaces() {
        let p = parse_stat("42 (a) b (c)) S 1 42 40 34816 42 4194304 1 2 3 4 150 50 25 25 20 0 1 0 300", 100.0, 10.0).unwrap();
        assert_eq!((p.pid, p.parent, p.group, p.session, p.name.as_str()), (42, 1, 42, 40, "a) b (c)"));
        assert_eq!((p.cpu, p.age), (MS(2500), Duration::from_secs(7)));
        assert!(parse_stat("43 (gone) Z 1 43 40 0 0 0 0 0 0 0 1 1 1 1", 100.0, 10.0).is_none());
    }
}
