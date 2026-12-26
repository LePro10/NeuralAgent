//! Apple's own Liquid Glass inside the page (`-apple-visual-effect`, macOS 26 and later), which
//! WebKit draws only when the web view's private preference `useSystemAppearance` is on. **Off by
//! default** (D112): in the real app the sidebar's glass came out broken (a light grey strip along
//! its left and top edge), and WebKit gives a page no way to see or repair that. Without it Fluid
//! Goo paints its own glass, the same on every system. `NEURALAGENT_GLASS=1` turns it on (to try a
//! new macOS or WebKit).

use tauri::Wry;
use tauri::plugin::TauriPlugin;

/// Is the system's glass asked for? Only by an explicit `NEURALAGENT_GLASS=1`.
pub fn wanted(flag: Option<&str>) -> bool {
    flag == Some("1")
}

/// When asked for: turns it on for every window's web view, right after it is made and before its
/// page paints.
pub fn plugin() -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new("glass")
        .on_webview_ready(|webview| {
            #[cfg(target_os = "macos")]
            if wanted(std::env::var("NEURALAGENT_GLASS").ok().as_deref())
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

#[cfg(test)]
mod tests {
    #[test]
    fn the_systems_glass_is_off_unless_asked_for() {
        assert!(!super::wanted(None));
        assert!(!super::wanted(Some("0")));
        assert!(!super::wanted(Some("")));
        assert!(super::wanted(Some("1")));
    }
}
