// Settings → Voice: dictation, the wake word and the voice models of the computer. On the
// desktop the app asks its own voice engine; from a phone the same goes through the daemon to the
// computer's app (which has to be open for dictation and the wake word).
import type { DaemonClient, ModelInfo } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { Badge, Banner, Button, DownloadIcon, Progress, SegmentedControl, SettingRow, SettingsGroup, Skeleton, TrashIcon } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { isArchived } from "../../lib/archive";
import { useHostModels, useHostVoice } from "../../lib/host";
import { canCall } from "../../lib/callState";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { DUCK_LEVELS, HOTKEYS, megabytes, type DuckApp, type VoiceApi, type VoiceConfig, type VoiceStatus } from "../../lib/voice";
import { DictationHistory, useVoiceStatus } from "./DictationHistory";
import { Controls, Fold, Stack, SwitchRow, fail, useConfirm } from "./kit";
import { useSettingsNav } from "./nav";
import { useKept } from "../../lib/kept";
import type { SystemStatus } from "../../lib/platform";
import { KEPT } from "./warm";

/** Neural is shelved (lib/archive.ts): no wake word, no calls, so nothing here speaks of them. */
const shelved = isArchived("neural");
/** Models only the wake word and calls use: offered no more, but one that is there can be deleted. */
const CALL_MODELS = ["wake", "vad", "supertonic"];

export function VoicePanel({ mac, hostName }: { mac: boolean; hostName: string | null }) {
  const client = useClient();
  const platform = usePlatform();
  const models = useHostModels(client);
  const { api, appClosed } = useHostVoice(client, platform.voice);
  const status = useVoiceStatus(api);
  const where = hostName ? ` on ${hostName}` : "";
  return (
    <Stack>
      {appClosed && (
        <Banner tone="warning" title={`NeuralAgent is not open${where}`}>
          Dictation runs in the app. Open it there to change these settings.
        </Banner>
      )}
      {api && status && <VoiceControls api={api} status={status} models={models ?? []} mac={mac} hostName={hostName} />}
      <VoiceModels client={client} models={models} hostName={hostName} />
    </Stack>
  );
}

/** Recordings one "Learn my voice" round asks for. */
const LEARN_TAKES = 3;

function VoiceControls({ api, status, models, mac, hostName }: { api: VoiceApi; status: VoiceStatus; models: ModelInfo[]; mac: boolean; hostName: string | null }) {
  const nav = useSettingsNav();
  const [learning, setLearning] = useState(false);
  const { config } = status;
  const installed = (id: string) => models.find((m) => m.id === id)?.installed ?? false;
  const set = (patch: Partial<VoiceConfig>) => api.set({ ...config, ...patch }).catch(fail);
  const mic = hostName ? `${hostName}'s microphone` : "the microphone";
  const calls = useDaemon((c) => !shelved && canCall(c.state));
  // Guided "Learn my voice": three takes in a row (more after a miss), started by the Record
  // button or when the wake word is switched on with fewer than three recordings learned.
  const [take, setTake] = useState(0);
  const stop = useRef(false);
  const learn = async () => {
    if (learning) {
      stop.current = true; // after the take that is running
      return;
    }
    stop.current = false;
    setLearning(true);
    let done = 0;
    let misses = 0;
    try {
      while (done < LEARN_TAKES && misses < 3 && !stop.current) {
        setTake(done + 1);
        try {
          await api.learn();
          done++;
        } catch (e) {
          misses++;
          if (misses >= 3) fail(e);
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      if (done > 0) toast(done >= LEARN_TAKES ? "Neural knows your voice now." : `Learned ${done} of ${LEARN_TAKES}. Record again for the rest.`, { tone: "success" });
    } finally {
      setLearning(false);
      setTake(0);
    }
  };
  // What dictation still waits for: said before and after it is switched on.
  const [system] = useKept<SystemStatus>(useClient(), KEPT.status);
  const parakeet = models.find((m) => m.id === "parakeet");
  const needs =
    parakeet && !parakeet.installed
      ? parakeet.progress != null
        ? `Ready as soon as ${parakeet.name} is here`
        : `Needs ${parakeet.name}: download it below`
      : system?.permissions.some((p) => p.id === "microphone" && p.state === "denied")
        ? "The microphone is not allowed: see System"
        : undefined;
  const wakeReady = installed("wake") && installed("vad") && installed("parakeet");
  return (
    <>
      {status.error && (
        <Banner tone="warning" title="Voice has a problem">
          {status.error}
        </Banner>
      )}
      <SettingsGroup
        title="Dictation"
        footer={`Hold the shortcut, speak, let go: the words are typed where the cursor is, in any app. Speech never leaves ${hostName ?? "this computer"}.`}
      >
        <SwitchRow
          anchor="dictation"
          label="Hold to dictate"
          description={needs ?? (status.activity === "listening" ? "Listening…" : status.activity === "transcribing" ? "Writing…" : status.last_text ? `Last: ${status.last_text}` : undefined)}
          keywords={["dictation", "speech", "microphone"]}
          checked={config.dictation}
          onChange={(dictation) => void set({ dictation })}
        />
        <SettingRow
          label="Shortcut"
          keywords={["hotkey", "key"]}
          control={<SegmentedControl aria-label="Shortcut" size="sm" value={config.hotkey} options={HOTKEYS.map((h) => ({ value: h.value, label: mac ? h.mac : h.other }))} onValueChange={(hotkey) => void set({ hotkey })} />}
        />
        {api.history && (
          <SettingRow
            data-setting="history"
            label="Recent dictations"
            description="The last 50"
            keywords={["history", "lost", "copy"]}
            onClick={() => nav.push("history", "Recent dictations", <DictationHistory />)}
          />
        )}
      </SettingsGroup>

      {/* Without a model a call could only fail: then there is only the way to turn it off. */}
      {!shelved && (calls || config.wake_word) && <SettingsGroup title="Wake word" footer={calls ? "“Hey Neural” starts a call with Neural. It hangs up by itself when it stays quiet." : undefined}>
        <SwitchRow
          anchor="wake"
          label="Listen for “Hey Neural”"
          description={!calls ? "Neural has no model yet, so it cannot take calls" : status.activity === "awake" ? "In a call with Neural…" : !wakeReady ? "Needs the voice models below" : undefined}
          keywords={["wake word", "hey neural"]}
          checked={config.wake_word}
          disabled={!wakeReady && !config.wake_word}
          onChange={(wake_word) => {
            void set({ wake_word });
            if (wake_word && config.learned.length < LEARN_TAKES && !learning) void learn();
          }}
        />
        {calls && <SettingRow
          label="Learn my voice"
          description={
            learning
              ? `Say “Hey Neural” into ${mic}, the way you usually would (${take} of ${LEARN_TAKES})…`
              : config.learned.length > 0
                ? `${config.learned.length} recordings. More help, near and far.`
                : "Say “Hey Neural” three times"
          }
          control={
            <Controls>
              {config.learned.length > 0 && (
                <Button size="sm" variant="ghost" onClick={() => void set({ learned: [] })}>
                  Forget
                </Button>
              )}
              <Button size="sm" variant="soft" disabled={!installed("wake") || !installed("vad")} onClick={() => void learn()}>
                {learning ? "Stop" : "Record"}
              </Button>
            </Controls>
          }
        />}
      </SettingsGroup>}
      <OtherAudio api={api} config={config} set={set} mac={mac} calls={calls} />
    </>
  );
}

/**
 * "Lower other audio while I talk" (desktop `duck.rs`). Music keeps playing quietly while the user
 * dictates, after "Hey Neural" and in calls. The Music/Spotify row exists only on the Mac itself
 * (`duckApps`): its Allow button shows a macOS prompt, which must never pop up from a remote.
 */
function OtherAudio({ api, config, set, mac, calls }: { api: VoiceApi; config: VoiceConfig; set: (p: Partial<VoiceConfig>) => void; mac: boolean; calls: boolean }) {
  // Hosts before this setting do not send it: hide the block instead of a switch that does nothing.
  if (config.duck === undefined) return null;
  const on = config.duck;
  const level = String(config.duck_level ?? 20);
  return (
    <SettingsGroup
      title="Other audio"
      footer={`Music and videos play quietly while you dictate${calls ? " or are in a call" : ""}, and come back after.`}
    >
      <SwitchRow anchor="duck" label="Lower other audio while I talk" keywords={["music", "volume", "duck"]} checked={on} onChange={(duck) => set({ duck })} />
      <Fold open={on}>
        <SettingRow
          label="Down to"
          control={<SegmentedControl aria-label="Down to" size="sm" value={level} options={DUCK_LEVELS.map((l) => ({ value: String(l), label: `${l} %` }))} onValueChange={(v) => set({ duck_level: Number(v) })} />}
        />
        {calls && mac && api.duckApps && <CallPlayers api={api} />}
      </Fold>
    </SettingsGroup>
  );
}

function CallPlayers({ api }: { api: VoiceApi }) {
  const [apps, setApps] = useState<DuckApp[] | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    api.duckApps?.().then(setApps, () => {});
  }, [api]);
  if (!apps) return null;
  const named = (access: DuckApp["access"]) => apps.filter((a) => a.access === access).map((a) => a.name);
  const [allowed, denied, closed] = [named("allowed"), named("denied"), named("closed")];
  const open = apps.some((a) => a.access === "ask" || a.access === "closed");
  const detail = [
    allowed.length > 0 && `Allowed for ${allowed.join(" and ")}.`,
    denied.length > 0 && `Turned off for ${denied.join(" and ")} in System Settings → Privacy & Security → Automation.`,
    apps.some((a) => a.access === "ask") ? "Press Allow and confirm in the macOS prompt." : open && `Open ${closed.join(" or ")}, then press Allow (macOS asks once per app).`,
  ]
    .filter(Boolean)
    .join(" ");
  // Also re-checks: a player opened since this page loaded can be asked now.
  const allow = async () => {
    setAsking(true);
    try {
      setApps((await api.allowDuckApps?.()) ?? apps);
    } catch (e) {
      fail(e);
    } finally {
      setAsking(false);
    }
  };
  return (
    <SettingRow
      label="Music and Spotify in calls"
      description={detail}
      control={
        open ? (
          <Button size="sm" variant="soft" loading={asking} onClick={() => void allow()}>
            Allow
          </Button>
        ) : undefined
      }
    />
  );
}

function VoiceModels({ client, models, hostName }: { client: DaemonClient; models: ModelInfo[] | null; hostName: string | null }) {
  const [confirm, confirming] = useConfirm();
  // The wake word starts a call: where nobody can call, its model is only there to be deleted.
  const calls = useDaemon((c) => !shelved && canCall(c.state));
  const shown = (models ?? []).filter((m) => m.installed || (shelved ? !CALL_MODELS.includes(m.id) : m.id !== "wake" || calls));
  if (!models)
    return (
      <SettingsGroup title="Voice models">
        <div className="na-set-block">
          <Skeleton lines={8} label="Loading the voice models" />
        </div>
      </SettingsGroup>
    );
  return (
    <SettingsGroup
      data-setting="models"
      title="Voice models"
      footer={`They run on ${hostName ?? "this computer"}.`}
    >
      {shown.map((m) => (
        <SettingRow
          key={m.id}
          label={m.name}
          description={m.error ? `The download failed: ${m.error}` : `${shelved && CALL_MODELS.includes(m.id) ? "Not used any more, you can delete it" : m.purpose} · ${megabytes(m.size)}`}
          control={
            m.progress != null ? (
              <Progress className="na-set-progress" size="sm" max={1} value={m.progress} aria-label={`Downloading ${m.name}`} valueLabel={`${Math.round(m.progress * 100)} %`} showValue />
            ) : m.installed ? (
              <Controls>
                <Badge tone="success">Installed</Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${m.name}`}
                  leadingIcon={<TrashIcon />}
                  onClick={() =>
                    confirm({
                      title: `Delete ${m.name}?`,
                      message: "You can download it again any time.",
                      label: "Delete",
                      run: () => client.req({ m: "host_model_delete", p: { id: m.id } }),
                    })
                  }
                />
              </Controls>
            ) : (
              <Button size="sm" variant="soft" leadingIcon={<DownloadIcon />} onClick={() => client.req({ m: "host_model_download", p: { id: m.id } }).catch(fail)}>
                {m.error ? "Retry" : "Download"}
              </Button>
            )
          }
        />
      ))}
      {confirming}
    </SettingsGroup>
  );
}
