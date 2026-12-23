//! No test talks to anything but this computer: `cargo test` starts every test program under
//! `scripts/net/guard.mjs` (`.cargo/config.toml`), and a try to get out makes the run red, also when
//! the code hides the error. This checks that the guard is there and sees such a try.

use std::io::{BufRead, BufReader};
use std::time::Duration;

/// Tries to get out and hides it. Only started by the test below, with a log and a proxy of its own.
#[test]
#[ignore = "started by the_guard_sees_a_hidden_try"]
fn a_hidden_try() {
    // The address belongs to documentation (RFC 5737): nobody answers there.
    let there = std::net::SocketAddr::from(([192, 0, 2, 1], 443));
    let _ = std::net::TcpStream::connect_timeout(&there, Duration::from_millis(200));
    let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    let _ = rt.block_on(async { reqwest::Client::new().get("https://relay.example/x").timeout(Duration::from_secs(5)).send().await });
}

#[test]
fn the_guard_sees_a_hidden_try() {
    let guarded = std::env::var_os("NA_NET_LOG").is_some();
    // A test program started by hand has no guard; CI must have one.
    assert!(guarded || std::env::var_os("CI").is_none(), "the tests run without the network guard (scripts/net/guard.mjs)");
    if !guarded {
        return;
    }
    let proxy = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}", proxy.local_addr().unwrap());
    let asked = std::thread::spawn(move || {
        let mut line = String::new();
        BufReader::new(proxy.accept().unwrap().0).read_line(&mut line).unwrap();
        line
    });
    let log = std::env::temp_dir().join(format!("na-net-guard-{}", std::process::id()));
    std::fs::write(&log, "").unwrap();
    let tried = std::process::Command::new(std::env::current_exe().unwrap())
        .args(["--exact", "net_guard::a_hidden_try", "--ignored"])
        .env("NA_NET_LOG", &log)
        .envs(["HTTPS_PROXY", "https_proxy"].map(|k| (k, &url)))
        .output()
        .unwrap();
    assert!(tried.status.success(), "it hides the error");
    assert!(asked.join().unwrap().starts_with("CONNECT relay.example:443 "));
    let seen = std::fs::read_to_string(&log).unwrap();
    let _ = std::fs::remove_file(&log);
    if cfg!(target_os = "linux") {
        assert!(seen.contains("connection to 192.0.2.1:443"), "{seen:?}");
    }
}
