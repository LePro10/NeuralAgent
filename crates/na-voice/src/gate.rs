//! Lets speech through and holds silence back, so the wake word's networks rest in a quiet room.
//!
//! Loudness against the room's own noise: the floor follows the quietest moments at once and rises
//! slowly, so a fan that starts is the new silence after some seconds. In doubt it stays open: a
//! missed wake word is worse than some work for nothing.

use std::collections::VecDeque;

use crate::SAMPLE_RATE;

/// One loudness reading (50 ms).
const FRAME: usize = SAMPLE_RATE as usize / 20;
/// Audio from before the first loud frame that goes along: a soft "h" is part of the word.
const LEAD: usize = SAMPLE_RATE as usize;
/// The networks read audio in steps of 320 ms and hear a word a little differently when it lies
/// differently in them. Only whole steps are left out, so it lies as it would without the gate.
const STEP: usize = SAMPLE_RATE as usize * 32 / 100;
/// Stays open this many frames after the last loud one (1.6 s): the spotter wants to hear the
/// silence after the word, and the loose path ends its text on it.
const HOLD: u32 = 32;
/// Louder than the room by 3 dB is a sound (at 6 dB it stayed shut on speech close to a fan).
const OVER: f32 = 1.4;
/// The floor rises 1 dB a second.
const RISE: f32 = 1.005_773;
/// Below this nothing is speech (about -74 dBFS after the high-pass).
const LEAST: f32 = 0.0002;

pub struct Gate {
    floor: f32,
    /// Frames until it closes; 0 = closed.
    open: u32,
    /// What it held back: at least the last `LEAD` samples.
    held: VecDeque<f32>,
    // The frame being read: energy, samples, the sample before.
    sum: f32,
    n: usize,
    last: f32,
}

impl Default for Gate {
    fn default() -> Self {
        // Open at first: the room is not known yet.
        Self { floor: f32::MAX, open: HOLD, held: VecDeque::with_capacity(LEAD + 2 * STEP), sum: 0.0, n: 0, last: 0.0 }
    }
}

impl Gate {
    /// The audio to listen to now: nothing in silence, and with the first sound also the moment before.
    pub fn push(&mut self, samples: &[f32]) -> Vec<f32> {
        let was = self.open > 0;
        for &x in samples {
            // A plain high-pass: hum and rumble are most of a quiet room's level and say nothing.
            let y = x - 0.97 * self.last;
            self.last = x;
            self.sum += y * y;
            self.n += 1;
            if self.n == FRAME {
                let level = (self.sum / FRAME as f32).sqrt();
                (self.sum, self.n) = (0.0, 0);
                // Never 0 (a muted microphone, a headset that cuts its noise): it could not rise again.
                self.floor = level.min(self.floor * RISE).max(LEAST / 2.0);
                self.open = if level > (self.floor * OVER).max(LEAST) { HOLD } else { self.open.saturating_sub(1) };
            }
        }
        if was || self.open > 0 {
            let mut out: Vec<f32> = self.held.drain(..).collect();
            out.extend_from_slice(samples);
            return out;
        }
        self.held.extend(samples);
        let extra = self.held.len().saturating_sub(LEAD);
        self.held.drain(..extra - extra % STEP);
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Seconds of noise at a level (±), the same on every run.
    fn noise(s: f32, level: f32) -> Vec<f32> {
        let mut x = 7u32;
        (0..(s * SAMPLE_RATE as f32) as usize)
            .map(|_| {
                x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (x as f32 / u32::MAX as f32 - 0.5) * 2.0 * level
            })
            .collect()
    }

    fn feed(g: &mut Gate, audio: &[f32]) -> usize {
        audio.chunks(512).map(|c| g.push(c).len()).sum()
    }

    #[test]
    fn a_quiet_room_closes_it_and_a_sound_opens_it_with_the_moment_before() {
        let mut g = Gate::default();
        let heard = feed(&mut g, &noise(10.0, 0.002));
        assert!(heard < 2 * SAMPLE_RATE as usize, "{heard}");
        assert_eq!(feed(&mut g, &noise(5.0, 0.002)), 0);
        let word = noise(0.6, 0.02);
        let heard = feed(&mut g, &word);
        assert!(heard >= word.len() + LEAD - 512, "{heard}");
        // It hears the silence after it, then closes.
        let after = feed(&mut g, &noise(5.0, 0.002));
        assert!(after > SAMPLE_RATE as usize * 3 / 2 && after < 2 * SAMPLE_RATE as usize, "{after}");
    }

    #[test]
    fn it_leaves_out_whole_steps_only() {
        let mut g = Gate::default();
        for s in [3.0, 4.1, 5.27] {
            let quiet = noise(s, 0.002);
            let word = noise(0.5, 0.05);
            let heard = feed(&mut g, &quiet) + feed(&mut g, &word);
            assert_eq!((quiet.len() + word.len() - heard) % STEP, 0);
        }
    }

    #[test]
    fn a_fan_becomes_the_new_silence_and_speech_over_it_is_heard() {
        let mut g = Gate::default();
        feed(&mut g, &noise(5.0, 0.001));
        assert!(feed(&mut g, &noise(3.0, 0.01)) > 0);
        feed(&mut g, &noise(20.0, 0.01));
        assert_eq!(feed(&mut g, &noise(3.0, 0.01)), 0);
        assert!(feed(&mut g, &noise(0.5, 0.05)) > 0);
    }

    #[test]
    fn a_muted_moment_does_not_keep_it_open_for_good() {
        let mut g = Gate::default();
        feed(&mut g, &vec![0.0; SAMPLE_RATE as usize]);
        feed(&mut g, &noise(40.0, 0.003));
        assert_eq!(feed(&mut g, &noise(5.0, 0.003)), 0);
    }

    #[test]
    fn long_speech_stays_through() {
        let mut g = Gate::default();
        feed(&mut g, &noise(5.0, 0.001));
        // Half a minute of words with short gaps.
        let talk: Vec<f32> = (0..60).flat_map(|_| [noise(0.4, 0.05), noise(0.1, 0.004)].concat()).collect();
        assert!(feed(&mut g, &talk) >= talk.len());
    }
}
