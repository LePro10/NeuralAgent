// How this device tells you that an agent finished, needs your input or stopped with an error:
// a sound, a notification, both or nothing (Settings → Notifications). Each device chooses for
// itself, so the choice lives in this browser/app, not on the host.
//
// When it fires (App.tsx): nothing while you look at that agent's workspace; a sound and a small
// in-app note while the app is in front but elsewhere; a sound and/or a system notification while
// it is in the background. Phones and browsers get their notifications as pushes from the relay
// (also when the page is closed); the pushes are silent when sound is off.
//
// Which sound plays is this device's choice too (`lib/sounds.ts`: three sets, each with a sound for
// finished, needs you and failed). What a notification says: `lib/alertText.ts`.
import { create } from "zustand";
import { ALERT_TEXT, alertNotice, type AlertKind } from "./alertText.ts";
import { DEFAULT_SOUND, isSound, playSound, type SoundId } from "./sounds.ts";

export { ALERT_TEXT, alertNotice, type AlertKind };
export type AlertMode = "both" | "sound" | "notify" | "off";

const KEY = "na:alerts";
const SOUND_KEY = "na:alert-sound";
const MODES: AlertMode[] = ["both", "sound", "notify", "off"];

function stored(): AlertMode | null {
  try {
    const v = localStorage.getItem(KEY);
    return MODES.includes(v as AlertMode) ? (v as AlertMode) : null;
  } catch {
    return null;
  }
}

function storedSound(): SoundId {
  try {
    const v = localStorage.getItem(SOUND_KEY);
    return isSound(v) ? v : DEFAULT_SOUND;
  } catch {
    return DEFAULT_SOUND;
  }
}

/** `chosen`: false until the person picks something (phones then follow their push state). */
export const useAlerts = create<{ mode: AlertMode; chosen: boolean; sound: SoundId }>()(() => ({ mode: stored() ?? "both", chosen: stored() !== null, sound: storedSound() }));

export function setAlertSound(sound: SoundId) {
  useAlerts.setState({ sound });
  try {
    localStorage.setItem(SOUND_KEY, sound);
  } catch {}
}

export function setAlertMode(mode: AlertMode) {
  useAlerts.setState({ mode, chosen: true });
  try {
    localStorage.setItem(KEY, mode);
  } catch {}
}

export const wantsSound = (m: AlertMode) => m === "both" || m === "sound";
export const wantsNotify = (m: AlertMode) => m === "both" || m === "notify";

// One audio context for the chimes. Browsers only let it play after a tap or click on the page,
// so the first one anywhere wakes it up. Between chimes it rests: a running context keeps the
// computer's audio device and a render thread busy, day and night, for silence.
let ctx: AudioContext | null = null;
let rest: ReturnType<typeof setTimeout> | undefined;
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== "running") void ctx.resume();
    restIn(1);
    return ctx;
  } catch {
    return null;
  }
}
function restIn(seconds: number) {
  clearTimeout(rest);
  rest = setTimeout(() => void ctx?.suspend().catch(() => {}), seconds * 1000);
}
// Opening it stops the page for a moment (30 ms in WebKit, 165-400 in Chromium), so the press is
// answered first. The page's permission to play outlasts the wait.
function openLater() {
  if (ctx || !wantsSound(useAlerts.getState().mode)) return;
  // iPhone and iPad only let it play when it was opened in the touch itself.
  if ("GestureEvent" in window && matchMedia("(pointer: coarse)").matches) void audio();
  else if (typeof requestIdleCallback === "function") requestIdleCallback(() => void audio(), { timeout: 900 });
  else setTimeout(() => void audio(), 400);
}
if (typeof window !== "undefined") window.addEventListener("pointerup", openLater, { capture: true });

/** The chosen sound for `kind` (or `sound`, to try one in Settings). */
export function chime(kind: AlertKind, sound: SoundId = useAlerts.getState().sound) {
  const c = audio();
  // The context's clock stands still while it wakes up, so the sound is not cut off at its start.
  if (c) restIn(playSound(c, sound, kind) - c.currentTime + 1);
}
