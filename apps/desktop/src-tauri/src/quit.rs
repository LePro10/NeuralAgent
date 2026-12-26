//! macOS: Cmd+Q and "Quit" in the app's menu stop every agent (D93), and Cmd+Q lies next to Cmd+W.
//! While agents work or wait the window asks first (`QuitDialog.tsx`); with none of them it answers
//! "stop" at once and the app quits as ever. The page is always asked, never what it said earlier: a
//! page that died with nobody at work would else let a phone's new agent be stopped without a word.
//!
//! Only this menu entry asks. A quit that comes from outside (logout, restart, shutdown, "Quit" in the
//! Dock) reaches the app as one and the same system event and goes through without a word: nothing
//! here can hold up a computer that shuts down. The menu bar icon's entries say what they do and do
//! not ask either. On Windows and Linux the agents go on when the app quits: nothing to ask there.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use tauri::menu::{Menu, MenuItem, MenuItemKind};
use tauri::{AppHandle, Emitter, Manager};

use crate::{daemon, tray};

const ID: &str = "quit-ask";
/// The page has this long to say that it heard the question.
const PATIENCE: Duration = Duration::from_secs(3);

/// Questions put to the page, and the last one it heard.
static ASKED: AtomicU64 = AtomicU64::new(0);
static HEARD: AtomicU64 = AtomicU64::new(0);

/// Tauri's own menu, with our entry in place of the system's Quit (that one cannot be asked).
pub fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(own)) = menu.items()?.first()
        && let Some(last @ MenuItemKind::Predefined(quit)) = own.items()?.last()
        && quit.text()?.contains("Quit")
    {
        own.remove(last)?;
        own.append(&MenuItem::with_id(app, ID, format!("Quit {}", crate::test_instance::name()), true, Some("CmdOrCtrl+Q"))?)?;
    }
    Ok(menu)
}

pub fn on_menu(app: &AppHandle, id: &str) {
    if id != ID {
        return;
    }
    if !daemon::quit_stops_agents() {
        return app.exit(0);
    }
    let n = ASKED.fetch_add(1, Ordering::SeqCst) + 1;
    let _ = app.emit("quit-asked", ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(PATIENCE);
        if HEARD.load(Ordering::SeqCst) < n {
            // The page hangs: the app quits as it was told to, and no agent pays for it.
            tracing::warn!("quit: the window did not answer; the agents keep running");
            leave(&app, true);
        }
    });
}

/// What the page says to the question: `asked` (it shows it), `stop` or `keep` (the agents).
pub fn answer(app: &AppHandle, what: &str) {
    HEARD.store(ASKED.load(Ordering::SeqCst), Ordering::SeqCst);
    match what {
        "stop" => leave(app, false),
        "keep" => leave(app, true),
        // Closed to the menu bar or in the Dock: the question has to be seen.
        _ => {
            if app.get_webview_window("main").is_some_and(|w| !w.is_visible().unwrap_or(true) || w.is_minimized().unwrap_or(false)) {
                tray::show_main(app);
            }
        }
    }
}

fn leave(app: &AppHandle, keep: bool) {
    if keep {
        daemon::keep_service_on_exit();
    }
    app.exit(0);
}
