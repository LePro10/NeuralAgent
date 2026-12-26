//! Keeps the computer from sleeping while agents work (setting `keep_awake`), and for a while also
//! when one waits for an answer (`awake_waiting`): a yes from the phone arrives nowhere if the
//! computer fell asleep over the question. The display may still turn off; only idle sleep is blocked.

use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::{Duration, Instant};

use na_protocol::{AgentStatus, KeepAwake, Millis, RemoteStatus, State};

/// A question nobody answered in this time no longer keeps the computer awake.
const WAIT_LIMIT: Millis = 2 * 3600 * 1000;
/// On battery, a question keeps the computer awake only from this charge on (percent).
const LOW_BATTERY: u8 = 20;

/// Why the computer could be needed now.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Need {
    setting: KeepAwake,
    working: bool,
    waiting: bool,
}

impl Need {
    pub fn of(s: &State, now: Millis) -> Need {
        // Only a phone can answer while nobody sits here. Without one that is let in, or with remote
        // access off, staying awake would bring nothing. (The line may be down for a moment.)
        let phone = !s.remote.paused
            && matches!(s.remote.status, RemoteStatus::Online | RemoteStatus::Connecting | RemoteStatus::Offline)
            && s.remote.devices.iter().any(|d| !d.this && !matches!(d.platform.as_str(), "macos" | "windows" | "linux"));
        Need {
            setting: s.settings.keep_awake,
            working: s.sessions.values().any(|x| x.status == AgentStatus::Working),
            waiting: s.settings.awake_waiting
                && phone
                && s.sessions.values().any(|x| x.status == AgentStatus::Waiting && now - x.status_since < WAIT_LIMIT),
        }
    }

    /// `power` is only asked when the answer depends on it.
    fn stay(self, mut power: impl FnMut() -> Power) -> bool {
        match self.setting {
            KeepAwake::Off => false,
            KeepAwake::WhileWorking => self.working || self.waiting && power().lasts(),
            KeepAwake::WhileWorkingOnPower => (self.working || self.waiting) && power().mains,
        }
    }
}

/// What the computer runs on. `charge`: percent, None without a battery or when it cannot tell.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Power {
    mains: bool,
    charge: Option<u8>,
}

impl Power {
    fn lasts(self) -> bool {
        self.mains || self.charge.is_none_or(|c| c >= LOW_BATTERY)
    }
}

/// Handle to the thread that owns the OS assertion (Windows ties it to the calling thread).
pub struct Awake {
    tx: Sender<Need>,
}

impl Awake {
    pub fn start() -> Self {
        let (tx, rx) = channel();
        std::thread::Builder::new().name("keep-awake".into()).spawn(move || run(rx)).expect("spawn keep-awake thread");
        Self { tx }
    }

    /// Call regularly with what the agents need now.
    pub fn update(&self, need: Need) {
        let _ = self.tx.send(need);
    }
}

fn run(rx: Receiver<Need>) {
    let mut guard: Option<keepawake::KeepAwake> = None;
    // Asking the OS about the power source is not free; once a minute is plenty.
    let mut last: Option<(Instant, Power)> = None;
    while let Ok(need) = rx.recv() {
        let want = need.stay(|| match last {
            Some((at, power)) if at.elapsed() < Duration::from_secs(60) => power,
            _ => last.insert((Instant::now(), power())).1,
        });
        if want == guard.is_some() {
            continue;
        }
        guard = if want {
            match keepawake::Builder::default()
                .idle(true)
                .reason("Agents work or wait for an answer")
                .app_name("NeuralAgent")
                .app_reverse_domain("dev.neuralhub.neuralagent")
                .create()
            {
                Ok(g) => {
                    tracing::info!(waiting = !need.working, "keeping the computer awake for the agents");
                    Some(g)
                }
                Err(e) => {
                    tracing::warn!("keep awake: {e}");
                    None
                }
            }
        } else {
            tracing::info!("no agent needs the computer, it may sleep again");
            None
        };
    }
}

/// Mains or battery, and how full it is (mains when it cannot tell, e.g. a desktop).
fn power() -> Power {
    #[cfg(target_os = "macos")]
    {
        let out = std::process::Command::new("pmset").args(["-g", "ps"]).output();
        out.map_or(Power { mains: true, charge: None }, |o| pmset(&String::from_utf8_lossy(&o.stdout)))
    }
    #[cfg(target_os = "linux")]
    {
        let read = |p: std::path::PathBuf| std::fs::read_to_string(p).unwrap_or_default().trim().to_string();
        let supplies: Vec<_> = std::fs::read_dir("/sys/class/power_supply").into_iter().flatten().flatten().map(|e| e.path()).collect();
        let mains: Vec<_> = supplies.iter().filter(|p| read(p.join("type")) == "Mains").collect();
        // `scope` "Device" is the battery of a mouse or a headset.
        let charge = supplies.iter().filter(|p| read(p.join("type")) == "Battery" && read(p.join("scope")) != "Device");
        Power {
            mains: mains.is_empty() || mains.iter().any(|p| read(p.join("online")) == "1"),
            charge: charge.filter_map(|p| read(p.join("capacity")).parse().ok()).max(),
        }
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
        let mut s: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
        // ACLineStatus: 0 offline, 1 online, 255 unknown. BatteryLifePercent: 255 unknown.
        let known = unsafe { GetSystemPowerStatus(&mut s) != 0 };
        Power { mains: !known || s.ACLineStatus != 0, charge: (known && s.BatteryLifePercent <= 100).then_some(s.BatteryLifePercent) }
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
    Power { mains: true, charge: None }
}

/// Reads `pmset -g ps`: "Now drawing from 'Battery Power'" and " -InternalBattery-0 (id=…)	63%; …".
#[cfg(any(target_os = "macos", test))]
fn pmset(out: &str) -> Power {
    let charge = out.lines().find(|l| l.contains("InternalBattery")).and_then(|l| {
        let (before, _) = l.split_once('%')?;
        before.rsplit(|c: char| !c.is_ascii_digit()).next()?.parse().ok()
    });
    Power { mains: !out.contains("'Battery Power'"), charge }
}

#[cfg(test)]
mod tests {
    use super::*;
    use na_protocol::{RemoteDevice, Session};
    use serde_json::json;

    const MAINS: Power = Power { mains: true, charge: Some(5) };
    const FULL: Power = Power { mains: false, charge: Some(20) };
    const LOW: Power = Power { mains: false, charge: Some(19) };

    fn state(agents: &[(&str, Millis)]) -> State {
        let mut s = State::default();
        for (i, (status, since)) in agents.iter().enumerate() {
            let x = json!({ "id": format!("s{i}"), "workspace_id": "w", "profile_id": "claude", "title": "a", "cwd": "/", "status": status,
                "status_since": since, "started_at": 0, "busy_ms": 0, "cols": 80, "rows": 24, "alive": true, "status_source": "hooks" });
            let x: Session = serde_json::from_value(x).unwrap();
            s.sessions.insert(x.id.clone(), x);
        }
        s.remote.status = RemoteStatus::Online;
        s.remote.devices = [("mac", "macos", true), ("other", "windows", false), ("phone", "ios", false)]
            .map(|(id, platform, this)| RemoteDevice {
                id: id.into(),
                name: id.into(),
                platform: platform.into(),
                online: false,
                last_seen: 0,
                this,
            })
            .into();
        s
    }

    #[test]
    fn a_question_keeps_it_awake_for_two_hours_and_not_on_a_low_battery() {
        let s = state(&[("waiting", 1000)]);
        let at = |now| Need::of(&s, now);
        for (power, want) in [(MAINS, true), (FULL, true), (LOW, false), (Power { mains: false, charge: None }, true)] {
            assert_eq!(at(2000).stay(|| power), want, "{power:?}");
        }
        assert!(at(1000 + WAIT_LIMIT - 1).stay(|| MAINS));
        assert!(!at(1000 + WAIT_LIMIT).stay(|| MAINS));
        // A second one that asked later has its own two hours.
        let s = state(&[("waiting", 1000), ("waiting", 5000)]);
        assert!(Need::of(&s, 1000 + WAIT_LIMIT).stay(|| MAINS));
        // One that works is finished with its task, battery or not, as before.
        let s = state(&[("waiting", 1000), ("working", 1000)]);
        assert!(Need::of(&s, 1000 + WAIT_LIMIT).stay(|| LOW));
        assert!(!Need::of(&state(&[("done", 0), ("idle", 0)]), 10).stay(|| MAINS));
    }

    #[test]
    fn the_settings_are_kept() {
        let mut s = state(&[("waiting", 0)]);
        s.settings.keep_awake = KeepAwake::WhileWorkingOnPower;
        assert!(Need::of(&s, 1).stay(|| MAINS) && !Need::of(&s, 1).stay(|| FULL));
        s.settings.keep_awake = KeepAwake::Off;
        assert!(!Need::of(&s, 1).stay(|| MAINS));
        s.settings.keep_awake = KeepAwake::WhileWorking;
        s.settings.awake_waiting = false;
        assert!(!Need::of(&s, 1).stay(|| MAINS));
        // Settings from before: on.
        let mut old = serde_json::to_value(&s.settings).unwrap();
        old.as_object_mut().unwrap().remove("awake_waiting");
        assert!(serde_json::from_value::<na_protocol::Settings>(old).unwrap().awake_waiting);
    }

    #[test]
    fn without_a_phone_that_could_answer_it_sleeps() {
        let waits = |f: fn(&mut State)| {
            let mut s = state(&[("waiting", 0)]);
            f(&mut s);
            Need::of(&s, 1).stay(|| MAINS)
        };
        assert!(waits(|s| s.remote.status = RemoteStatus::Offline));
        assert!(!waits(|s| s.remote.status = RemoteStatus::SignedOut));
        assert!(!waits(|s| s.remote.status = RemoteStatus::Off));
        assert!(!waits(|s| s.remote.paused = true));
        assert!(!waits(|s| s.remote.devices.retain(|d| d.id != "phone")));
    }

    #[test]
    fn pmset_is_read() {
        let on = |src: &str, line: &str| pmset(&format!("Now drawing from '{src}'\n{line}\n"));
        let battery = " -InternalBattery-0 (id=21823587)\t63%; discharging; 4:12 remaining present: true";
        assert_eq!(on("Battery Power", battery), Power { mains: false, charge: Some(63) });
        assert_eq!(on("AC Power", &battery.replace("63", "100")), Power { mains: true, charge: Some(100) });
        assert_eq!(on("AC Power", ""), Power { mains: true, charge: None });
    }

    #[test]
    fn power_source_is_readable() {
        // Only checks that asking does not panic; the answer depends on the machine.
        let _ = power();
    }
}
