//! Who drove each agent's current turn (R24): the remote device (phone, browser) that last
//! started it, sent it a prompt or answered it, or this computer itself. `Event::Attention`
//! carries it as `by`, so the relay wakes a phone only for the agents that phone drove (each
//! phone chooses in Settings → Notifications), and the phone's own in-app alerts do the same.
use na_protocol::{ClientInfo, CvAction, Id, Request};
use parking_lot::Mutex;
use std::collections::HashMap;

/// What a request does to an agent's driver.
#[derive(Debug, PartialEq)]
pub enum Drive {
    /// Drives this agent: whoever sent it is now its driver.
    Session(Id),
    /// Starts an agent: its id comes with the answer.
    Started,
    /// The agent is gone: forget it.
    Closed(Id),
    /// Looking, resizing, settings: no change.
    None,
}

/// Prompts, answers, Enter typed in its terminal, starting and restarting drive an agent.
/// Looking at it (attach, history, seen), resizing, keys without Enter and switching mode or
/// model do not: they say nothing about where the next "finished" should go.
pub fn drive_of(req: &Request) -> Drive {
    match req {
        Request::SessionStart(_) => Drive::Started,
        Request::SessionPrompt { id, .. } | Request::SessionRestart { id } => Drive::Session(id.clone()),
        Request::TermWrite { sid, data, .. } if data.contains('\r') => Drive::Session(sid.clone()),
        Request::CvAction {
            sid,
            action:
                CvAction::Answer { .. }
                | CvAction::AnswerQuestion { .. }
                | CvAction::SendQueuedNow
                | CvAction::Shell { .. }
                | CvAction::Rewind { .. },
        } => Drive::Session(sid.clone()),
        Request::SessionClose { id } => Drive::Closed(id.clone()),
        _ => Drive::None,
    }
}

/// Session id → the device that drove its current turn (`None`: this computer).
#[derive(Default)]
pub struct Drivers(Mutex<HashMap<Id, Option<String>>>);

impl Drivers {
    /// Records what a successful request did. `answer`: its result (`SessionStart` → the session).
    pub fn note(&self, client: &ClientInfo, drive: Drive, answer: &serde_json::Value) {
        let by = client.device_id.clone();
        match drive {
            Drive::Session(id) => {
                self.0.lock().insert(id, by);
            }
            Drive::Started => {
                if let Some(id) = answer["id"].as_str() {
                    self.0.lock().insert(id.to_string(), by);
                }
            }
            Drive::Closed(id) => {
                self.0.lock().remove(&id);
            }
            Drive::None => {}
        }
    }

    /// The device that drove `sid`'s current turn; `None` for this computer or an unknown agent.
    pub fn by(&self, sid: &str) -> Option<String> {
        self.0.lock().get(sid).cloned().flatten()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use na_protocol::ClientKind;
    use serde_json::json;

    fn client(device: Option<&str>) -> ClientInfo {
        let kind = if device.is_some() { ClientKind::Android } else { ClientKind::Desktop };
        ClientInfo { kind, name: "t".into(), device_id: device.map(str::to_string) }
    }

    #[test]
    fn what_drives_an_agent() {
        let s = || "s1".to_string();
        assert_eq!(drive_of(&Request::SessionPrompt { id: s(), text: "hi".into() }), Drive::Session(s()));
        assert_eq!(drive_of(&Request::SessionRestart { id: s() }), Drive::Session(s()));
        assert_eq!(drive_of(&Request::TermWrite { sid: s(), data: "yes\r".into(), typist: None, n: None }), Drive::Session(s()));
        assert_eq!(drive_of(&Request::TermWrite { sid: s(), data: "ye".into(), typist: None, n: None }), Drive::None);
        let answer = CvAction::Answer { n: "1".into(), nav: None, text: None, prompt_id: None };
        assert_eq!(drive_of(&Request::CvAction { sid: s(), action: answer }), Drive::Session(s()));
        assert_eq!(drive_of(&Request::CvAction { sid: s(), action: CvAction::Interrupt { prompt_id: None } }), Drive::None);
        assert_eq!(drive_of(&Request::SessionSeen { id: s() }), Drive::None);
        assert_eq!(drive_of(&Request::SessionClose { id: s() }), Drive::Closed(s()));
    }

    #[test]
    fn the_last_driver_wins() {
        let d = Drivers::default();
        let none = json!(null);
        d.note(&client(None), Drive::Started, &json!({ "id": "s1" }));
        assert_eq!(d.by("s1"), None);
        d.note(&client(Some("phone")), Drive::Session("s1".into()), &none);
        assert_eq!(d.by("s1").as_deref(), Some("phone"));
        // The owner went back to the desk and answered there.
        d.note(&client(None), Drive::Session("s1".into()), &none);
        assert_eq!(d.by("s1"), None);
        d.note(&client(Some("phone")), Drive::Started, &json!({ "id": "s2" }));
        assert_eq!(d.by("s2").as_deref(), Some("phone"));
        d.note(&client(Some("phone")), Drive::Closed("s2".into()), &none);
        assert_eq!(d.by("s2"), None);
        assert_eq!(d.by("unknown"), None);
    }
}
