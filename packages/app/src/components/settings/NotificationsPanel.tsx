// Settings → Notifications: when an agent finishes, needs you or fails, this device plays a
// chime, shows a notification, both or nothing (`lib/alerts.ts`). On phones and in browsers a
// notification is a push from the relay, so choosing one turns push on or off. Which sound: three
// sets (`lib/sounds.ts`), each tried with its own buttons before choosing. Phones and browsers also
// choose which agents they hear about (`lib/notifyScope.ts`, kept on the relay): by default only the
// ones prompted on this device.
import { toast } from "@neuralagent/ui";
import { Banner, Button, PlayFillIcon, SettingRow, SettingsGroup } from "fluid-goo";
import { useEffect, useState } from "react";
import { ALERT_TEXT, chime, setAlertMode, setAlertSound, useAlerts, wantsNotify, wantsSound, type AlertKind, type AlertMode } from "../../lib/alerts";
import { NOTIFY_SCOPES, rememberScope, storedScope, type NotifyScope } from "../../lib/notifyScope";
import { SOUNDS } from "../../lib/sounds";
import type { PushState } from "../../lib/platform";
import { usePlatform } from "../../lib/store";
import { STACK, SelectRow, Stack, fail } from "./kit";

const ALERT_MODES: { value: AlertMode; label: string; description: string }[] = [
  { value: "both", label: "Sound and notification", description: "A chime, and a notification while you are elsewhere" },
  { value: "sound", label: "Sound only", description: "A chime while NeuralAgent is open" },
  { value: "notify", label: "Notification only", description: "Silent notifications" },
  { value: "off", label: "Nothing", description: "Look at Agents to see what changed" },
];

/** What the last look at this device's push said, so a second visit starts with the truth. */
let seen: PushState | undefined;

/** The word at the end of the row: what really arrives. Blocked notifications are not "On", and nothing is said before this device was asked. */
export function useAlertsSummary(): string | undefined {
  const push = usePlatform().push;
  const { mode, chosen } = useAlerts();
  const [st, setSt] = useState(seen);
  useEffect(() => {
    void push?.state().then((s) => setSt((seen = s)), () => {});
  }, [push, mode]);
  if (push && !st) return undefined;
  const sound = !chosen || wantsSound(mode);
  const m: AlertMode = push && (!chosen || wantsNotify(mode)) ? (st === "on" ? (sound ? "both" : "notify") : sound ? "sound" : "off") : mode;
  return m === "both" ? "On" : m === "sound" ? "Sound only" : m === "notify" ? "Silent" : "Off";
}

/** The preview buttons: each kind of alert, in the order they usually come. */
const KINDS: { kind: AlertKind; label: string }[] = [
  { kind: "done", label: "Finished" },
  { kind: "waiting", label: "Needs you" },
  { kind: "error", label: "Failed" },
];

export function NotificationsPanel() {
  const platform = usePlatform();
  const { mode, chosen, sound } = useAlerts();
  const push = platform.push;
  const [pushState, setPushState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<NotifyScope>(storedScope);
  const closed = platform.kind === "android" ? "the app is closed" : "this page is closed";
  useEffect(() => {
    if (!push) return;
    const look = () =>
      void push.state().then((st) => {
        setPushState(st);
        // Before anything was picked here, follow what this device already had.
        if (!chosen) setAlertMode(st === "on" ? "both" : "sound");
      });
    look();
    // Back from the phone's settings: what was allowed there shows here.
    const back = () => document.visibilityState === "visible" && look();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [push, chosen]);
  useEffect(() => push?.silent?.(!wantsSound(mode)), [push, mode]);
  useEffect(() => {
    void push?.scope
      ?.get()
      .then((s) => {
        setScope(s);
        rememberScope(s);
      })
      .catch(() => {});
  }, [push]);
  const pickScope = async (s: NotifyScope) => {
    if (!push?.scope) return;
    const before = scope;
    setScope(s);
    try {
      const saved = await push.scope.set(s);
      setScope(saved);
      rememberScope(saved);
    } catch (e) {
      setScope(before);
      fail(e);
    }
  };

  const pick = async (m: AlertMode) => {
    if (busy) return;
    if (!push) return setAlertMode(m);
    // Phones and browsers: a notification is a push from the relay, so this turns it on or off.
    setBusy(true);
    try {
      const st = wantsNotify(m) ? await push.enable() : pushState === "on" ? await push.disable() : pushState;
      setPushState(st);
      // Notifications could not be turned on (blocked, needs the Home Screen): keep the sound part.
      setAlertMode(wantsNotify(m) && st !== "on" ? (wantsSound(m) ? "sound" : "off") : m);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const test = () => {
    if (wantsSound(mode)) chime("done");
    if (wantsNotify(mode) && !push) platform.notify?.("NeuralAgent", `Test: ${ALERT_TEXT.done}`);
    if (mode === "off") toast("Alerts are off on this device");
  };

  // Why notifications cannot be on here, and what to do about it.
  const blocked: Partial<Record<PushState, string>> = {
    denied:
      platform.kind === "android"
        ? "Notifications are off for NeuralAgent. Turn them on in Android Settings → Apps → NeuralAgent → Notifications."
        : "Notifications are blocked for this site. Allow them in the browser's site settings.",
    install: "On iPhone and iPad, notifications only work after Share → Add to Home Screen. Open NeuralAgent from the Home Screen, then choose here again.",
    unsupported: platform.kind === "android" ? "This build of the app cannot receive notifications." : "This browser cannot show notifications from a closed page.",
  };
  const note = pushState ? blocked[pushState] : undefined;
  // An app from before this cannot open them: then the way there, in words.
  const openSettings = pushState === "denied" ? push?.openSettings : undefined;
  const [byHand, setByHand] = useState(false);
  return (
    <Stack>
      {note && (
        <Banner
          tone="warning"
          title={openSettings ? "Notifications are off for NeuralAgent" : "Notifications are not available here"}
          actions={
            openSettings && !byHand ? (
              <Button size="sm" variant="soft" onClick={() => openSettings().catch(() => setByHand(true))}>
                Open settings
              </Button>
            ) : undefined
          }
        >
          {openSettings && !byHand ? "Allow them in the phone's settings, then choose here again." : note}
        </Banner>
      )}
      <SettingsGroup
        footer={
          (push ? `Notifications also arrive while ${closed}. ` : "Shown while NeuralAgent is in the background. ") + "This choice is for this device only."
        }
      >
        <SelectRow
          stack
          anchor="alerts"
          label="When an agent finishes, needs you or fails"
          keywords={["sound", "chime", "push", "notification"]}
          value={mode}
          options={ALERT_MODES}
          disabled={busy}
          onChange={(m) => void pick(m)}
        />
        {push?.scope && (
          <SelectRow
            stack
            anchor="notify-scope"
            label="Notify me about"
            keywords={["which agents", "phone", "prompted", "only mine", "all agents"]}
            value={scope}
            options={NOTIFY_SCOPES}
            disabled={mode === "off"}
            onChange={(s) => void pickScope(s)}
          />
        )}
        <SettingRow
          data-setting="test"
          label="Test alert"
          description="Plays what you chose above"
          keywords={["try", "sound", "chime"]}
          control={
            <Button size="sm" variant="soft" leadingIcon={<PlayFillIcon />} onClick={test}>
              Try it
            </Button>
          }
        />
      </SettingsGroup>
      <SettingsGroup title="Sound">
        <SelectRow
          stack
          anchor="sound"
          label="Alert sound"
          keywords={["sound", "chime", "tone", "glass", "drop", "bell"]}
          value={sound}
          options={SOUNDS}
          onChange={(s) => {
            setAlertSound(s);
            chime("done", s);
          }}
        />
        <SettingRow
          data-setting="sound-preview"
          className={STACK}
          label="Listen"
          keywords={["preview", "play", "sound"]}
          control={
            <span className="na-set-controls na-set-listen">
              {KINDS.map((k) => (
                <Button key={k.kind} size="sm" variant="soft" leadingIcon={<PlayFillIcon />} onClick={() => chime(k.kind, sound)}>
                  {k.label}
                </Button>
              ))}
            </span>
          }
        />
      </SettingsGroup>
    </Stack>
  );
}
