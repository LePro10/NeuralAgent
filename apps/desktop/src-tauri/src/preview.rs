//! The preview pane's page (packages/app `BrowserPane.tsx`) is a frame of another origin: the app
//! cannot see where a link in it leads, and keys pressed in it never reach the app. This little
//! script runs in that frame and says both to the window around it, in fixed small messages
//! (packages/app `lib/previewBridge.ts` reads them). It gives the page nothing it did not have.

use tauri::plugin::TauriPlugin;
use tauri::{Runtime, plugin};

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    plugin::Builder::new("preview").js_init_script_on_all_frames(include_str!("preview.js")).build()
}
