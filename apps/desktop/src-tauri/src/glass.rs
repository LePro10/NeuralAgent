//! Real glass on the Mac: WebKit draws Apple's own Liquid Glass inside a page
//! (`-apple-visual-effect`, macOS 26 and later), but only when the web view's private preference
//! `useSystemAppearance` is on. Fluid Goo finds it by itself (`CSS.supports`) and keeps its painted
//! glass without it. A macOS that does not know the preference is left as it is, and so are Windows
//! and Linux. `NEURALAGENT_GLASS=0` leaves it off (to compare, or if a macOS update breaks it).

use tauri::Wry;
use tauri::plugin::TauriPlugin;

/// Turns it on for every window's web view, right after it is made and before its page paints.
pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("glass")
        .on_webview_ready(|webview| {
            #[cfg(target_os = "macos")]
            if std::env::var("NEURALAGENT_GLASS").as_deref() != Ok("0")
                && let Err(e) = webview.with_webview(|w| mac::system_appearance(w.inner()))
            {
                tracing::warn!("real glass: {e}");
            }
            #[cfg(not(target_os = "macos"))]
            let _ = webview;
        })
        .build()
}

#[cfg(target_os = "macos")]
mod mac {
    use std::ffi::c_void;

    use objc2::runtime::AnyObject;
    use objc2::{msg_send, sel};

    pub fn system_appearance(view: *mut c_void) {
        let view = view.cast::<AnyObject>();
        if view.is_null() {
            return;
        }
        // SAFETY: Tauri hands out the window's live WKWebView, on the main thread. `configuration`
        // and `preferences` are public and never nil; the private setter takes a BOOL and is only
        // called when this WebKit has it.
        let known = unsafe {
            let config: *mut AnyObject = msg_send![view, configuration];
            let prefs: *mut AnyObject = msg_send![config, preferences];
            let known: bool = msg_send![prefs, respondsToSelector: sel!(_setUseSystemAppearance:)];
            if known {
                let _: () = msg_send![prefs, _setUseSystemAppearance: true];
            }
            known
        };
        tracing::info!("real glass: {}", if known { "on" } else { "not on this macOS" });
    }
}
