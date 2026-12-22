//! What runs in the user's terminals: the command in front, jobs in the background and stopped ones.
//! A service switch or a closed terminal ends all of it, so the app names it before
//! (`Session.running`), and `status_watch::ShellWork` tells a busy server from a waiting one.
//!
//! On unix a terminal's processes are those of the shell's session (`setsid` when it started);
//! on Windows they are the shell's descendants.

use std::collections::{BTreeMap, HashSet};
use std::time::{Duration, Instant};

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
}

/// A command of a terminal.
#[derive(Clone, Debug, PartialEq)]
pub struct Job {
    /// Its process group (unix) or process (Windows).
    pub id: u32,
    pub name: String,
    pids: Vec<u32>,
    cpu: Duration,
}

#[cfg(test)]
impl Job {
    pub fn test(id: u32, name: &str, cpu: Duration) -> Self {
        Job { id, name: name.into(), pids: vec![id], cpu }
    }
}

/// The commands of the terminal whose shell is `shell`. `None`: the system does not list it.
pub fn jobs(all: &[Proc], shell: u32) -> Option<Vec<Job>> {
    let sh = all.iter().find(|p| p.pid == shell)?;
    let mine: Vec<&Proc> = if cfg!(windows) {
        below(all, shell)
    } else {
        all.iter().filter(|p| p.session == shell && p.pid != shell && p.group != shell).collect()
    };
    let mut groups: BTreeMap<u32, Vec<&Proc>> = BTreeMap::new();
    for p in &mine {
        // Windows knows no groups: each program the shell started, with everything below it.
        let id = if cfg!(windows) { top(all, p, shell) } else { p.group };
        groups.entry(id).or_default().push(p);
    }
    let jobs = groups
        .into_iter()
        .filter(|(_, ps)| !prompt_helper(ps, &sh.name))
        .map(|(id, ps)| {
            let lead = ps.iter().find(|p| p.pid == id).or_else(|| ps.iter().min_by_key(|p| p.pid)).expect("a group has a process");
            Job { id, name: lead.name.clone(), pids: ps.iter().map(|p| p.pid).collect(), cpu: ps.iter().map(|p| p.cpu).sum() }
        })
        .collect();
    Some(jobs)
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

fn top(all: &[Proc], p: &Proc, root: u32) -> u32 {
    let mut p = p;
    for _ in 0..all.len() {
        if p.parent == root {
            break;
        }
        let Some(up) = all.iter().find(|x| x.pid == p.parent) else { break };
        p = up;
    }
    p.pid
}

/// Some prompt themes keep a helper running next to the shell for good (`gitstatusd`, started from
/// a copy of the shell). That is part of the prompt, not something the user runs.
fn prompt_helper(ps: &[&Proc], shell: &str) -> bool {
    let helper = |p: &&Proc| p.name.starts_with("gitstatusd");
    ps.iter().any(helper) && ps.iter().all(|p| helper(p) || p.name.trim_start_matches('-') == shell.trim_start_matches('-'))
}

/// Looks this often without a reason …
const EVERY: Duration = Duration::from_secs(2);
/// … and a command has to be there this long before it is named: `ls` is gone by then.
const STAYS: Duration = Duration::from_millis(300);
/// A command uses the processor for real work above this share of one core.
const WORKS: f64 = 0.1;

/// What one terminal runs, followed over time.
#[derive(Default)]
pub struct Running {
    looked: Option<Instant>,
    front: Option<i32>,
    /// The last look told what runs.
    known: bool,
    jobs: Vec<Job>,
    /// First seen, by job.
    since: BTreeMap<u32, Instant>,
    /// Jobs that computed between the last two looks.
    works: HashSet<u32>,
}

impl Running {
    /// Is a new look at the process list worth it? `front`: the foreground job, cheap to know.
    pub fn due(&self, now: Instant, front: Option<i32>) -> bool {
        self.looked.is_none_or(|t| now.duration_since(t) >= EVERY)
            || self.front != front
            || self.since.values().any(|t| self.looked.is_some_and(|l| l.duration_since(*t) < STAYS))
    }

    pub fn look(&mut self, now: Instant, front: Option<i32>, jobs: Option<Vec<Job>>) {
        self.known = jobs.is_some();
        let jobs = jobs.unwrap_or_default();
        if let Some(before) = self.looked {
            let time = now.duration_since(before).as_secs_f64();
            if time >= STAYS.as_secs_f64() {
                let old = std::mem::take(&mut self.jobs);
                self.works = jobs
                    .iter()
                    .filter(|j| {
                        old.iter().find(|o| o.id == j.id).is_some_and(|o| {
                            // New processes: a build starting its compilers one after the other.
                            j.pids.iter().any(|p| !o.pids.contains(p)) || j.cpu.saturating_sub(o.cpu).as_secs_f64() > WORKS * time
                        })
                    })
                    .map(|j| j.id)
                    .collect();
            }
        }
        self.since.retain(|id, _| jobs.iter().any(|j| j.id == *id));
        for j in &jobs {
            self.since.entry(j.id).or_insert(now);
        }
        (self.looked, self.front, self.jobs) = (Some(now), front, jobs);
    }

    /// The names of what runs, oldest first. `None`: nobody knows.
    pub fn names(&self) -> Option<Vec<String>> {
        let mut js: Vec<(&Instant, &Job)> = self
            .jobs
            .iter()
            .filter_map(|j| Some((self.since.get(&j.id)?, j)))
            .filter(|(t, _)| self.looked.is_some_and(|l| l.duration_since(**t) >= STAYS))
            .collect();
        js.sort_by_key(|(t, j)| (**t, j.id));
        self.known.then(|| js.into_iter().map(|(_, j)| j.name.clone()).collect())
    }

    pub fn works(&self, job: i32) -> bool {
        self.works.contains(&(job as u32))
    }

    /// Commands that only show what others write, until the user ends them.
    pub fn follows(&self, job: i32) -> bool {
        self.jobs
            .iter()
            .any(|j| j.id == job as u32 && matches!(j.name.as_str(), "tail" | "journalctl" | "watch" | "inotifywait" | "fswatch"))
    }
}

/// Every process of this computer that the system tells us about.
#[cfg(target_os = "linux")]
pub fn processes() -> Vec<Proc> {
    // SAFETY: no pointers involved.
    let tick = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as f64;
    let Ok(dir) = std::fs::read_dir("/proc") else { return vec![] };
    dir.flatten()
        .filter(|e| e.file_name().as_encoded_bytes().first().is_some_and(u8::is_ascii_digit))
        .filter_map(|e| std::fs::read_to_string(e.path().join("stat")).ok())
        .filter_map(|s| parse_stat(&s, tick))
        .collect()
}

/// `/proc/<pid>/stat`: the name is in brackets and may contain anything.
#[cfg(target_os = "linux")]
fn parse_stat(s: &str, tick: f64) -> Option<Proc> {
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
            out.push(Proc { pid: e.th32ProcessID, parent: e.th32ParentProcessID, name, ..Default::default() });
            more = Process32NextW(snap, &mut e);
        }
        CloseHandle(snap);
    }
    out
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn processes() -> Vec<Proc> {
    vec![]
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn p(pid: u32, parent: u32, group: u32, session: u32, name: &str) -> Proc {
        Proc { pid, parent, group, session, name: name.into(), cpu: Duration::ZERO }
    }

    fn names(all: &[Proc]) -> Vec<String> {
        jobs(all, 100).unwrap().into_iter().map(|j| j.name).collect()
    }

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
    }

    #[test]
    fn a_helper_of_the_prompt_is_no_command() {
        let shell = p(100, 1, 100, 100, "zsh");
        let helper = [p(110, 100, 110, 100, "zsh"), p(111, 110, 110, 100, "gitstatusd-linux")];
        assert_eq!(names(&[&[shell.clone()], &helper[..]].concat()), Vec::<String>::new());
        assert_eq!(names(&[shell.clone(), p(110, 100, 110, 100, "zsh")]), ["zsh"], "a loop in the background is one");
        assert_eq!(names(&[&[shell], &helper[..], &[p(120, 100, 120, 100, "vim")]].concat()), ["vim"]);
    }

    #[test]
    fn short_commands_are_not_named_and_work_shows_in_the_processor() {
        let t0 = Instant::now();
        let at = |ms: u64| t0 + Duration::from_millis(ms);
        let job =
            |cpu: u64, pids: &[u32]| Some(vec![Job { id: 7, name: "make".into(), pids: pids.to_vec(), cpu: Duration::from_millis(cpu) }]);
        let mut r = Running::default();
        assert!(r.due(at(0), None));
        r.look(at(0), None, Some(vec![]));
        assert!(!r.due(at(333), None), "nothing changed");
        assert!(r.due(at(333), Some(7)));
        r.look(at(333), Some(7), job(0, &[7]));
        assert_eq!(r.names(), Some(vec![]));
        assert!(r.due(at(666), Some(7)), "still there?");
        r.look(at(666), Some(7), job(0, &[7]));
        assert_eq!(r.names().unwrap(), ["make"]);
        assert!(!r.works(7) && !r.due(at(999), Some(7)));
        r.look(at(2666), Some(7), job(900, &[7]));
        assert!(r.works(7), "it computes");
        r.look(at(4666), Some(7), job(910, &[7]));
        assert!(!r.works(7), "it waits");
        r.look(at(6666), Some(7), job(910, &[7, 8]));
        assert!(r.works(7), "it starts others");
        r.look(at(8666), None, Some(vec![]));
        assert!(r.names() == Some(vec![]) && !r.works(7));
        r.look(at(9000), None, None);
        assert_eq!(r.names(), None, "a system that does not say");
    }

    #[test]
    fn the_system_lists_this_process() {
        let me = std::process::id();
        let all = processes();
        let p = all.iter().find(|p| p.pid == me).expect("listed");
        assert_eq!(p.parent, std::os::unix::process::parent_id());
        // SAFETY: no pointers involved.
        assert_eq!((p.group, p.session), unsafe { (libc::getpgrp() as u32, libc::getsid(0) as u32) });
        assert!(!p.name.is_empty());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn names_with_brackets_and_spaces() {
        let p = parse_stat("42 (a) b (c)) S 1 42 40 34816 42 4194304 1 2 3 4 150 50 25 25 20 0 1 0", 100.0).unwrap();
        assert_eq!((p.pid, p.parent, p.group, p.session, p.name.as_str()), (42, 1, 42, 40, "a) b (c)"));
        assert_eq!(p.cpu, Duration::from_millis(2500));
        assert!(parse_stat("43 (gone) Z 1 43 40 0 0 0 0 0 0 0 1 1 1 1", 100.0).is_none());
    }
}
