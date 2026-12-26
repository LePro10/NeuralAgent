//! The AppKit and CoreGraphics side of the harness. Only the own process and its own window: the
//! picture of it needs no Screen Recording permission, and events are sent to the view directly.

use std::ffi::{CStr, c_void};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicI64, Ordering};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use block2::RcBlock;
use objc2::encode::{Encoding, RefEncode};
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::{class, msg_send, sel};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use serde_json::{Value, json};

use super::Target;

type Id = *mut AnyObject;

#[repr(C)]
pub struct CGImage(c_void);
#[repr(C)]
pub struct CGEvent {
    _p: [u8; 0],
}
// SAFETY: opaque CoreGraphics type, only ever used behind a pointer.
unsafe impl RefEncode for CGEvent {
    const ENCODING_REF: Encoding = Encoding::Pointer(&Encoding::Struct("__CGEvent", &[]));
}
type CaptureFn = unsafe extern "C" fn(NSRect, u32, u32, u32) -> *mut CGImage;

#[link(name = "CoreGraphics", kind = "framework")]
unsafe extern "C" {
    fn CGImageGetWidth(i: *mut CGImage) -> usize;
    fn CGImageGetHeight(i: *mut CGImage) -> usize;
    fn CGImageCreateWithImageInRect(i: *mut CGImage, r: NSRect) -> *mut CGImage;
    fn CGImageRelease(i: *mut CGImage);
    fn CGColorSpaceCreateDeviceGray() -> *mut c_void;
    fn CGColorSpaceRelease(c: *mut c_void);
    fn CGBitmapContextCreate(data: *mut u8, w: usize, h: usize, bits: usize, row: usize, space: *mut c_void, info: u32) -> *mut c_void;
    fn CGContextDrawImage(c: *mut c_void, r: NSRect, i: *mut CGImage);
    fn CGContextRelease(c: *mut c_void);
    fn CGContextSetInterpolationQuality(c: *mut c_void, quality: i32);
    fn CGEventCreateScrollWheelEvent2(source: *const c_void, unit: u32, count: u32, a: i32, b: i32, c: i32) -> *mut CGEvent;
    fn CGEventSetIntegerValueField(e: *mut CGEvent, field: u32, value: i64);
    fn CGEventSetLocation(e: *mut CGEvent, p: NSPoint);
}
#[link(name = "CoreFoundation", kind = "framework")]
unsafe extern "C" {
    fn CFDataCreateMutable(alloc: *const c_void, capacity: isize) -> *mut c_void;
    fn CFDataGetBytePtr(d: *mut c_void) -> *const u8;
    fn CFDataGetLength(d: *mut c_void) -> isize;
    fn CFRelease(p: *const c_void);
}
#[link(name = "ImageIO", kind = "framework")]
unsafe extern "C" {
    fn CGImageDestinationCreateWithData(data: *mut c_void, uti: *const c_void, count: usize, options: *const c_void) -> *mut c_void;
    fn CGImageDestinationAddImage(d: *mut c_void, i: *mut CGImage, properties: *const c_void);
    fn CGImageDestinationFinalize(d: *mut c_void) -> bool;
}

/// `CGWindowListCreateImage` is gone from the SDK but still there at run time (macOS 27).
fn capture_fn() -> Result<CaptureFn> {
    // SAFETY: looks a symbol up in the process; the signature is the documented one.
    unsafe {
        let p = libc::dlsym(libc::RTLD_DEFAULT, c"CGWindowListCreateImage".as_ptr());
        if p.is_null() {
            bail!("CGWindowListCreateImage is gone from this macOS");
        }
        Ok(std::mem::transmute::<*mut c_void, CaptureFn>(p))
    }
}

/// Takes pictures of the own window, from any thread.
pub struct Shooter {
    f: CaptureFn,
    window: u32,
    /// Pixels per CSS pixel.
    scale: f64,
}

impl Shooter {
    pub fn new(t: &Target) -> Result<Shooter> {
        let (window, scale) = t.main(|w| w.number_and_scale())?;
        Ok(Shooter { f: capture_fn()?, window, scale })
    }

    pub fn take(&self, crop: Option<[f64; 4]>) -> Result<Shot> {
        // CGRectNull: the window's own bounds. 8: the option "including this window"; 1: no shadow.
        let null = NSRect::new(NSPoint::new(f64::INFINITY, f64::INFINITY), NSSize::new(0.0, 0.0));
        // SAFETY: a capture of our own window.
        let image = unsafe { (self.f)(null, 8, self.window, 1) };
        if image.is_null() {
            bail!("no picture of the window (is it minimised?)");
        }
        let Some([x, y, w, h]) = crop else { return Ok(Shot(image)) };
        let s = self.scale;
        let r = NSRect::new(NSPoint::new((x * s).floor(), (y * s).floor()), NSSize::new((w * s).ceil(), (h * s).ceil()));
        // SAFETY: a live image; the part is a new one.
        let part = unsafe { CGImageCreateWithImageInRect(image, r) };
        // SAFETY: ours.
        unsafe { CGImageRelease(image) };
        if part.is_null() {
            bail!("the crop lies outside the window");
        }
        Ok(Shot(part))
    }
}

pub struct Shot(*mut CGImage);
// SAFETY: a CGImage is immutable and may be used and released on any thread.
unsafe impl Send for Shot {}

impl Drop for Shot {
    fn drop(&mut self) {
        // SAFETY: owned by this value.
        unsafe { CGImageRelease(self.0) };
    }
}

pub struct Thumb {
    pub w: usize,
    pub h: usize,
    pub grey: Vec<u8>,
}

impl Shot {
    pub fn width(&self) -> usize {
        // SAFETY: a live image.
        unsafe { CGImageGetWidth(self.0) }
    }
    pub fn height(&self) -> usize {
        // SAFETY: a live image.
        unsafe { CGImageGetHeight(self.0) }
    }

    /// A quarter of the size, grey.
    pub fn thumb(&self) -> Thumb {
        let (w, h) = ((self.width() / 4).max(1), (self.height() / 4).max(1));
        let mut grey = vec![0u8; w * h];
        // SAFETY: the buffer is w*h bytes, one row of w bytes each; released below.
        unsafe {
            let space = CGColorSpaceCreateDeviceGray();
            let ctx = CGBitmapContextCreate(grey.as_mut_ptr(), w, h, 8, w, space, 0);
            if !ctx.is_null() {
                // None: the thumbnail is made on the capture thread.
                CGContextSetInterpolationQuality(ctx, 1);
                CGContextDrawImage(ctx, NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(w as f64, h as f64)), self.0);
                CGContextRelease(ctx);
            }
            CGColorSpaceRelease(space);
        }
        Thumb { w, h, grey }
    }

    pub fn write_png(&self, path: &Path) -> Result<()> {
        let uti = NSString::from_str("public.png");
        // SAFETY: CoreFoundation objects made and released here.
        let bytes = unsafe {
            let data = CFDataCreateMutable(std::ptr::null(), 0);
            let dest = CGImageDestinationCreateWithData(data, (&*uti as *const NSString).cast(), 1, std::ptr::null());
            if dest.is_null() {
                CFRelease(data);
                bail!("no PNG encoder");
            }
            CGImageDestinationAddImage(dest, self.0, std::ptr::null());
            let ok = CGImageDestinationFinalize(dest);
            let bytes = std::slice::from_raw_parts(CFDataGetBytePtr(data), CFDataGetLength(data) as usize).to_vec();
            CFRelease(dest);
            CFRelease(data);
            if !ok {
                bail!("PNG encoding failed");
            }
            bytes
        };
        std::fs::write(path, bytes).with_context(|| format!("writing {}", path.display()))
    }
}

#[derive(Clone, Copy)]
pub enum Mouse {
    Move,
    Down,
    Up,
    Drag,
}

#[derive(Clone, Copy)]
pub struct Scroll {
    pub dx: i32,
    pub dy: i32,
    /// 1 began, 2 changed, 4 ended, 0 none.
    pub phase: i64,
    /// 1 began, 2 continues, 3 ended, 0 none.
    pub momentum: i64,
}

impl Scroll {
    /// Only for the pointer to be there.
    pub fn moved() -> Scroll {
        Scroll { dx: 0, dy: 0, phase: -1, momentum: 0 }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Key {
    pub code: u16,
    pub chars: String,
    pub bare: String,
    pub flags: u64,
}

impl Key {
    pub fn literal(c: char) -> Key {
        Key { code: 0, chars: c.to_string(), bare: c.to_string(), flags: 0 }
    }
}

/// The virtual key code and characters of a key name ("a", "enter", "arrowleft", …) on a US layout.
pub fn key_code(name: &str, flags: u64) -> Option<Key> {
    const NAMED: &[(&str, u16, char)] = &[
        ("enter", 36, '\r'),
        ("return", 36, '\r'),
        ("tab", 48, '\t'),
        ("space", 49, ' '),
        (" ", 49, ' '),
        ("backspace", 51, '\u{7f}'),
        ("escape", 53, '\u{1b}'),
        ("esc", 53, '\u{1b}'),
        ("delete", 117, '\u{f728}'),
        ("arrowleft", 123, '\u{f702}'),
        ("arrowright", 124, '\u{f703}'),
        ("arrowdown", 125, '\u{f701}'),
        ("arrowup", 126, '\u{f700}'),
        ("home", 115, '\u{f729}'),
        ("end", 119, '\u{f72b}'),
        ("pageup", 116, '\u{f72c}'),
        ("pagedown", 121, '\u{f72d}'),
    ];
    const PLAIN: &str = "asdfghjklzxcvbnmqwertyuiop1234567890-=[];'\\,./`";
    const CODES: [u16; 47] = [
        0, 1, 2, 3, 5, 4, 38, 40, 37, 6, 7, 8, 9, 11, 45, 46, 12, 13, 14, 15, 17, 16, 32, 34, 31, 35, 18, 19, 20, 21, 23, 22, 26, 28, 25,
        29, 27, 24, 33, 30, 41, 39, 42, 43, 47, 44, 50,
    ];
    let lower = name.to_lowercase();
    let shift = flags & (1 << 17) != 0;
    if let Some(&(_, code, c)) = NAMED.iter().find(|n| n.0 == lower) {
        let c = if c == '\t' && shift { '\u{19}' } else { c };
        return Some(Key { code, chars: c.to_string(), bare: c.to_string(), flags });
    }
    let mut chars = name.chars();
    let (c, None) = (chars.next()?, chars.next()) else { return None };
    let at = PLAIN.find(c.to_ascii_lowercase())?;
    let flags = if c.is_ascii_uppercase() { flags | (1 << 17) } else { flags };
    let shown = if flags & (1 << 17) != 0 { c.to_ascii_uppercase() } else { c };
    Some(Key { code: CODES[at], chars: shown.to_string(), bare: shown.to_string(), flags })
}

/// The window and its web view, on the main thread.
#[derive(Clone, Copy)]
pub struct Views {
    view: Id,
    window: Id,
}
// SAFETY: made and used inside one closure on the main thread.
unsafe impl Send for Views {}

static EVENT: AtomicI64 = AtomicI64::new(1);

fn uptime() -> f64 {
    // SAFETY: public API.
    unsafe {
        let info: Id = msg_send![class!(NSProcessInfo), processInfo];
        msg_send![info, systemUptime]
    }
}

fn responds(o: Id, s: Sel) -> bool {
    // SAFETY: every NSObject answers this.
    unsafe { msg_send![o, respondsToSelector: s] }
}

unsafe extern "C-unwind" fn yes(_this: *mut AnyObject, _cmd: Sel) -> Bool {
    Bool::YES
}

/// Makes `name` of the object's class answer yes. Only in this process, only in an eyes instance.
fn always(o: Id, name: &CStr) {
    let sel = Sel::register(name);
    // SAFETY: replaces a no-argument BOOL getter with a function of that signature.
    unsafe {
        let class: *const AnyClass = msg_send![o, class];
        let imp: Imp = std::mem::transmute::<unsafe extern "C-unwind" fn(*mut AnyObject, Sel) -> Bool, Imp>(yes);
        objc2::ffi::class_replaceMethod(class.cast_mut(), sel, imp, c"B@:".as_ptr());
    }
}

unsafe extern "C-unwind" fn on_screen(_this: *mut AnyObject, _cmd: Sel) -> usize {
    // NSWindowOcclusionStateVisible, unless a test covers the window.
    if COVERED.load(Ordering::Relaxed) { 0 } else { 1 << 1 }
}

static COVERED: AtomicBool = AtomicBool::new(false);

/// Makes the window say that nothing covers it: else WebKit may draw at half the rate.
fn never_occluded(window: Id) {
    // SAFETY: replaces `occlusionState` (an NSUInteger getter) with a function of that signature.
    unsafe {
        let class: *const AnyClass = msg_send![window, class];
        let imp: Imp = std::mem::transmute::<unsafe extern "C-unwind" fn(*mut AnyObject, Sel) -> usize, Imp>(on_screen);
        objc2::ffi::class_replaceMethod(class.cast_mut(), sel!(occlusionState), imp, c"Q@:".as_ptr());
    }
}

/// Behind the owner's windows, drawing while covered, and looking like the active window.
pub fn prepare(t: &Target, front: bool) -> Result<()> {
    t.main(move |w| {
        // SAFETY: the live window and view, on the main thread; private setters are only called
        // when this system has them.
        unsafe {
            let s = sel!(_setWindowOcclusionDetectionEnabled:);
            if responds(w.view, s) {
                let _: () = msg_send![w.view, _setWindowOcclusionDetectionEnabled: false];
            } else {
                tracing::warn!("eyes: no occlusion switch; a covered window may stop drawing");
            }
            for name in
                [c"isKeyWindow", c"isMainWindow", c"hasKeyAppearance", c"_hasKeyAppearance", c"hasMainAppearance", c"_hasActiveAppearance"]
            {
                if responds(w.window, Sel::register(name)) {
                    always(w.window, name);
                }
            }
            never_occluded(w.window);
            let center: Id = msg_send![class!(NSNotificationCenter), defaultCenter];
            // The occlusion one makes WebKit look again now that detection is off.
            for name in
                ["NSWindowDidBecomeKeyNotification", "NSWindowDidBecomeMainNotification", "NSWindowDidChangeOcclusionStateNotification"]
            {
                let n = NSString::from_str(name);
                let _: () = msg_send![center, postNotificationName: &*n, object: w.window];
            }
            let _: Bool = msg_send![w.window, makeFirstResponder: w.view];
            // No App Nap: timers and frames at full rate in the background. Kept for the process.
            let info: Id = msg_send![class!(NSProcessInfo), processInfo];
            let why = NSString::from_str("eyes: tests film this window");
            let token: Id = msg_send![info, beginActivityWithOptions: 0x00FF_FFFFu64 | 0xFF_0000_0000, reason: &*why];
            if !token.is_null() {
                let _: Id = msg_send![token, retain];
            }
            if !front {
                // The owner's own pointer never lands in it (events sent here still do).
                let _: () = msg_send![w.window, setIgnoresMouseEvents: true];
                let _: () = msg_send![w.window, orderBack: std::ptr::null_mut::<AnyObject>()];
            }
        }
    })?;
    // Once more when the window and its page are really there.
    let t = t.clone();
    std::thread::spawn(move || {
        for ms in [50, 200, 600, 1500] {
            std::thread::sleep(Duration::from_millis(ms));
            let _ = t.main(|w| w.poke("notify"));
        }
    });
    Ok(())
}

impl Views {
    pub fn new(view: *mut c_void, window: *mut c_void) -> Views {
        Views { view: view.cast(), window: window.cast() }
    }

    fn number(&self) -> isize {
        // SAFETY: the live window.
        unsafe { msg_send![self.window, windowNumber] }
    }

    fn zoom(&self) -> f64 {
        // SAFETY: the live view; public since macOS 11.
        unsafe { msg_send![self.view, pageZoom] }
    }

    pub fn number_and_scale(&self) -> (u32, f64) {
        // SAFETY: the live window.
        let scale: f64 = unsafe { msg_send![self.window, backingScaleFactor] };
        (self.number() as u32, scale * self.zoom())
    }

    pub fn info(&self) -> Value {
        // SAFETY: the live window and view.
        unsafe {
            let frame: NSRect = msg_send![self.window, frame];
            let view: NSRect = msg_send![self.view, frame];
            let scale: f64 = msg_send![self.window, backingScaleFactor];
            let key: bool = msg_send![self.window, isKeyWindow];
            let app: Id = msg_send![class!(NSApplication), sharedApplication];
            let active: bool = msg_send![app, isActive];
            let visible: bool = msg_send![self.window, isVisible];
            let occlusion: usize = msg_send![self.window, occlusionState];
            let detects =
                responds(self.view, sel!(_windowOcclusionDetectionEnabled)) && msg_send![self.view, _windowOcclusionDetectionEnabled];
            json!({
                "visible": visible, "onScreen": occlusion & 2 != 0, "occlusionDetection": detects,
                "pid": std::process::id(), "window": self.number(), "scale": scale, "zoom": self.zoom(),
                "frame": [frame.origin.x, frame.origin.y, frame.size.width, frame.size.height],
                "view": [view.size.width, view.size.height], "key": key, "appActive": active,
            })
        }
    }

    /// Makes WebKit look again whether the page is visible.
    pub fn poke(&self, notification: &str) {
        let name = match notification {
            "notify" => "NSWindowDidChangeOcclusionStateNotification",
            other => other,
        };
        // SAFETY: the live window.
        unsafe {
            let center: Id = msg_send![class!(NSNotificationCenter), defaultCenter];
            let n = NSString::from_str(name);
            let _: () = msg_send![center, postNotificationName: &*n, object: self.window];
        }
    }

    /// What happens to a real window: `hide`/`show` (closed to the menu bar and reopened),
    /// `cover`/`uncover` (another window over it: the page is hidden, then visible again).
    pub fn state(&self, what: &str) -> bool {
        // SAFETY: the live window and view, on the main thread.
        unsafe {
            match what {
                "hide" => {
                    let _: () = msg_send![self.window, orderOut: std::ptr::null_mut::<AnyObject>()];
                }
                "show" => {
                    let _: () = msg_send![self.window, orderBack: std::ptr::null_mut::<AnyObject>()];
                }
                "cover" | "uncover" => {
                    let covered = what == "cover";
                    COVERED.store(covered, Ordering::Relaxed);
                    if responds(self.view, sel!(_setWindowOcclusionDetectionEnabled:)) {
                        let _: () = msg_send![self.view, _setWindowOcclusionDetectionEnabled: covered];
                    }
                }
                _ => return false,
            }
        }
        self.poke("notify");
        true
    }

    pub fn reload(&self) {
        // SAFETY: the live view.
        unsafe {
            let _: Id = msg_send![self.view, reload];
        }
    }

    /// A page point in window coordinates.
    fn point(&self, x: f64, y: f64) -> NSPoint {
        let z = self.zoom();
        // SAFETY: the live view (flipped: its y grows downwards, like the page's).
        unsafe { msg_send![self.view, convertPoint: NSPoint::new(x * z, y * z), toView: std::ptr::null_mut::<AnyObject>()] }
    }

    pub fn mouse(&self, kind: Mouse, x: f64, y: f64, count: i64, flags: u64, right: bool) {
        let ty: usize = match (kind, right) {
            (Mouse::Move, _) => 5,
            (Mouse::Down, false) => 1,
            (Mouse::Up, false) => 2,
            (Mouse::Drag, false) => 6,
            (Mouse::Down, true) => 3,
            (Mouse::Up, true) => 4,
            (Mouse::Drag, true) => 7,
        };
        let pressure: f32 = if matches!(kind, Mouse::Down | Mouse::Drag) { 1.0 } else { 0.0 };
        let at = self.point(x, y);
        // SAFETY: a mouse event made with AppKit's own constructor and handed to the live view.
        unsafe {
            let event: Id = msg_send![class!(NSEvent), mouseEventWithType: ty, location: at, modifierFlags: flags as usize,
                timestamp: uptime(), windowNumber: self.number(), context: std::ptr::null_mut::<AnyObject>(),
                eventNumber: EVENT.fetch_add(1, Ordering::Relaxed) as isize, clickCount: count as isize, pressure: pressure];
            if event.is_null() {
                return;
            }
            match (kind, right) {
                (Mouse::Move, _) => {
                    // Tracking areas stay quiet in a window that is not the front one.
                    if responds(self.view, sel!(_simulateMouseMove:)) {
                        let _: () = msg_send![self.view, _simulateMouseMove: event];
                    } else {
                        let _: () = msg_send![self.view, mouseMoved: event];
                    }
                }
                (Mouse::Down, false) => {
                    let _: Bool = msg_send![self.window, makeFirstResponder: self.view];
                    let _: () = msg_send![self.view, mouseDown: event];
                }
                (Mouse::Up, false) => {
                    let _: () = msg_send![self.view, mouseUp: event];
                }
                (Mouse::Drag, false) => {
                    let _: () = msg_send![self.view, mouseDragged: event];
                }
                (Mouse::Down, true) => {
                    let _: () = msg_send![self.view, rightMouseDown: event];
                }
                (Mouse::Up, true) => {
                    let _: () = msg_send![self.view, rightMouseUp: event];
                }
                (Mouse::Drag, true) => {
                    let _: () = msg_send![self.view, rightMouseDragged: event];
                }
            }
        }
    }

    pub fn scroll(&self, x: f64, y: f64, s: Scroll) {
        if s.phase < 0 {
            return self.mouse(Mouse::Move, x, y, 0, 0, false);
        }
        let at = self.point(x, y);
        let wn = self.number() as i64;
        // SAFETY: a scroll event of our own, addressed to our window, handed to the live view.
        unsafe {
            let screens: Id = msg_send![class!(NSScreen), screens];
            let first: Id = msg_send![screens, firstObject];
            let main: NSRect = msg_send![first, frame];
            let cg = CGEventCreateScrollWheelEvent2(std::ptr::null(), 0, 2, s.dy, s.dx, 0);
            if cg.is_null() {
                return;
            }
            // An event made from a CGEvent belongs to no window, so AppKit reads its place on the
            // screen as its place in the window: hand it the window's point.
            CGEventSetLocation(cg, NSPoint::new(at.x, main.size.height - at.y));
            // 88 continuous, 99 scroll phase, 123 momentum phase, 91/92 the window under the pointer.
            for (field, value) in [(88, 1), (99, s.phase), (123, s.momentum), (91, wn), (92, wn)] {
                CGEventSetIntegerValueField(cg, field, value);
            }
            let event: Id = msg_send![class!(NSEvent), eventWithCGEvent: cg];
            if !event.is_null() {
                let _: () = msg_send![self.view, scrollWheel: event];
            }
            CFRelease(cg.cast());
        }
    }

    pub fn key(&self, k: &Key, down: bool) {
        let (chars, bare) = (NSString::from_str(&k.chars), NSString::from_str(&k.bare));
        let ty: usize = if down { 10 } else { 11 };
        // SAFETY: a key event made with AppKit's own constructor, sent to our own window.
        unsafe {
            let _: Bool = msg_send![self.window, makeFirstResponder: self.view];
            let event: Id = msg_send![class!(NSEvent), keyEventWithType: ty, location: NSPoint::new(0.0, 0.0),
                modifierFlags: k.flags as usize, timestamp: uptime(), windowNumber: self.number(),
                context: std::ptr::null_mut::<AnyObject>(), characters: &*chars,
                charactersIgnoringModifiers: &*bare, isARepeat: false, keyCode: k.code];
            if event.is_null() {
                return;
            }
            // Command shortcuts go the way AppKit sends them: as key equivalents first.
            if down && k.flags & (1 << 20) != 0 {
                let taken: Bool = msg_send![self.view, performKeyEquivalent: event];
                if taken.as_bool() {
                    return;
                }
                // The one shortcut that only the menu knows (quit.rs).
                if k.bare == "q" {
                    let app: Id = msg_send![class!(NSApplication), sharedApplication];
                    let menu: Id = msg_send![app, mainMenu];
                    let _: Bool = msg_send![menu, performKeyEquivalent: event];
                    return;
                }
            }
            if down {
                let _: () = msg_send![self.view, keyDown: event];
            } else {
                let _: () = msg_send![self.view, keyUp: event];
            }
        }
    }
}

/// Runs `js` (an expression, or a function body with `return`) in the page and gives its value.
pub fn eval(t: &Target, js: &str, timeout_ms: f64) -> Result<Value> {
    let expression = format!("return JSON.stringify((await ({js}\n)) ?? null);");
    let out = if js.trim_start().starts_with("return ") { None } else { Some(run(t, expression, timeout_ms)?) };
    // Not an expression: a syntax error means nothing ran, so it runs as a body.
    let out = match out {
        Some(Err(e)) if e.starts_with("SyntaxError") => None,
        other => other,
    };
    let out = match out {
        Some(r) => r,
        None => run(t, format!("return JSON.stringify((await (async () => {{ {js}\n }})()) ?? null);"), timeout_ms)?,
    };
    let text = out.map_err(|e| anyhow::anyhow!("in the page: {e}"))?;
    if text.is_empty() {
        return Ok(Value::Null);
    }
    Ok(serde_json::from_str(&text)?)
}

fn run(t: &Target, body: String, timeout_ms: f64) -> Result<Result<String, String>> {
    let (tx, rx) = std::sync::mpsc::channel::<Result<String, String>>();
    t.main(move |w| {
        let done = RcBlock::new(move |result: *mut AnyObject, error: *mut AnyObject| {
            // SAFETY: WebKit hands in an NSString (we return JSON.stringify) or an NSError.
            let out = unsafe {
                if !error.is_null() {
                    let info: Id = msg_send![error, userInfo];
                    let key = NSString::from_str("WKJavaScriptExceptionMessage");
                    let mut text: Id = msg_send![info, objectForKey: &*key];
                    if text.is_null() {
                        text = msg_send![error, localizedDescription];
                    }
                    Err(string(text))
                } else {
                    Ok(string(result))
                }
            };
            let _ = tx.send(out);
        });
        // SAFETY: public WebKit API (macOS 11 and later) on the live view, on the main thread.
        unsafe {
            let script = NSString::from_str(&body);
            let args: Id = msg_send![class!(NSDictionary), dictionary];
            let world: Id = msg_send![class!(WKContentWorld), pageWorld];
            let _: () = msg_send![w.view, callAsyncJavaScript: &*script, arguments: args,
                inFrame: std::ptr::null_mut::<AnyObject>(), inContentWorld: world, completionHandler: &*done];
        }
    })?;
    rx.recv_timeout(Duration::from_secs_f64(timeout_ms / 1000.0)).context("the page did not answer")
}

/// SAFETY: `s` is nil or an NSString.
unsafe fn string(s: Id) -> String {
    if s.is_null() {
        return String::new();
    }
    // SAFETY: by the caller.
    unsafe {
        let p: *const std::ffi::c_char = msg_send![s, UTF8String];
        if p.is_null() { String::new() } else { CStr::from_ptr(p).to_string_lossy().into_owned() }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys() {
        assert_eq!(key_code("a", 0).unwrap().code, 0);
        assert_eq!(key_code("k", 1 << 20).unwrap(), Key { code: 40, chars: "k".into(), bare: "k".into(), flags: 1 << 20 });
        assert_eq!(key_code("K", 0).unwrap().flags, 1 << 17);
        assert_eq!(key_code("Enter", 0).unwrap().code, 36);
        assert_eq!(key_code("`", 0).unwrap().code, 50);
        assert!(key_code("ü", 0).is_none());
        assert!(key_code("nope", 0).is_none());
    }
}
