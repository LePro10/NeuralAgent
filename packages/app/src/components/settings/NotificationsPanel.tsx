// Settings → Notifications: when an agent finishes, needs you or fails, this device plays a
// chime, shows a notification, both or nothing (`lib/alerts.ts`). On phones and in browsers a
// notification is a push from the relay, so choosing one turns push on or off.
import { toast } from "@neuralagent/ui";
import { Banner, Button, PlayFillIcon, SettingRow, SettingsGroup } from "fluid-goo";
import { useEffect, useState } from "react";
import { ALERT_TEXT, chime, setAlertMode, useAlerts, wantsNotify, wantsSound, type AlertMode } from "../../lib/alerts";
import type { PushState } from "../../lib/platform";
import { usePlatform } from "../../lib/store";
import { SelectRow, Stack, fail } from "./kit";

const ALERT_MODES: { value: AlertMode; label: string; description: string }[] = [
  { value: "both", label: "Sound and notification", description: "A chime, and a notification while you are elsewhere" },
  { value: "sound", label: "Sound only", description: "A chime while NeuralAgent is open" },
  { value: "notify", label: "Notification only", description: "Silent notifications" },
  { value: "off", label: "Nothing", description: "Look at Agents to see what changed" },
];

export function alertsSummary(): string {
  const m = useAlerts.getState().mode;
  return m === "both" ? "On" : m === "sound" ? "Sound only" : m === "notify" ? "Silent" : "Off";
}

export function NotificationsPanel() {
  const platform = usePlatform();
  const { mode, chosen } = useAlerts();
  const push = platform.push;
  const [pushState, setPushState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const closed = platform.kind === "android" ? "the app is closed" : "this page is closed";
  useEffect(() => {
    if (!push) return;
    void push.state().then((st) => {
      setPushState(st);
      // Before anything was picked here, follow what this device already had.
      if (!chosen) setAlertMode(st === "on" ? "both" : "sound");
    });
  }, [push, chosen]);
  useEffect(() => push?.silent?.(!wantsSound(mode)), [push, mode]);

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
  return (
    <Stack>
      {note && (
        <Banner tone="warning" title="Notifications are not available here">
          {note}
        </Banner>
      )}
      <SettingsGroup
        footer={
          (push ? `Notifications also arrive while ${closed}. ` : "Notifications show while NeuralAgent is in the background. ") +
          "No sound while you are looking at that agent. Only this device: your other devices keep their own choice."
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
    </Stack>
  );
}
