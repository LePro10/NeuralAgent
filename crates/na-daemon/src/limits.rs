//! How many files and connections the service may have open.
//!
//! Every terminal takes three, and macOS gives a program started by the system 256: with some eighty
//! terminals nothing could be opened any more, no file, no connection, no new agent. So the service
//! raises its own limit at the start. What it starts for the person (agents, shells, git) gets the
//! limit it would have had without us: some programs behave differently with another one.

/// Enough for thousands of terminals; also the most macOS lets a program ask for by default.
#[cfg(unix)]
pub const WANT: libc::rlim_t = 10_240;

/// The limit before `raise`.
#[cfg(unix)]
static ORIGINAL: std::sync::OnceLock<libc::rlimit> = std::sync::OnceLock::new();

#[cfg(unix)]
fn get() -> Option<libc::rlimit> {
    let mut l = libc::rlimit { rlim_cur: 0, rlim_max: 0 };
    // SAFETY: `l` is a properly sized out value.
    (unsafe { libc::getrlimit(libc::RLIMIT_NOFILE, &mut l) } == 0).then_some(l)
}

/// Raises the limit of this process. Call it once, at the start.
pub fn raise() {
    #[cfg(unix)]
    {
        let Some(now) = get() else { return };
        let want = WANT.min(now.rlim_max);
        if now.rlim_cur >= want {
            return;
        }
        let _ = ORIGINAL.set(now);
        // SAFETY: a plain system call with a valid value.
        let ok = unsafe { libc::setrlimit(libc::RLIMIT_NOFILE, &libc::rlimit { rlim_cur: want, ..now }) } == 0;
        tracing::info!(before = now.rlim_cur, now = if ok { want } else { now.rlim_cur }, "open files allowed");
    }
}

/// `cmd` runs with the limit from before `raise`.
pub fn original(cmd: &mut std::process::Command) -> &mut std::process::Command {
    #[cfg(unix)]
    if let Some(l) = ORIGINAL.get().copied() {
        use std::os::unix::process::CommandExt;
        // SAFETY: only one system call between fork and exec.
        unsafe {
            cmd.pre_exec(move || {
                libc::setrlimit(libc::RLIMIT_NOFILE, &l);
                Ok(())
            })
        };
    }
    cmd
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn the_service_gets_more_and_what_it_starts_does_not() {
        let before = get().unwrap().rlim_cur;
        // (As macOS starts a program.) Other tests run in this process: never below what they need.
        let small = libc::rlimit { rlim_cur: before.min(1024), ..get().unwrap() };
        assert_eq!(unsafe { libc::setrlimit(libc::RLIMIT_NOFILE, &small) }, 0);
        raise();
        assert_eq!(get().unwrap().rlim_cur, WANT.min(small.rlim_max));
        let mut sh = std::process::Command::new("/bin/sh");
        let out = original(sh.args(["-c", "ulimit -n"])).output().unwrap();
        assert_eq!(String::from_utf8_lossy(&out.stdout).trim(), small.rlim_cur.to_string());
        // A terminal, too.
        let (tx, rx) = std::sync::mpsc::channel();
        let pty = crate::pty::Pty::spawn(
            crate::pty::Spawn {
                program: "/bin/sh".into(),
                args: vec!["-c".into(), "echo files $(ulimit -n) tty $(tty) open $(ls /dev/fd | wc -l)".into()],
                cwd: "/".into(),
                env: vec![],
                env_remove: vec![],
                cols: 120,
                rows: 24,
                shell: false,
                here: true,
            },
            move |n| {
                if let crate::pty::PtyNote::Exited(c) = n {
                    let _ = tx.send(c);
                }
            },
        )
        .unwrap();
        assert_eq!(rx.recv_timeout(std::time::Duration::from_secs(10)).unwrap(), Some(0));
        let said = pty.screen_text();
        assert!(said.contains(&format!("files {} tty /dev/", small.rlim_cur)), "{said}");
        let open: u32 = said.trim().rsplit(' ').next().unwrap().parse().unwrap();
        assert!(open <= 5, "files of the service are open in a terminal: {said}");
    }
}
