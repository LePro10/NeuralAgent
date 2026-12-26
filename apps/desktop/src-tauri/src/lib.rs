mod autostart;
mod daemon;
mod dictations;
mod duck;
// Eyes and hands for tests: never in a release build (the module is not even compiled).
#[cfg(all(debug_assertions, target_os = "macos"))]
mod eyes;
mod glass;
mod hud;
mod mic;
mod models;
mod permissions;
mod preview;
mod quit;
mod service;
mod system;
mod test_instance;
mod tray;
mod update;
mod voice;

use std::sync::Arc;

use serde::Serialize;
use tauri::{Manager, State};
use voice::{Voice, VoiceConfig, VoiceStatus};

#[derive(Serialize)]
struct Connection {
    url: String,
    version: String,
}

/// Where the UI connects. Starts the service if it is not running.
#[tauri::command]
async fn daemon_connect() -> Result<Connection, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let info = daemon::ensure().map_err(|e| format!("{e:#}"))?;
        Ok(Connection { url: format!("ws://127.0.0.1:{}/ws?token={}", info.port, info.token), version: info.version })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// After an app update the service still runs the old version (agents keep running). Once
/// nothing runs any more the UI calls this: the old service stops and this version's starts.
#[tauri::command]
async fn daemon_upgrade() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let info = daemon::ensure().map_err(|e| format!("{e:#}"))?;
        if info.version == env!("CARGO_PKG_VERSION") {
            return Ok(info.version);
        }
        tracing::info!(from = %info.version, to = env!("CARGO_PKG_VERSION"), "upgrading the service");
        daemon::restart_newest().map_err(|e| format!("{e:#}"))?;
        daemon::wait_gone(&info);
        daemon::ensure().map(|i| i.version).map_err(|e| format!("{e:#}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn daemon_stop() -> Result<(), String> {
    daemon::stop().map_err(|e| format!("{e:#}"))
}

/// The UI reports agent counts so the menu bar icon can show them.
#[tauri::command]
fn tray_update(app: tauri::AppHandle, running: u32, working: u32, waiting: u32, remote: Option<bool>) -> Result<(), String> {
    quit::agents(working, waiting);
    tray::update(&app, running, working, waiting, remote).map_err(|e| e.to_string())
}

/// The answer to "Quit and stop 3 agents?" (quit.rs).
#[tauri::command]
fn quit_answer(app: tauri::AppHandle, what: String) {
    quit::answer(&app, &what);
}

#[tauri::command]
fn voice_status(voice: State<'_, Arc<Voice>>) -> VoiceStatus {
    voice.status()
}

#[tauri::command]
fn voice_set(voice: State<'_, Arc<Voice>>, config: VoiceConfig) -> Result<(), String> {
    voice.set_config(config).map_err(|e| format!("{e:#}"))
}

#[tauri::command]
fn voice_download(voice: State<'_, Arc<Voice>>, id: String) -> Result<(), String> {
    voice.download(&id).map_err(|e| format!("{e:#}"))
}

/// The audio since "Hey Neural" for the call it started (16 kHz PCM16, base64), once.
#[tauri::command]
fn voice_preroll(voice: State<'_, Arc<Voice>>) -> Option<String> {
    voice.take_preroll()
}

/// The last dictations, newest first (D85).
#[tauri::command]
fn voice_history(voice: State<'_, Arc<Voice>>) -> Vec<dictations::Dictation> {
    voice.dictations.list()
}

#[tauri::command]
fn voice_history_delete(voice: State<'_, Arc<Voice>>, id: String) -> Result<(), String> {
    voice.dictations.delete(&id).map_err(|e| format!("{e:#}"))
}

#[tauri::command]
fn voice_history_clear(voice: State<'_, Arc<Voice>>) -> Result<(), String> {
    voice.dictations.clear().map_err(|e| format!("{e:#}"))
}

/// Records "Hey Neural" once (up to 4 s) and teaches the wake word this pronunciation.
#[tauri::command]
async fn voice_learn(voice: State<'_, Arc<Voice>>) -> Result<String, String> {
    let voice = voice.inner().clone();
    tauri::async_runtime::spawn_blocking(move || voice.learn().map_err(|e| format!("{e:#}"))).await.map_err(|e| e.to_string())?
}

/// One clipboard for the app's lifetime: on Linux (X11) the text we copied is served by our own
/// process and would vanish with a short-lived handle.
fn with_clipboard<T>(f: impl FnOnce(&mut arboard::Clipboard) -> Result<T, arboard::Error>) -> Result<T, String> {
    static CLIP: std::sync::Mutex<Option<arboard::Clipboard>> = std::sync::Mutex::new(None);
    let mut slot = CLIP.lock().map_err(|e| e.to_string())?;
    if slot.is_none() {
        *slot = Some(arboard::Clipboard::new().map_err(|e| e.to_string())?);
    }
    f(slot.as_mut().expect("set above")).map_err(|e| e.to_string())
}

/// Puts text on the system clipboard. The page's own Clipboard API needs a click first, which
/// text copied by a program in a terminal (OSC 52) never has.
#[tauri::command]
fn clipboard_write_text(text: String) -> Result<(), String> {
    with_clipboard(|c| c.set_text(text))
}

/// The text on the system clipboard (the page's readText would make WebKit ask with a bubble).
#[tauri::command]
fn clipboard_text() -> Option<String> {
    with_clipboard(|c| c.get_text()).ok()
}

/// The image on the system clipboard (a screenshot), PNG as base64, or None. WebViews do not always
/// hand screenshots to the page on paste.
#[tauri::command]
fn clipboard_image() -> Option<String> {
    let img = arboard::Clipboard::new().ok()?.get_image().ok()?;
    let mut out = Vec::new();
    {
        let mut enc = png::Encoder::new(&mut out, img.width as u32, img.height as u32);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        enc.write_header().ok()?.write_image_data(&img.bytes).ok()?;
    }
    use base64::Engine;
    Some(base64::engine::general_purpose::STANDARD.encode(out))
}

/// The app's own light or dark (Settings > Appearance), kept for the next start: the window has its colour before
/// the page can say anything.
const APPEARANCE: &str = "appearance";

#[tauri::command]
fn appearance_set(appearance: String) {
    if let Ok(dir) = daemon::data_dir() {
        let _ = std::fs::write(dir.join(APPEARANCE), appearance);
    }
}

/// Whether the window starts light: as chosen in the app, else as the system is.
fn starts_light(chosen: Option<&str>, system: tauri::Theme) -> bool {
    match chosen.map(str::trim) {
        Some("light") => true,
        Some("dark") => false,
        _ => system == tauri::Theme::Light,
    }
}

/// Dev builds: the webview's console errors end up in the terminal running `tauri dev`.
#[tauri::command]
fn dev_log(level: String, message: String) {
    if cfg!(debug_assertions) {
        eprintln!("[webview {level}] {message}");
    }
}

/// Is this an instance the test harness drives (`eyes`)? Release builds have no harness.
fn eyes_on(identifier: &str) -> bool {
    #[cfg(all(debug_assertions, target_os = "macos"))]
    return eyes::init(identifier);
    #[cfg(not(all(debug_assertions, target_os = "macos")))]
    {
        let _ = identifier;
        false
    }
}

/// The app's own log (updates, voice, tray) goes to `<data>/logs/app.log`, next to the service's.
fn init_logging() {
    let filter = tracing_subscriber::EnvFilter::try_from_env("NEURALAGENT_LOG").unwrap_or_else(|_| "info".into());
    let Ok(dir) = daemon::data_dir().map(|d| d.join("logs")) else { return };
    let _ = std::fs::create_dir_all(&dir);
    let log = dir.join("app.log");
    if std::fs::metadata(&log).map(|m| m.len() > 5 << 20).unwrap_or(false) {
        let _ = std::fs::rename(&log, log.with_extension("old.log"));
    }
    if let Ok(file) = std::fs::OpenOptions::new().create(true).append(true).open(&log) {
        let _ = tracing_subscriber::fmt().with_env_filter(filter).with_ansi(false).with_writer(std::sync::Mutex::new(file)).try_init();
    }
}

/// This build's config (identifier, windows, frontend). One expansion for the window and the host.
fn context() -> tauri::Context<tauri::Wry> {
    tauri::generate_context!()
}

/// `neuralagent --service …` runs the host without a window (service.rs); returns its exit code.
pub fn run_service(args: &[String]) -> i32 {
    test_instance::init(&context().config().identifier);
    if let Err(e) = test_instance::check_start() {
        eprintln!("NeuralAgent test app: {e}");
        return 2;
    }
    service::main(args)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut context = context();
    // A test app (another identifier) never runs on the installed app's data: before anything
    // reads or writes it, logging included (test_instance.rs).
    test_instance::init(&context.config().identifier);
    if let Err(e) = test_instance::check_start() {
        test_instance::refuse(&e);
        std::process::exit(2);
    }
    init_logging();
    // An eyes instance runs several at once, never takes the focus and has no menu bar icon,
    // notifications or listening pill of its own.
    let eyes = eyes_on(&context.config().identifier);
    #[cfg(all(debug_assertions, target_os = "macos"))]
    if eyes {
        eyes::configure(context.config_mut());
        eyes::dist(&mut context);
    }
    let mut builder = tauri::Builder::default();
    if !eyes {
        builder = builder
            // One app window per user: a second start (Start menu, desktop file, Dock while an
            // update relaunches) shows the running window instead of opening another app.
            .plugin(tauri_plugin_single_instance::init(|app, _, _| tray::show_main(app)))
            .plugin(tauri_plugin_notification::init());
    }
    #[cfg(target_os = "macos")]
    {
        builder = builder.activate_ignoring_other_apps(!eyes);
        builder = builder.menu(quit::menu).on_menu_event(|app, event| quit::on_menu(app, event.id().as_ref()));
    }
    #[cfg(all(debug_assertions, target_os = "macos"))]
    {
        builder = builder.plugin(eyes::plugin());
    }
    let mut app = builder
        .plugin(tauri_plugin_opener::init())
        .plugin(glass::plugin())
        .plugin(preview::plugin())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().with_handler(|app, _, event| voice::on_shortcut(app, event.state)).build())
        .setup(move |app| {
            #[cfg(all(debug_assertions, target_os = "macos"))]
            if eyes {
                eyes::open(app)?;
            }
            // Launch: before the page paints, the window shows its own colour. The config's is the
            // dark launch screen's (Fluid Goo's window colour, `--fg-window`: #0e0e10 / #f5f5f7);
            // in light mode use the light one.
            let chosen = daemon::data_dir().ok().and_then(|d| std::fs::read_to_string(d.join(APPEARANCE)).ok());
            if let Some(w) = app.get_webview_window("main")
                && starts_light(chosen.as_deref(), w.theme().unwrap_or(tauri::Theme::Dark))
            {
                let _ = w.set_background_color(Some(tauri::window::Color(0xf5, 0xf5, 0xf7, 0xff)));
            }
            // Update tests: install a waiting update right away, without the UI.
            if std::env::var("NEURALAGENT_UPDATE_NOW").as_deref() == Ok("1") && !test_instance::active() {
                let handle = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = update::update_install(handle).await {
                        tracing::warn!("update now: {e}");
                    }
                });
            }
            let data = daemon::data_dir()?;
            if test_instance::active() {
                test_instance::write_marker(&data);
            }
            // Before voice: it puts back volumes a crashed run left lowered, then takes reports.
            app.manage(duck::Ducking::start(&data));
            let voice = Voice::new(app.handle().clone(), data);
            app.manage(voice.clone());
            #[cfg(all(debug_assertions, target_os = "macos"))]
            if eyes {
                eyes::start(app.handle(), &daemon::data_dir()?)?;
                return Ok(());
            }
            if let Err(e) = hud::create(app.handle()) {
                tracing::warn!("listening pill: {e}");
            }
            voice.apply();
            if let Err(e) = tray::create(app.handle()) {
                tracing::warn!("menu bar icon: {e}");
            }
            system::self_check(app.handle());
            Ok(())
        })
        // Closing the window keeps NeuralAgent in the menu bar (dictation and wake word stay on).
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
            {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            daemon_connect,
            daemon_stop,
            daemon_upgrade,
            update::update_check,
            update::update_install,
            update::update_server,
            dev_log,
            appearance_set,
            clipboard_image,
            clipboard_write_text,
            clipboard_text,
            tray_update,
            quit_answer,
            voice_status,
            voice_set,
            voice_download,
            voice_learn,
            voice_preroll,
            voice_history,
            voice_history_delete,
            voice_history_clear,
            duck::duck_call,
            hud::hud_call,
            duck::duck_apps,
            duck::duck_allow_apps,
            system::system_status,
            system::system_request,
            system::system_open,
            system::system_repair,
            system::system_autostart
        ])
        .build(context)
        .expect("error while starting NeuralAgent");
    // No Dock icon, so a start never brings it forward.
    #[cfg(target_os = "macos")]
    if eyes {
        app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    }
    app.run(move |app, event| {
        if let tauri::RunEvent::Exit = event {
            // Quitting never leaves other apps' audio lowered.
            if let Some(d) = app.try_state::<duck::Ducking>() {
                d.shutdown();
            }
            // macOS: Quit from the Dock / Cmd+Q stops the service too (daemon::on_app_exit).
            // (An eyes instance leaves its service to the script that started it.)
            if !eyes {
                daemon::on_app_exit();
            }
        }
        // macOS: clicking the Dock icon brings the hidden window back.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen { .. } = event {
            tray::show_main(app);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_starts_in_the_apps_own_light_or_dark() {
        use tauri::Theme::{Dark, Light};
        assert!(starts_light(Some("light"), Dark));
        assert!(!starts_light(Some("dark"), Light));
        assert!(starts_light(Some("system\n"), Light));
        assert!(!starts_light(None, Dark));
    }
}
