//! Menu bar / tray icon: shows how many agents need you, opens the window, and quits either just
//! the app (agents keep running) or everything; with remote access set up it also holds the
//! emergency "Disconnect remote". Closing the window keeps the app here, so the
//! dictation shortcut and the wake word keep working.

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

use crate::daemon;

const ID: &str = "main";

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app, "No agents running", None)?;
    TrayIconBuilder::with_id(ID)
        .icon(icon(app))
        .icon_as_template(true)
        .tooltip(crate::test_instance::name())
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            // The window's script (alive while hidden) knows the current state and asks the daemon.
            "remote" => {
                let _ = app.emit("tray-remote", ());
            }
            "quit" => {
                daemon::keep_service_on_exit();
                app.exit(0);
            }
            "quit-all" => {
                if let Err(e) = daemon::stop() {
                    tracing::warn!("stopping the service: {e:#}");
                }
                daemon::keep_service_on_exit(); // stopped already
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // Windows/Linux: a left click opens the window, the menu is on the right button.
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event
                && !cfg!(target_os = "macos")
            {
                show_main(tray.app_handle());
            }
        })
        .build(app)?;
    if let Some(tray) = app.tray_by_id(ID) {
        set_badge(&tray, 0)?;
    }
    Ok(())
}

/// macOS colours the plain mark to fit the menu bar. Nobody does that on Windows and Linux, and black on a
/// dark taskbar is no icon at all: there it is the app's own, on its tile.
fn icon(app: &AppHandle) -> Image<'static> {
    let own = if cfg!(target_os = "macos") { None } else { app.default_window_icon() };
    own.map_or_else(|| mark(36), |i| Image::new_owned(i.rgba().to_vec(), i.width(), i.height()))
}

fn build_menu(app: &AppHandle, status: &str, remote: Option<bool>) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "status", status, false, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "open", format!("Open {}", crate::test_instance::name()), true, None::<&str>)?,
        ],
    )?;
    if let Some(on) = remote {
        menu.append(&MenuItem::with_id(app, "remote", if on { "Disconnect remote" } else { "Reconnect remote" }, true, None::<&str>)?)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", "Quit (agents keep running)", true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "quit-all", "Quit and stop all agents", true, None::<&str>)?)?;
    Ok(menu)
}

/// Called by the UI whenever agent states change.
pub fn update(app: &AppHandle, running: u32, working: u32, waiting: u32, remote: Option<bool>) -> tauri::Result<()> {
    let Some(tray) = app.tray_by_id(ID) else { return Ok(()) };
    let status = match (running, working, waiting) {
        (0, ..) => "No agents running".to_string(),
        (n, 0, 0) => format!("{} running", agents(n)),
        (n, w, 0) => format!("{} · {w} working", agents(n)),
        (n, _, q) => format!("{} · {q} need{} you", agents(n), if q == 1 { "s" } else { "" }),
    };
    tray.set_menu(Some(build_menu(app, &status, remote)?))?;
    tray.set_tooltip(Some(format!("{} — {status}", crate::test_instance::name())))?;
    set_badge(&tray, waiting)?;
    Ok(())
}

fn agents(n: u32) -> String {
    if n == 1 { "1 agent".into() } else { format!("{n} agents") }
}

/// macOS shows the count of agents waiting for input next to the icon; a test app also "TEST", so
/// nobody picks "Quit and stop all agents" on the wrong icon.
fn set_badge(tray: &TrayIcon, waiting: u32) -> tauri::Result<()> {
    if cfg!(target_os = "macos") {
        tray.set_title(badge(crate::test_instance::active(), waiting))?;
    }
    Ok(())
}

fn badge(test: bool, waiting: u32) -> Option<String> {
    match (test, waiting) {
        (false, 0) => None,
        (false, n) => Some(n.to_string()),
        (true, 0) => Some("TEST".into()),
        (true, n) => Some(format!("TEST {n}")),
    }
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// The NeuralAgent mark (logo system "Impuls", `packages/ui/ui/lib/neuralmarke.ts`, its drawing
/// for small sizes) in black on transparent, `size` pixels square, with soft edges: a template
/// image, so there is no tile and no blue. The line ends a little before the dot here, because in
/// one colour the two would run together.
fn mark(size: u32) -> Image<'static> {
    // Start, end and radius of each stroke on the logo's 48-unit grid; the dot has no length.
    const STROKES: [((f32, f32), (f32, f32), f32); 4] =
        [((10., 14.), (19., 23.), 1.75), ((19., 23.), (10., 32.), 1.75), ((18., 32.), (30.5, 32.), 1.75), ((39., 32.), (39., 32.), 4.4)];
    // The square of the grid that is shown: the mark without the air its tile has around it.
    const LEFT: f32 = 6.5;
    const TOP: f32 = 4.5;
    const SIDE: f32 = 38.;
    let scale = size as f32 / SIDE;
    let mut rgba = vec![0u8; (size * size * 4) as usize];
    for py in 0..size {
        for px in 0..size {
            // 4×4 supersampling for the edges.
            let mut hits = 0;
            for sy in 0..4 {
                for sx in 0..4 {
                    let x = LEFT + (px as f32 + (sx as f32 + 0.5) / 4.0) / scale;
                    let y = TOP + (py as f32 + (sy as f32 + 0.5) / 4.0) / scale;
                    if STROKES.iter().any(|&(a, b, r)| near(x, y, a, b, r)) {
                        hits += 1;
                    }
                }
            }
            let i = ((py * size + px) * 4) as usize;
            rgba[i + 3] = (hits * 255 / 16) as u8;
        }
    }
    Image::new_owned(rgba, size, size)
}

/// Whether the point lies within `r` of the line from `a` to `b` (round ends).
fn near(x: f32, y: f32, a: (f32, f32), b: (f32, f32), r: f32) -> bool {
    let (vx, vy) = (b.0 - a.0, b.1 - a.1);
    let len = vx * vx + vy * vy;
    let t = if len > 0. { (((x - a.0) * vx + (y - a.1) * vy) / len).clamp(0., 1.) } else { 0. };
    (x - a.0 - t * vx).powi(2) + (y - a.1 - t * vy).powi(2) <= r * r
}
