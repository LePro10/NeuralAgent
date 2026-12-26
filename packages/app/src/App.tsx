import type { LostInput } from "@neuralagent/protocol";
import { toast, useLayoutMode } from "@neuralagent/ui";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LaunchScreen } from "./components/LaunchScreen";
import { QuitDialog } from "./components/QuitDialog";
import { UpdateDialog } from "./components/UpdateDialog";
import { StartMoments } from "./components/tour/StartMoments";
import { AgentCatalog } from "./components/AgentCatalog";
import { CallScreen } from "./components/CallScreen";
import { rowOnScreen } from "./components/desktop/attention";
import { DesktopApp, useShownWorkspace } from "./components/desktop/DesktopApp";
import { whenPointerIsOff } from "./components/desktop/toastPlace";
import { useOpened } from "./components/workspace/stage";
import { PhoneApp } from "./components/phone/PhoneApp";
import { openSection } from "./components/SettingsPage";
import { ChangesSheet } from "./components/ChangesSheet";
import { AddWorkspaceSheet } from "./components/AddWorkspace";
import { endCall, holdCall, startCall, useCall } from "./lib/call";
import { canCall } from "./lib/callState";
import { NO_CALL } from "./lib/neural";
import { deskPlaceOf, phonePlaceOf } from "./lib/handover";
import { useLaunch } from "./lib/launch";
import { onAgentsPage } from "./lib/nav";
import { openAgentOnDesktop } from "./lib/openAgent";
import { phoneRouter, usePhoneNav } from "./lib/phoneRoute";
import { ALERT_TEXT, alertNotice, chime, useAlerts, wantsNotify, wantsSound } from "./lib/alerts";
import { alertsFor, storedScope } from "./lib/notifyScope";
import { closeSettings, openSettings, requestSettingsSection } from "./lib/settingsRoute";
import { useClient, useDaemon, usePlatform, useUi } from "./lib/store";
import type { HudCallState } from "./lib/platform";
import { isArchived } from "./lib/archive";
import { useUpdateWatch } from "./lib/updates";
import { useTrouble } from "./lib/trouble";
import { useFindAgents } from "./lib/findAgents";
import { startTheme } from "./lib/theme";

startTheme();

/** Height of the strip along the window's top edge that drags the window (macOS: the title bar's place). */
const DRAG_STRIP = 40;
const NO_DRAG = "a,button,input,textarea,select,summary,label,[role=button],[role=tab],[role=menuitem],[contenteditable=true],[data-no-drag],.xterm";

/**
 * The whole top strip drags the window, not just the few elements that carry `data-tauri-drag-region`:
 * a press on empty space within DRAG_STRIP px of the top starts the drag, a double click zooms like a native
 * title bar. Controls (buttons, fields, terminals) keep their clicks. Elements that already carry
 * `data-tauri-drag-region` are left to Tauri, which handles both gestures for them.
 */
function useWindowDrag() {
  const platform = usePlatform();
  const startDrag = platform.startDrag;
  useEffect(() => {
    if (!startDrag) return;
    const inStrip = (e: MouseEvent) => {
      const t = e.target;
      return e.clientY <= DRAG_STRIP && t instanceof Element && !t.closest(NO_DRAG) && !t.hasAttribute("data-tauri-drag-region");
    };
    const down = (e: MouseEvent) => {
      if (e.button !== 0 || e.detail > 1 || !inStrip(e)) return;
      startDrag();
    };
    const dbl = (e: MouseEvent) => {
      if (!inStrip(e)) return;
      // The same command Tauri sends for a double click on a drag region.
      const tauri = (window as unknown as { __TAURI_INTERNALS__?: { invoke: (cmd: string) => Promise<unknown> } }).__TAURI_INTERNALS__;
      void tauri?.invoke("plugin:window|internal_toggle_maximize")?.catch?.(() => {});
    };
    window.addEventListener("mousedown", down);
    window.addEventListener("dblclick", dbl);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("dblclick", dbl);
    };
  }, [startDrag]);
}

/** True once the daemon has been out of reach for `ms`: short reconnects (a phone waking up) stay invisible. */
function useLongDisconnect(ms = 2500) {
  const status = useDaemon((c) => c.status);
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (status === "open") return setLong(false);
    const t = setTimeout(() => setLong(true), ms);
    return () => clearTimeout(t);
  }, [status === "open", ms]);
  return long && status !== "open";
}

/** Typed, but not in the terminal. */
const LOST_INPUT: Record<LostInput, string> = {
  away: "What you typed while disconnected was not sent",
  restarted: "The terminal restarted while you were typing. Type the line again.",
  too_much: "Too much text to paste into a terminal (8 MB at most). Attach it as a file instead.",
};

/**
 * A window made narrow or wide again shows the other shell: it opens where the one before stood
 * (lib/handover.ts). A layout effect: the new shell never paints the place it remembered itself.
 */
function useHandover(phone: boolean, shown: string | undefined) {
  const client = useClient();
  const was = useRef(phone);
  useLayoutEffect(() => {
    if (was.current === phone) return;
    was.current = phone;
    const { workspace, setWorkspace } = useUi.getState();
    // (The remembered workspace may be gone: the one on screen counts.)
    const page = shown ?? workspace;
    if (phone) {
      phoneRouter().go(phonePlaceOf({ page, layout: page ? client.state?.layouts[page] : undefined, settings: openSection() }));
      return closeSettings();
    }
    const { tab, stack } = usePhoneNav.getState();
    const to = deskPlaceOf({ tab, stack });
    closeSettings();
    if (!to) return;
    if ("settings" in to) openSettings(to.settings ?? undefined);
    else if ("page" in to) setWorkspace(to.page);
    // A phone turned on its side only looks: which tab is in front is the computer's (lib/openAgent.ts).
    else if (window.matchMedia("(pointer: fine)").matches) openAgentOnDesktop(client, setWorkspace, to.agent);
    else {
      const ws = client.state?.sessions[to.agent]?.workspace_id;
      if (ws) setWorkspace(ws);
    }
  }, [phone, client]);
}

/**
 * The app: what every surface shares (alerts, calls, the tray, notification taps, the sheets
 * that open from anywhere), around one of two shells: the desktop window
 * (components/desktop/DesktopApp.tsx) or the phone (components/phone/PhoneApp.tsx).
 */
export function App() {
  const client = useClient();
  const platform = usePlatform();
  const status = useDaemon((c) => c.status);
  const state = useDaemon((c) => c.state);
  const disconnected = useLongDisconnect();
  const { up: launching } = useLaunch();
  const setWorkspace = useUi((u) => u.setWorkspace);
  useUpdateWatch(); // version label, Update button and dialog (lib/updates.ts)
  useTrouble(); // what the computer keeps for you could not be read or saved (lib/trouble.ts)
  useFindAgents(); // agent CLIs installed outside the app (lib/findAgents.ts)
  useWindowDrag();
  // Typed, but not in the terminal: say so, and why.
  useEffect(() => client.onLostInput((why) => toast(LOST_INPUT[why], { tone: "danger" })), [client]);
  // Phones get their own shell and router; the effects below serve both.
  const phone = useLayoutMode() === "phone";
  const phoneRef = useRef(phone);
  phoneRef.current = phone;
  const current = useShownWorkspace();
  const opened = useOpened();
  useHandover(phone, current?.id);

  // "Hey Neural": the same call as "Call Neural" (the call screen stays over any page, and the
  // window plays the answers while it is hidden). What was said with the wake word comes first.
  useEffect(() => {
    const voice = platform.voice;
    if (isArchived("neural")) return; // no calls while Neural is shelved
    return voice?.onWake(() => {
      if (canCall(client.state)) return void startCall(client, { wake: true, preroll: voice.preroll });
      toast(NO_CALL, { actionLabel: "Wake word", undo: () => requestSettingsSection("voice", "wake") });
    });
  }, [platform.voice, client]);
  // The listening pill shows a wake word call outside the window, with a hang-up button.
  const pill = useCall((c): HudCallState | null => (!c.on || !c.wake ? null : !c.ready || c.state === "connecting" ? "connecting" : c.state === "thinking" || c.state === "speaking" ? c.state : "listening"));
  useEffect(() => platform.call?.show?.(pill), [platform, pill]);
  useEffect(() => platform.call?.onHangup?.(() => endCall()), [platform]);


  // Phones: the quick tile starts a call (on the Neural page); the native side keeps it alive.
  const live = useCall((c) => c.live);
  const on = useCall((c) => c.on);
  // Told the native side about this call (at the tap: audio mode, ducking, route; again once the
  // microphone is open: the foreground service needs the permission); or it was dialled from
  // there and waits for the end.
  const told = useRef<"" | "on" | "live">("");
  const dialled = useRef(false);
  useEffect(() => {
    const want = !on ? "" : live ? "live" : "on";
    if (want && want !== told.current) {
      told.current = want;
      platform.call?.active(true);
    } else if (!want && (told.current || dialled.current)) {
      told.current = "";
      dialled.current = false;
      platform.call?.active(false);
    }
  }, [platform, live, on]);
  useEffect(
    () =>
      platform.call?.onDial((start) => {
        if (!start) return endCall();
        // Shelved: an older Android app still has the tile and waits for a call over the lock screen.
        if (isArchived("neural")) return platform.call?.active(false);
        dialled.current = true;
        // The call screen is global (it stays over any page): no need to move.
        void startCall(client);
      }),
    [platform, client],
  );
  // Android: a phone call took the sound; the call holds until it comes back.
  useEffect(() => platform.call?.onHold?.(holdCall), [platform]);

  // A tapped notification (web push, Android) opens its agent. Phones: at once, over the Agents
  // inbox (the screen shows the remembered name until the state arrives). Desktop: once the state
  // knows the session (its workspace, with its tab in front).
  const [opening, setOpening] = useState<string | null>(null);
  const open = (sid: string) => (phoneRef.current ? phoneRouter().openAgentFresh(sid) : setOpening(sid));
  useEffect(() => platform.onOpenSession?.(open), [platform]);
  useEffect(() => {
    if (!opening || !state?.sessions[opening]) return;
    setOpening(null);
    openAgentOnDesktop(client, setWorkspace, opening);
  }, [opening, state, client, setWorkspace]);

  // An agent finished, needs input or failed: sound and/or notification as this device chose
  // (lib/alerts.ts). Silent while you look at its workspace; in front but elsewhere, a small note
  // with "Open"; in the background a system notification (phones and browsers: the relay's push).
  // The Agents page: the sound only. Phones: silent on that agent's screen and on the Agents inbox (it shows there); "finished"
  // is never a note (the inbox has it); another agent that needs you is one quiet note.
  const shownWs = useRef<string | undefined>(undefined);
  shownWs.current = current?.id;
  useEffect(() => {
    const off = client.onEvent((ev) => {
      if (ev.e !== "attention") return;
      const mode = useAlerts.getState().mode;
      const s = client.state?.sessions[ev.session_id];
      const looking = platform.focused ? platform.focused() : document.visibilityState === "visible";
      if (mode === "off") return;
      // Phones and browsers: only agents this device drove, unless it chose otherwise (R24).
      if (platform.push && !alertsFor(storedScope(), ev.by, platform.push.device?.() ?? null, client.has("attention_by"))) return;
      if (phoneRef.current && looking) {
        const nav = usePhoneNav.getState();
        const top = nav.stack.at(-1);
        if ((top?.k === "agent" && top.sid === ev.session_id) || (nav.tab === "agents" && !top)) return;
      } else if (looking && s && s.workspace_id === shownWs.current) return;
      const title = s?.title ?? "Agent";
      if (wantsSound(mode)) chime(ev.kind);
      // The Agents page has the row, with its answer.
      if (looking && !phoneRef.current && onAgentsPage(useUi.getState().workspace)) return;
      if (looking) {
        // On a phone it comes loose from that agent's row (or its workspace's) and goes back there.
        whenPointerIsOff(() =>
          toast(title, {
            detail: ALERT_TEXT[ev.kind],
            about: ev.session_id,
            from: () => rowOnScreen(ev.session_id, s?.workspace_id),
            actionLabel: "Open",
            undo: () => (phoneRef.current ? phoneRouter().openAgent(ev.session_id) : setOpening(ev.session_id)),
            tone: ev.kind === "error" ? "danger" : undefined,
            desktopOnly: ev.kind === "done",
          }),
        );
      } else if (wantsNotify(mode) && !platform.push) {
        // Its name, and what it said (finished) or wants (needs you): lib/alertText.ts.
        const n = alertNotice(ev.kind, s, ev.text);
        platform.notify?.(n.title, n.body);
      }
    });
    return () => void off();
  }, [client, platform]);

  // Menu bar / tray: how many agents run, work, and wait for you.
  const agentStatuses = useMemo(() => {
    const engine = (id: string) => state?.profiles.find((p) => p.id === id)?.engine ?? "shell";
    return Object.values(state?.sessions ?? {})
      .filter((s) => s.alive && engine(s.profile_id) !== "shell" && !s.profile_id.startsWith("install:"))
      .map((s) => s.status);
  }, [state?.sessions, state?.profiles]);
  const trayCounts = [agentStatuses.length, agentStatuses.filter((s) => s === "working").length, agentStatuses.filter((s) => s === "waiting").length].join(",");
  const remoteStatus = state?.remote.status;
  const remoteOn = !remoteStatus || ["signed_out", "pending", "denied", "blocked"].includes(remoteStatus) ? null : !state?.remote.paused;
  // (Nothing before the service has told: "none works" would let Cmd+Q stop agents without a question, lib/quit.ts.)
  const known = !!state;
  useEffect(() => {
    if (!known) return;
    const [running, working, waiting] = trayCounts.split(",").map(Number);
    platform.trayStatus?.({ running, working, waiting, remote: remoteOn });
  }, [known, trayCounts, remoteOn, platform]);
  // The tray's emergency switch for remote access.
  useEffect(
    () =>
      platform.onTrayRemote?.(() => {
        const paused = client.state?.remote.paused ?? false;
        client.req({ m: "remote_enable", p: { enabled: paused } }).then(
          () => toast(paused ? "Remote access reconnected" : "Remote access disconnected"),
          (e) => toast((e as Error).message, { tone: "danger" }),
        );
      }),
    [client, platform],
  );

  // Sheets, dialogs and screens both shells share (inside the shell: it is their surface).
  const shared = (
    <>
      <LaunchScreen ready={!!state && (phone || opened)} offline={status === "offline"} />
      {state && <AgentCatalog />}
      {state && <ChangesSheet />}
      {state && <AddWorkspaceSheet />}
      <UpdateDialog />
      <QuitDialog />
      {/* What's new after an update, the welcome tour, one at a time (components/tour). */}
      {state && <StartMoments />}
      {/* A call stays on screen wherever you go meanwhile. */}
      <CallScreen />
    </>
  );

  // Behind the launch screen nothing is said; once it is gone ("Continue anyway") the window says what is wrong.
  const out = disconnected && (!!state || !launching);
  if (phone) return <PhoneApp disconnected={out}>{shared}</PhoneApp>;
  return <DesktopApp shared={shared} disconnected={out} />;
}
