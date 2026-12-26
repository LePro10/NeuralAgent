//! The commands of the socket: `{"cmd": "shot" | "film" | "mouse" | "scroll" | "key" | "text" |
//! "eval" | "resize" | "theme" | "info" | "reload" | "quit", …}`. Points are CSS pixels of the page.

use std::path::PathBuf;
use std::sync::mpsc::sync_channel;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, bail};
use serde_json::{Value, json};

use super::Target;
use super::mac::{self, Mouse, Scroll};

fn num(v: &Value, k: &str) -> Result<f64> {
    v[k].as_f64().with_context(|| format!("\"{k}\" (a number) is missing"))
}
fn opt(v: &Value, k: &str, d: f64) -> f64 {
    v[k].as_f64().unwrap_or(d)
}
fn text<'a>(v: &'a Value, k: &str) -> Result<&'a str> {
    v[k].as_str().with_context(|| format!("\"{k}\" (a string) is missing"))
}
fn nap(ms: f64) {
    std::thread::sleep(Duration::from_secs_f64(ms.clamp(0.0, 30_000.0) / 1000.0));
}

/// `[x, y, w, h]` in points.
pub fn crop_of(v: &Value) -> Result<Option<[f64; 4]>> {
    if v["crop"].is_null() {
        return Ok(None);
    }
    let a = v["crop"].as_array().filter(|a| a.len() == 4).context("\"crop\" is [x, y, width, height]")?;
    let mut out = [0.0; 4];
    for (i, x) in a.iter().enumerate() {
        out[i] = x.as_f64().context("\"crop\" holds numbers")?;
    }
    if out[2] <= 0.0 || out[3] <= 0.0 {
        bail!("an empty crop");
    }
    Ok(Some(out))
}

pub fn mods(v: &Value) -> Result<u64> {
    let mut out = 0;
    for m in v["mods"].as_array().map(Vec::as_slice).unwrap_or_default() {
        out |= match m.as_str().unwrap_or("") {
            "shift" => 1u64 << 17,
            "ctrl" | "control" => 1 << 18,
            "alt" | "option" => 1 << 19,
            "cmd" | "meta" => 1 << 20,
            other => bail!("unknown modifier \"{other}\""),
        };
    }
    Ok(out)
}

pub fn handle(t: &Target, v: &Value) -> Result<Value> {
    match text(v, "cmd")? {
        "shot" => {
            let path = PathBuf::from(text(v, "path")?);
            let shot = mac::Shooter::new(t)?.take(crop_of(v)?)?;
            shot.write_png(&path)?;
            Ok(json!({ "path": path, "w": shot.width(), "h": shot.height() }))
        }
        "film" => film(t, v),
        "mouse" => mouse(t, v),
        "scroll" => scroll(t, v),
        "key" => {
            let (key, flags) = (text(v, "key")?.to_string(), mods(v)?);
            let hold = opt(v, "hold", 30.0);
            let k = mac::key_code(&key, flags).with_context(|| format!("unknown key \"{key}\""))?;
            let down = k.clone();
            t.main(move |w| w.key(&down, true))?;
            nap(hold);
            t.main(move |w| w.key(&k, false))?;
            Ok(json!(true))
        }
        "text" => {
            let gap = opt(v, "gap", 12.0);
            for c in text(v, "text")?.chars() {
                let name = match c {
                    '\n' => "enter".to_string(),
                    '\t' => "tab".to_string(),
                    c => c.to_string(),
                };
                let k = mac::key_code(&name, 0).unwrap_or_else(|| mac::Key::literal(c));
                let down = k.clone();
                t.main(move |w| w.key(&down, true))?;
                t.main(move |w| w.key(&k, false))?;
                nap(gap);
            }
            Ok(json!(true))
        }
        "eval" => mac::eval(t, text(v, "js")?, opt(v, "timeout", 10_000.0)),
        "resize" => {
            let (w, h, steps) = (num(v, "w")?, num(v, "h")?, opt(v, "steps", 1.0).max(1.0) as u32);
            let scale = t.window.scale_factor()?;
            let from = t.window.inner_size()?.to_logical::<f64>(scale);
            for i in 1..=steps {
                let f = f64::from(i) / f64::from(steps);
                t.window.set_size(tauri::LogicalSize::new(from.width + (w - from.width) * f, from.height + (h - from.height) * f))?;
                if steps > 1 {
                    nap(16.0);
                }
            }
            Ok(json!(true))
        }
        "theme" => {
            t.window.set_theme(match text(v, "theme")? {
                "light" => Some(tauri::Theme::Light),
                "dark" => Some(tauri::Theme::Dark),
                "system" => None,
                other => bail!("unknown theme \"{other}\""),
            })?;
            Ok(json!(true))
        }
        "window" => {
            let what = text(v, "what")?.to_string();
            let asked = what.clone();
            if !t.main(move |w| w.state(&asked))? {
                bail!("window: hide, show, cover or uncover, not \"{what}\"");
            }
            Ok(json!(true))
        }
        "info" => t.main(|w| w.info()),
        "reload" => {
            t.main(|w| w.reload())?;
            Ok(json!(true))
        }
        "quit" => {
            let app = t.app.clone();
            // After the answer is on its way.
            std::thread::spawn(move || {
                nap(100.0);
                app.exit(0);
            });
            Ok(json!(true))
        }
        other => bail!("unknown command \"{other}\""),
    }
}

/// move, down, up, click (with `count` 2 for a double click), drag. `button`: left or right.
fn mouse(t: &Target, v: &Value) -> Result<Value> {
    let (x, y) = (num(v, "x")?, num(v, "y")?);
    let right = v["button"].as_str() == Some("right");
    let flags = mods(v)?;
    let send = |m: Mouse, x: f64, y: f64, count: i64| t.main(move |w| w.mouse(m, x, y, count, flags, right));
    let hold = opt(v, "hold", 90.0);
    match v["type"].as_str().unwrap_or("click") {
        "move" => send(Mouse::Move, x, y, 0)?,
        "down" => send(Mouse::Down, x, y, 1)?,
        "up" => send(Mouse::Up, x, y, 1)?,
        "click" => {
            send(Mouse::Move, x, y, 0)?;
            nap(opt(v, "hover", 40.0));
            for n in 1..=opt(v, "count", 1.0).max(1.0) as i64 {
                if n > 1 {
                    nap(70.0);
                }
                send(Mouse::Down, x, y, n)?;
                nap(hold);
                send(Mouse::Up, x, y, n)?;
            }
        }
        "drag" => {
            let to = v["to"].as_array().filter(|a| a.len() == 2).context("\"to\" is [x, y]")?;
            let (tx, ty) = (to[0].as_f64().context("to[0]")?, to[1].as_f64().context("to[1]")?);
            let steps = opt(v, "steps", 20.0).max(1.0) as u32;
            send(Mouse::Move, x, y, 0)?;
            nap(30.0);
            send(Mouse::Down, x, y, 1)?;
            nap(hold);
            for i in 1..=steps {
                let f = f64::from(i) / f64::from(steps);
                send(Mouse::Drag, x + (tx - x) * f, y + (ty - y) * f, 1)?;
                nap(16.0);
            }
            send(Mouse::Up, tx, ty, 1)?;
        }
        other => bail!("unknown mouse type \"{other}\""),
    }
    Ok(json!(true))
}

/// A trackpad swipe at (x, y): began, changed …, ended. `dy` > 0 scrolls the content down (towards
/// the end). `momentum`: further steps that decay, as after a flick. `wheel`: a mouse wheel's
/// clicks without phases.
fn scroll(t: &Target, v: &Value) -> Result<Value> {
    let (x, y) = (num(v, "x")?, num(v, "y")?);
    let (dx, dy) = (opt(v, "dx", 0.0), opt(v, "dy", 0.0));
    let steps = opt(v, "steps", 12.0).max(1.0) as u32;
    let gap = opt(v, "gap", 16.0);
    let send = |s: Scroll| t.main(move |w| w.scroll(x, y, s));
    send(Scroll::moved())?;
    let wheel = v["wheel"].as_bool() == Some(true);
    for (i, (sx, sy)) in split(dx, dy, steps).into_iter().enumerate() {
        let phase = if wheel {
            0
        } else if i == 0 {
            1
        } else {
            2
        };
        send(Scroll { dx: -sx, dy: -sy, phase, momentum: 0 })?;
        nap(gap);
    }
    if !wheel {
        send(Scroll { dx: 0, dy: 0, phase: 4, momentum: 0 })?;
    }
    if v["momentum"].as_bool() == Some(true) && !wheel {
        let (mut mx, mut my) = (dx / f64::from(steps), dy / f64::from(steps));
        let mut first = true;
        while mx.abs().max(my.abs()) >= 1.0 {
            send(Scroll { dx: -(mx as i32), dy: -(my as i32), phase: 0, momentum: if first { 1 } else { 2 } })?;
            first = false;
            mx *= 0.9;
            my *= 0.9;
            nap(gap);
        }
        send(Scroll { dx: 0, dy: 0, phase: 0, momentum: 3 })?;
    }
    Ok(json!(true))
}

/// (dx, dy) in `steps` whole-pixel parts that add up to the whole.
pub fn split(dx: f64, dy: f64, steps: u32) -> Vec<(i32, i32)> {
    let at = |d: f64, i: u32| (d * f64::from(i) / f64::from(steps)).round() as i32;
    (1..=steps).map(|i| (at(dx, i) - at(dx, i - 1), at(dy, i) - at(dy, i - 1))).collect()
}

/// Frames as fast as they come for `ms`, into `dir`: `0000.png` …, `frames.json` and `thumbs.bin`
/// (one small grey picture per frame, for the numbers). `actions` are commands with an `at` in ms;
/// they run while the film does.
pub fn film(t: &Target, v: &Value) -> Result<Value> {
    let dir = PathBuf::from(text(v, "dir")?);
    std::fs::create_dir_all(&dir)?;
    let ms = num(v, "ms")?.clamp(0.0, 20_000.0);
    let crop = crop_of(v)?;
    let every = opt(v, "every", 0.0);
    let png = v["png"].as_bool() != Some(false);
    let shooter = mac::Shooter::new(t)?;

    // Writing PNGs beside the filming: they must not slow it.
    let (tx, rx) = sync_channel::<(usize, mac::Shot)>(48);
    let rx = Arc::new(Mutex::new(rx));
    let writers: Vec<_> = (0..3)
        .map(|_| {
            let (rx, dir) = (rx.clone(), dir.clone());
            std::thread::spawn(move || {
                loop {
                    let next = rx.lock().map(|r| r.recv());
                    let Ok(Ok((i, shot))) = next else { return };
                    if let Err(e) = shot.write_png(&dir.join(format!("{i:04}.png"))) {
                        tracing::warn!("eyes: frame {i}: {e:#}");
                    }
                }
            })
        })
        .collect();

    let start = Instant::now();
    let now = move || start.elapsed().as_secs_f64() * 1000.0;
    let mut actions: Vec<Value> = v["actions"].as_array().cloned().unwrap_or_default();
    actions.sort_by(|a, b| opt(a, "at", 0.0).total_cmp(&opt(b, "at", 0.0)));
    let fired = {
        let t = t.clone();
        std::thread::spawn(move || {
            let mut out = Vec::new();
            for a in actions {
                nap(opt(&a, "at", 0.0) - now());
                let at = now();
                let res = handle(&t, &a);
                out.push(json!({ "cmd": a["cmd"], "at": at, "done": now(), "result": res.as_ref().ok(), "error": res.as_ref().err().map(|e| format!("{e:#}")) }));
            }
            out
        })
    };

    let mut frames = Vec::new();
    let mut thumbs = Vec::new();
    let mut size = (0, 0, 0, 0);
    while now() < ms && frames.len() < 1200 {
        let t0 = now();
        let shot = shooter.take(crop)?;
        let thumb = shot.thumb();
        size = (shot.width(), shot.height(), thumb.w, thumb.h);
        thumbs.extend_from_slice(&thumb.grey);
        let i = frames.len();
        // The time in the middle of the capture.
        frames.push(json!({ "i": i, "t": (t0 + now()) / 2.0 }));
        if png {
            let _ = tx.send((i, shot));
        }
        nap(every - (now() - t0));
    }
    drop(tx);
    let actions = fired.join().unwrap_or_default();
    for w in writers {
        let _ = w.join();
    }
    std::fs::write(dir.join("thumbs.bin"), &thumbs)?;
    let meta = json!({ "w": size.0, "h": size.1, "tw": size.2, "th": size.3, "crop": crop, "frames": frames, "actions": actions });
    std::fs::write(dir.join("frames.json"), serde_json::to_vec(&meta)?)?;
    Ok(json!({ "dir": dir, "frames": meta["frames"].as_array().map_or(0, Vec::len), "actions": meta["actions"] }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scroll_steps_add_up() {
        for (d, n) in [(100.0, 12), (-37.0, 5), (3.0, 10), (0.0, 4)] {
            let parts = split(0.0, d, n);
            assert_eq!(parts.len(), n as usize);
            assert_eq!(parts.iter().map(|p| p.1).sum::<i32>(), d as i32);
        }
    }

    #[test]
    fn requests_are_read_strictly() {
        assert_eq!(crop_of(&json!({})).unwrap(), None);
        assert_eq!(crop_of(&json!({ "crop": [1, 2, 3, 4] })).unwrap(), Some([1.0, 2.0, 3.0, 4.0]));
        assert!(crop_of(&json!({ "crop": [1, 2, 0, 4] })).is_err());
        assert_eq!(mods(&json!({ "mods": ["cmd", "shift"] })).unwrap(), (1 << 20) | (1 << 17));
        assert!(mods(&json!({ "mods": ["hyper"] })).is_err());
    }
}
