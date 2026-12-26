import type { Connect } from "@neuralagent/protocol";
import type { ReactNode } from "react";
import type { CallAudioApi } from "./callaudio";
import type { CallHold } from "./callState";
import type { NotifyScope } from "./notifyScope";
import type { VoiceApi } from "./voice";

/** What the desktop's listening pill shows during a "Hey Neural" call. */
export type HudCallState = "connecting" | "listening" | "thinking" | "speaking";

/** Push on this device: "install" means iPhone/iPad must add the page to the Home Screen first. */
export type PushState = "unsupported" | "install" | "denied" | "off" | "on";

/** What the shell around the shared app provides (Tauri window, browser/PWA, Android). */
export interface Platform {
  kind: "desktop" | "web" | "android";
  /** Device name shown to other clients. */
  clientName: string;
  connect: Connect;
  /** Native folder picker; absent on remote clients (they browse via the daemon). */
  pickFolder?: () => Promise<string | null>;
  openExternal: (url: string) => void;
  notify?: (title: string, body: string) => void;
  /** Window is focused (for notification decisions). */
  focused?: () => boolean;
  /** macOS draws traffic lights over the content at the top left. */
  trafficLights?: boolean;
  startDrag?: () => void;
  /** Agent counts for the menu bar / tray icon (desktop only). */
  /** `remote`: null when there is no approved account, else whether it is connected. */
  trayStatus?: (counts: { running: number; working: number; waiting: number; remote: boolean | null }) => void;
  /** "Disconnect remote" / "Reconnect remote" was picked in the tray menu. */
  onTrayRemote?: (cb: () => void) => () => void;
  /**
   * macOS app: quitting stops the agents, so the shell asks first (src-tauri/src/quit.rs, components/QuitDialog.tsx).
   * `answer`: "asked" when the question is on the screen, then "stop" or "keep" the agents; both quit.
   */
  quit?: { onAsk: (cb: () => void) => () => void; answer: (what: "asked" | "stop" | "keep") => void };
  /** Remote clients: their own account page (which computer, devices, sign out) in place of the desktop's Remote page. */
  account?: { label: string; render: () => ReactNode };
  /**
   * Phones and browsers: notifications come as pushes from the relay, also while the page is closed.
   * `silent`: pushes without a sound (when this device's alerts have sound off).
   */
  push?: {
    state: () => Promise<PushState>;
    enable: () => Promise<PushState>;
    disable: () => Promise<PushState>;
    silent?: (on: boolean) => void;
    /** Which agents wake this device, kept on the relay so a closed app gets it right (R24). */
    scope?: { get: () => Promise<NotifyScope>; set: (s: NotifyScope) => Promise<NotifyScope> };
    /** Opens the phone's settings for this app's notifications; rejects where it cannot. */
    openSettings?: () => Promise<void>;
    /** This device's relay id: attention events say which device drove the agent (`by`). */
    device?: () => string | null;
  };
  /** A notification was tapped: show this agent. Requests may arrive before the state has loaded. */
  onOpenSession?: (cb: (sid: string) => void) => () => void;
  /** Phones: a call with Neural keeps the microphone on with the screen locked (Android). */
  call?: {
    /** Android: earpiece/speaker control; absent in browsers (they use `setSinkId` where possible). */
    audio?: CallAudioApi;
    /** The call has the microphone (true) or ended (false). */
    active: (on: boolean) => void;
    /** "Call Neural" was picked outside the page (quick tile, notification): start or end a call. */
    onDial: (cb: (start: boolean) => void) => () => void;
    /**
     * Android: another app took the sound (`phone`: a phone call, it comes back by itself;
     * `other`: an app that keeps it) or gave it back (`null`). The call is on hold meanwhile.
     */
    onHold?: (cb: (held: CallHold | null) => void) => () => void;
    /** Android: take the sound back for a held call; false while another app still has it. */
    resume?: () => Promise<boolean>;
    /**
     * Desktop: what a "Hey Neural" call does now, for the listening pill outside the window
     * (`null` when it ended); `onHangup` is its hang-up button.
     */
    show?: (state: HudCallState | null) => void;
    onHangup?: (cb: () => void) => () => void;
  };
  /** Local dictation and wake word (desktop only). */
  voice?: VoiceApi;
  /** App updates (desktop only). */
  updates?: UpdateApi;
  /** Web remote / Android shell: a newer web build is deployed on the relay (reload to update). See lib/updates.ts. */
  webUpdate?: WebUpdateApi;
  /** Native shells: the image on the system clipboard (the WebView cannot always read it), or null. */
  readClipboardImage?: () => Promise<File | null>;
  /** Desktop (the host is this machine): open a file with its default app / show it in Finder (Files, D67). */
  openPath?: (path: string) => Promise<void>;
  revealPath?: (path: string) => Promise<void>;
  /** Android: hand a file from the computer to another app (open with, save, send). Browsers download instead. */
  shareFile?: (file: { name: string; type: string; data: Blob }) => Promise<void>;
  /** Native shells: put text on the system clipboard (Android WebViews may refuse navigator.clipboard). */
  copyText?: (text: string) => Promise<void>;
  /** Native shells: the text on the system clipboard (WebKit would ask with its own "Paste" bubble). */
  readClipboardText?: () => Promise<string | null>;
  /**
   * Desktop (Tauri swallows OS file drops before the page sees them): files dropped on the window,
   * as local paths with the drop position in CSS pixels.
   */
  onFileDrop?: (cb: (drop: { paths: string[]; x: number; y: number }) => void) => () => void;
  /**
   * Desktop: scale the whole window's web view (interface size, 1 = 100%). Present only where the
   * app owns zoom; browsers keep their own page zoom (lib/zoom.ts).
   */
  zoom?: (scale: number) => Promise<void> | void;
  /** Desktop: OS permissions and autostart of this computer (Settings → System, D58-D60). */
  system?: SystemApi;
}

export type PermissionState = "granted" | "missing" | "denied" | "unknown";

export interface SystemPermission {
  /** `full_disk_access` | `accessibility` | `microphone` | `screen_recording` | `automation`. */
  id: string;
  title: string;
  /** What it is for, in one sentence. */
  detail: string;
  state: PermissionState;
  /** Without it, remote work stops at a dialog on the computer's screen. */
  remote: boolean;
  optional: boolean;
}

export type ServiceStart = "off" | "login" | "boot";

export interface SystemAutostart {
  /** When the background service starts by itself. */
  service: ServiceStart;
  /** Open the window at login too. */
  window: boolean;
}

export interface SystemStatus {
  os: "macos" | "windows" | "linux" | string;
  permissions: SystemPermission[];
  autostart: SystemAutostart;
  /** Autostart cannot point at this copy of the app (run from a download or disk image). */
  blocked?: string;
  /** Autostart pointed at another copy of the app and was set again. */
  stale: boolean;
}

export interface SystemApi {
  status: () => Promise<SystemStatus>;
  /** Asks the OS (a dialog where it has one) or opens the right Settings pane. */
  request: (id: string) => Promise<void>;
  /** Opens the Settings pane for this permission. */
  open: (id: string) => Promise<void>;
  /** Forgets a stale entry (on in Settings but not working) and asks again. */
  repair: (id: string) => Promise<void>;
  /** "boot" asks for the administrator password once. */
  setAutostart: (a: SystemAutostart) => Promise<SystemStatus>;
}

export interface UpdateInfo {
  version: string;
  current: string;
  notes?: string | null;
}

export interface UpdateApi {
  /** This app's version and the running service's (older until agents are done after an update). */
  versions: () => Promise<{ app: string; service: string }>;
  /** null: up to date. */
  check: () => Promise<UpdateInfo | null>;
  /** Downloads, installs and restarts the app; agents keep running. */
  install: () => Promise<void>;
  onProgress: (cb: (p: { done: number; total: number | null }) => void) => () => void;
  /** All release notes (CHANGELOG.md as served by the relay's /changelog.json), newest first. */
  changelog?: () => Promise<ChangelogEntry[]>;
  /** The switch to this version's background service after an update (it waits until no agent runs). */
  service?: ServiceSwitchApi;
}

/** One version's notes (scripts/changelog.mjs). */
export interface ChangelogEntry {
  version: string;
  date: string | null;
  unreleased?: boolean;
  summary: string;
  groups: { title: string; items: string[] }[];
}

export interface ServiceSwitch {
  /** Version of the service the app talks to ("" until connected). */
  version: string;
  /** Agents or terminals are still running on the old service: the switch waits for them. */
  waiting: boolean;
  /** The user asked for the switch as soon as nothing works. */
  scheduled: boolean;
  switching: boolean;
  /** The last switch failed (it is not retried by itself). */
  error: string | null;
}

export interface ServiceSwitchApi {
  get: () => ServiceSwitch;
  subscribe: (cb: () => void) => () => void;
  /** Try the switch again (only does something once no agent runs). */
  retry: () => void;
  /** Switch now: running agents stop for a few seconds and carry on in their conversations. */
  now: () => void;
  /** Switch by itself as soon as nothing works, or not (false). */
  whenIdle: (on: boolean) => void;
}

export interface WebUpdateApi {
  /** The version and build id of the page that is running. */
  current: { version: string; build: string };
  /** The deployed build (`/version.json`), or null when unknown. */
  deployed: () => Promise<{ version: string; build: string } | null>;
  changelog: () => Promise<ChangelogEntry[]>;
  /** Loads the new build. */
  reload: () => void;
}
