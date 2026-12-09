// Settings → Calls: how Neural sounds in a call (voice and pace, kept by the computer) and, on a
// phone, whether its voice plays on the earpiece or the speaker (kept by this device).
import type { CallPreviewAudio, CallSettings } from "@neuralagent/protocol";
import { Button, PlayFillIcon, SegmentedControl, SettingRow, SettingsGroup } from "fluid-goo";
import { useState } from "react";
import { playPreview } from "../../lib/call";
import { setCallRoute, useBindCallAudio, useCallRoute, useCanPickRoute, type CallRoute } from "../../lib/callaudio";
import { useClient, usePlatform } from "../../lib/store";
import { Stack, Value, fail, useSettings } from "./kit";

const ROUTES: { value: CallRoute; label: string }[] = [
  { value: "earpiece", label: "Earpiece" },
  { value: "speaker", label: "Speaker" },
];

/** Earpiece (quiet, default) or speaker for calls with Neural; phones, and browsers that can choose. */
function CallAudio() {
  useBindCallAudio();
  const can = useCanPickRoute();
  const { route, output } = useCallRoute();
  const platform = usePlatform();
  if (!can) {
    // Computers have no earpiece; a browser on a phone cannot choose, so say so.
    return platform.kind === "web" && /Android|iPhone|iPad/.test(navigator.userAgent) ? (
      <SettingsGroup title="On this device" footer="This browser cannot pick the earpiece: calls play through the phone's current output. The NeuralAgent app for Android can.">
        <SettingRow data-setting="output" label="Neural's voice plays on" control={<Value>Follows the phone</Value>} />
      </SettingsGroup>
    ) : null;
  }
  return (
    <SettingsGroup title="On this device" footer={output === "headset" ? "A headset is connected and is used for calls." : "Earpiece is quiet, like a phone call. A connected headset is always used."}>
      <SettingRow
        data-setting="output"
        label="Neural's voice plays on"
        keywords={["earpiece", "speaker", "headset"]}
        control={<SegmentedControl aria-label="Neural's voice plays on" size="sm" options={ROUTES} value={route} onValueChange={setCallRoute} />}
      />
    </SettingsGroup>
  );
}

const SPEEDS = [
  { value: "0.95", label: "Calm" },
  { value: "1.05", label: "Normal" },
  { value: "1.15", label: "Brisk" },
];
const PITCH = [
  { value: "high" as const, label: "Higher" },
  { value: "low" as const, label: "Lower" },
];
const VOICES = [0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n + 1), "aria-label": `Voice ${n + 1}` }));

/** How Neural sounds in calls (Supertonic: five higher voices 0–4, five lower 5–9), with a preview. */
function CallVoice({ hostName }: { hostName: string | null }) {
  const client = useClient();
  const { settings } = useSettings();
  const [playing, setPlaying] = useState(false);
  if (!settings) return null;
  const call = settings.call;
  const kind = call.voice < 5 ? "high" : "low";
  const preview = async (c: CallSettings) => {
    setPlaying(true);
    try {
      const lang = navigator.language.startsWith("de") ? "de" : "en";
      const r = (await client.req({ m: "call_preview", p: { voice: c.voice, speed: c.speed, lang } })) as CallPreviewAudio;
      await playPreview(r.d, r.rate);
    } catch (e) {
      fail(e);
    } finally {
      setPlaying(false);
    }
  };
  // Every change is heard at once.
  const set = (patch: Partial<CallSettings>) => {
    const next = { ...call, ...patch };
    client.req({ m: "settings_set", p: { settings: { ...settings, call: next } } }).catch(fail);
    void preview(next);
  };
  const speed = SPEEDS.find((x) => Math.abs(Number(x.value) - call.speed) < 0.01)?.value ?? "1.05";
  return (
    <SettingsGroup data-setting="voice" title={hostName ? `Neural's voice on ${hostName}` : "Neural's voice"} footer={`Neural listens and speaks on ${hostName ?? "this computer"}; phones only send and play the audio.`}>
      <SettingRow
        label="Pitch"
        keywords={["higher", "lower", "voice"]}
        control={<SegmentedControl aria-label="Pitch" size="sm" options={PITCH} value={kind} onValueChange={(k) => set({ voice: (k === "high" ? 0 : 5) + (call.voice % 5) })} />}
      />
      <SettingRow
        label="Voice"
        control={<SegmentedControl aria-label="Voice" size="sm" options={VOICES} value={String(call.voice % 5)} onValueChange={(n) => set({ voice: (kind === "high" ? 0 : 5) + Number(n) })} />}
      />
      <SettingRow
        data-setting="pace"
        label="Pace"
        keywords={["speed", "calm", "brisk"]}
        control={<SegmentedControl aria-label="Pace" size="sm" options={SPEEDS} value={speed} onValueChange={(v) => set({ speed: Number(v) })} />}
      />
      <SettingRow
        label="Preview"
        description="Every change above is played at once"
        control={
          <Button size="sm" variant="soft" loading={playing} leadingIcon={<PlayFillIcon />} onClick={() => void preview(call)}>
            Hear it
          </Button>
        }
      />
    </SettingsGroup>
  );
}

export function CallsPanel({ hostName }: { hostName: string | null }) {
  return (
    <Stack>
      <CallVoice hostName={hostName} />
      <CallAudio />
    </Stack>
  );
}
