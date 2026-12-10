// The alert sounds (Settings → Notifications → Sound): three sets to choose from, each with its own
// sound for "finished", "needs you" and "failed". Nobody could listen while they were made, so each
// is a short score of soft notes, synthesized with Web Audio (no files): checked by rendering them
// offline (length under a second, no clipping, silent at both ends, the three kinds differ).
//
//   glass  (default) two mallet notes, like a soft marimba on glass: the most neutral
//   drop   water drops, a pitch that slides: modern, light
//   bell   a warm electric-piano bell (two-operator FM): the richest
//
// "Finished" rises, "needs you" taps twice on one pitch (it asks), "failed" falls and is lower.

export type SoundId = "glass" | "drop" | "bell";
export type SoundKind = "done" | "waiting" | "error";

export const SOUNDS: { value: SoundId; label: string; description: string }[] = [
  { value: "glass", label: "Glass", description: "Two soft mallet notes" },
  { value: "drop", label: "Drop", description: "Light water drops" },
  { value: "bell", label: "Bell", description: "A warm electric-piano bell" },
];

export const DEFAULT_SOUND: SoundId = "glass";

/** One note of a score. Times and lengths in seconds, `peak` is linear gain (full scale 1). */
export interface Note {
  voice: "mallet" | "drop" | "fm";
  /** Start, from the beginning of the sound. */
  at: number;
  /** Pitch in Hz; a drop slides from `f` to `to`. */
  f: number;
  to?: number;
  peak: number;
  /** Time until the note has faded out (−80 dB). */
  decay: number;
  /** A lowpass for a darker note (Hz). */
  cutoff?: number;
}

// Pitches (equal temperament, A4 = 440 Hz).
const A4 = 440, C5 = 523.25, G5 = 783.99, A5 = 880, B5 = 987.77, D6 = 1174.66, E6 = 1318.51, G6 = 1567.98, C6 = 1046.5, Bb4 = 466.16, F4 = 349.23;

export const SCORES: Record<SoundId, Record<SoundKind, Note[]>> = {
  glass: {
    done: [
      { voice: "mallet", at: 0, f: G5, peak: 0.24, decay: 0.5 },
      { voice: "mallet", at: 0.1, f: B5, peak: 0.2, decay: 0.62 },
    ],
    waiting: [
      { voice: "mallet", at: 0, f: D6, peak: 0.2, decay: 0.38 },
      { voice: "mallet", at: 0.16, f: D6, peak: 0.17, decay: 0.5 },
    ],
    error: [
      { voice: "mallet", at: 0, f: C5, peak: 0.26, decay: 0.42, cutoff: 1800 },
      { voice: "mallet", at: 0.14, f: A4, peak: 0.24, decay: 0.55, cutoff: 1500 },
    ],
  },
  drop: {
    done: [{ voice: "drop", at: 0, f: 520, to: 1150, peak: 0.3, decay: 0.32 }],
    waiting: [
      { voice: "drop", at: 0, f: 760, to: 1300, peak: 0.24, decay: 0.22 },
      { voice: "drop", at: 0.15, f: 760, to: 1300, peak: 0.22, decay: 0.26 },
    ],
    error: [{ voice: "drop", at: 0, f: 640, to: 260, peak: 0.32, decay: 0.42, cutoff: 1600 }],
  },
  bell: {
    done: [
      { voice: "fm", at: 0, f: C6, peak: 0.14, decay: 0.6 },
      { voice: "fm", at: 0.07, f: E6, peak: 0.13, decay: 0.62 },
      { voice: "fm", at: 0.14, f: G6, peak: 0.12, decay: 0.72 },
    ],
    waiting: [
      { voice: "fm", at: 0, f: A5, peak: 0.17, decay: 0.42 },
      { voice: "fm", at: 0.17, f: A5, peak: 0.15, decay: 0.6 },
    ],
    error: [
      { voice: "fm", at: 0, f: Bb4, peak: 0.13, decay: 0.7, cutoff: 1400 },
      { voice: "fm", at: 0, f: A4, peak: 0.13, decay: 0.7, cutoff: 1400 },
      { voice: "fm", at: 0.12, f: F4, peak: 0.12, decay: 0.75, cutoff: 1200 },
    ],
  },
};

/** How long a score sounds, in seconds (to its last note's end). */
export const scoreLength = (notes: Note[]) => Math.max(...notes.map((n) => n.at + n.decay));

export const isSound = (v: unknown): v is SoundId => SOUNDS.some((s) => s.value === v);

const SILENT = 0.0001;

/** An envelope: up in 5 ms, then an exponential fade to silence at `t + decay`. */
function envelope(g: AudioParam, t: number, peak: number, decay: number, attack = 0.005) {
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + attack);
  g.exponentialRampToValueAtTime(SILENT, t + decay);
  g.setValueAtTime(0, t + decay + 0.005);
}

function voice(ctx: BaseAudioContext, out: AudioNode, n: Note, t: number) {
  const stop = t + n.decay + 0.02;
  let dest = out;
  if (n.cutoff) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = n.cutoff;
    lp.connect(out);
    dest = lp;
  }
  const osc = (type: OscillatorType, f: number) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    return o;
  };
  if (n.voice === "mallet") {
    // The fundamental and a quiet, faster fading 4th partial: wood/glass rather than a test tone.
    for (const [mul, share, d] of [[1, 1, 1], [4.01, 0.12, 0.35]] as const) {
      const o = osc("sine", n.f * mul);
      const g = ctx.createGain();
      envelope(g.gain, t, n.peak * share, n.decay * d, 0.004);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(stop);
    }
  } else if (n.voice === "drop") {
    // A sine whose pitch slides quickly: a drop falling into water.
    const o = osc("sine", n.f);
    o.frequency.exponentialRampToValueAtTime(n.to ?? n.f, t + Math.min(0.09, n.decay / 3));
    const g = ctx.createGain();
    envelope(g.gain, t, n.peak, n.decay, 0.004);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(stop);
  } else {
    // Two-operator FM (modulator at the carrier's pitch, its depth fading): a soft Rhodes-like bell.
    const car = osc("sine", n.f);
    const mod = osc("sine", n.f);
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(n.f * 1.1, t);
    depth.gain.exponentialRampToValueAtTime(n.f * 0.05, t + n.decay * 0.6);
    mod.connect(depth).connect(car.frequency);
    const g = ctx.createGain();
    envelope(g.gain, t, n.peak, n.decay, 0.006);
    car.connect(g).connect(dest);
    for (const o of [car, mod]) {
      o.start(t);
      o.stop(stop);
    }
  }
}

/**
 * Plays one alert sound into `ctx` (a live context, or an OfflineAudioContext to check it),
 * starting at `t0`. Returns when it ends, in the context's time.
 */
export function playSound(ctx: BaseAudioContext, id: SoundId, kind: SoundKind, t0 = ctx.currentTime + 0.02): number {
  const notes = SCORES[id][kind];
  // A gentle high cut keeps every set soft on small laptop speakers.
  const soft = ctx.createBiquadFilter();
  soft.type = "lowpass";
  soft.frequency.value = 6000;
  soft.connect(ctx.destination);
  for (const n of notes) voice(ctx, soft, n, t0 + n.at);
  return t0 + scoreLength(notes);
}
