//! Does the wake word's gate (gate.rs) miss a word that was heard without it, and what does it save?
//!
//! `wake_gate <corpus dir> <kws model dir>` (corpus: see `wake_vad`). Every clip is played into
//! every room with the gate and without, in 32 ms pieces like the app's microphone.

use std::path::PathBuf;
use std::time::Instant;

use anyhow::{Context, Result};
use na_voice::wake::{Wake, WakeConfig};
use sherpa_onnx::Wave;

const RATE: f32 = 16_000.0;

struct Room {
    name: &'static str,
    /// Loudness of the voice (1 = the clip as recorded) and of the noise (peak).
    voice: f32,
    noise: f32,
    /// Seconds of room before the word.
    before: f32,
    kind: Noise,
}

#[derive(Clone, Copy, PartialEq)]
enum Noise {
    White,
    /// Low and dull, like a fan or an air conditioner.
    Fan,
    /// A fan that starts one second before the word.
    FanStarts,
    /// Four chords a bar with a beat.
    Music,
}

struct Rng(u32);
impl Rng {
    fn next(&mut self) -> f32 {
        self.0 = self.0.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        (self.0 as f32 / u32::MAX as f32 - 0.5) * 2.0
    }
}

fn room(kind: Noise, level: f32, n: usize, starts: usize) -> Vec<f32> {
    let mut r = Rng(7);
    let mut low = 0.0f32;
    (0..n)
        .map(|i| {
            let w = r.next();
            low += 0.08 * (w - low);
            let t = i as f32 / RATE;
            level
                * match kind {
                    Noise::White => w,
                    Noise::Fan => 4.0 * low + 0.1 * w,
                    Noise::FanStarts if i < starts => 0.03 * w,
                    Noise::FanStarts => 4.0 * low + 0.1 * w,
                    Noise::Music => {
                        let root = [220.0, 174.6, 261.6, 196.0][(t / 2.0) as usize % 4];
                        let chord: f32 = [1.0, 1.26, 1.5, 2.0].iter().map(|k| (t * root * k * std::f32::consts::TAU).sin()).sum();
                        let beat = (-(t % 0.5) * 18.0).exp() * w;
                        chord * 0.18 + beat * 0.5
                    }
                }
        })
        .collect()
}

type Clip = (bool, Vec<f32>);

/// One clip heard once is chance: moved by 50 ms, the same model hears a different third of them. So
/// each is played several times, after a different length of silence, and what counts is how many
/// are heard in all. (A fixed length puts the word at one place of the networks' steps and says
/// more about that place than about the gate.)
const PLAYS: usize = 6;

struct Heard {
    text: String,
    without: usize,
    gated: usize,
}

fn listen(room_: &Room, clips: &[Clip], kws: &std::path::Path) -> Result<Heard> {
    let config = |gate| WakeConfig { gate, ..WakeConfig::default() };
    let mut ears = [Wake::load(kws, &config(false))?, Wake::load(kws, &config(true))?];
    let (mut heard, mut wrong, mut runs) = ([0; 2], [0; 2], 0);
    let mut cpu = [0.0f64; 2];
    let mut secs = 0.0;
    let mut rng = Rng(room_.name.len() as u32 * 7919 + 3);
    for (wanted, voice) in clips {
        for _ in 0..PLAYS {
            let start = (room_.before * (1.0 + 0.3 * rng.next()) * RATE) as usize;
            let mut audio = room(room_.kind, room_.noise, start + voice.len() + 2 * RATE as usize, start.saturating_sub(RATE as usize));
            for (a, v) in audio[start..].iter_mut().zip(voice) {
                *a += v * room_.voice;
            }
            runs += usize::from(*wanted);
            secs += audio.len() as f64 / RATE as f64;
            for (k, wake) in ears.iter_mut().enumerate() {
                wake.reset();
                let t = Instant::now();
                let got = audio.chunks(512).filter_map(|c| wake.push(c)).count() > 0;
                cpu[k] += t.elapsed().as_secs_f64();
                if got {
                    if *wanted { heard[k] += 1 } else { wrong[k] += 1 }
                }
            }
        }
    }
    let of = |n: usize| format!("{n} ({:.0} %)", 100.0 * n as f64 / runs as f64);
    let text = format!(
        "{:<38} {:>13} {:>13} {:>9} {:>11}",
        room_.name,
        of(heard[0]),
        of(heard[1]),
        format!("{}/{}", wrong[0], wrong[1]),
        format!("{:.1}/{:.1}", 100.0 * cpu[0] / secs, 100.0 * cpu[1] / secs)
    );
    Ok(Heard { text, without: heard[0], gated: heard[1] })
}

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [corpus, kws] = args.as_slice() else { anyhow::bail!("usage: wake_gate <corpus> <kws dir>") };
    let (corpus, kws) = (PathBuf::from(corpus), PathBuf::from(kws));
    let tsv = std::fs::read_to_string(corpus.join("sentences.tsv")).context("sentences.tsv")?;
    let r = |name, voice, noise, before, kind| Room { name, voice, noise, before, kind };
    let rooms = [
        r("near, quiet room", 1.0, 0.001, 5.0, Noise::White),
        r("right after 15 s of digital silence", 1.0, 0.0, 15.0, Noise::White),
        r("quiet speech (-30 dB)", 0.03, 0.0003, 5.0, Noise::White),
        r("quiet speech, noise 15 dB below", 0.03, 0.001, 6.0, Noise::White),
        r("noisy room", 0.3, 0.01, 6.0, Noise::White),
        r("fan running", 0.3, 0.02, 6.0, Noise::Fan),
        r("fan starts just before", 0.3, 0.03, 6.0, Noise::FanStarts),
        r("music", 0.5, 0.1, 6.0, Noise::Music),
        r("loud music", 0.5, 0.3, 6.0, Noise::Music),
    ];
    let clips: Vec<Clip> = tsv
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| {
            let c: Vec<&str> = l.split('\t').collect();
            let wave = Wave::read(&corpus.join(format!("{}.wav", c[0])).to_string_lossy()).context(c[0].to_string())?;
            Ok((c[c.len() - 1].to_lowercase().contains("hey neural"), wave.samples().to_vec()))
        })
        .collect::<Result<_>>()?;
    println!("{:<38} {:>13} {:>13} {:>9} {:>11}", "words heard", "without", "with gate", "false", "CPU %");
    let all: Vec<Result<Heard>> = std::thread::scope(|s| {
        let jobs: Vec<_> = rooms.iter().map(|room_| s.spawn(|| listen(room_, &clips, &kws))).collect();
        jobs.into_iter().map(|j| j.join().expect("a listener")).collect()
    });
    let (mut without, mut gated) = (0, 0);
    for h in all {
        let h = h?;
        println!("{}", h.text);
        without += h.without;
        gated += h.gated;
    }
    let words = clips.iter().filter(|c| c.0).count();
    println!("all rooms: {without} without, {gated} with the gate; {words} clips with the word, {} without", clips.len() - words);
    // What a room costs in which nobody speaks: most of the day.
    let quiet = room(Noise::White, 0.001, 60 * RATE as usize, 0);
    let mut cost = [0.0; 2];
    for (k, gate) in [false, true].into_iter().enumerate() {
        let mut wake = Wake::load(&kws, &WakeConfig { gate, ..WakeConfig::default() })?;
        let t = Instant::now();
        for c in quiet.chunks(512) {
            wake.push(c);
        }
        cost[k] = 100.0 * t.elapsed().as_secs_f64() / 60.0;
    }
    println!("a quiet minute: {:.1} % of a core without, {:.2} % with the gate", cost[0], cost[1]);
    Ok(())
}
