// Settings → System (D58-D60): the computer's permissions, how NeuralAgent starts, whether the
// computer stays awake for agents, and (one level down) the background service. On the desktop the
// app asks the OS itself (platform.system, src-tauri/src/system.rs); phones and browsers see the
// same through the daemon: `host_system` for the service and `host_ui` "system.status" (answered
// by the desktop app while it is open) for permissions.
import type { DaemonClient, HostSystem, KeepAwake } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { Badge, Banner, Button, EmptyState, LaptopIcon, Menu, SettingRow, SettingsGroup, Skeleton } from "fluid-goo";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PermissionState, ServiceStart, SystemApi, SystemAutostart, SystemPermission, SystemStatus } from "../../lib/platform";
import { useClient, usePlatform } from "../../lib/store";
import { ago } from "../../lib/time";
import { Controls, SelectRow, Stack, SwitchRow, Value, fail, useConfirm, useSettings } from "./kit";
import { useSettingsNav } from "./nav";

const STATE: Record<PermissionState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  granted: { label: "On", tone: "success" },
  missing: { label: "Off", tone: "warning" },
  denied: { label: "Denied", tone: "danger" },
  unknown: { label: "Check", tone: "neutral" },
};

/** The permissions still to switch on, in the order the guided setup walks them. */
export const toSetUp = (s: SystemStatus | null) => (s?.permissions ?? []).filter((p) => !p.optional && p.state !== "granted" && p.state !== "unknown");

/** Settings row value: "2 missing" or nothing. */
export function systemSummary(s: SystemStatus | null): string | undefined {
  const n = toSetUp(s).length;
  return n ? `${n} missing` : undefined;
}

/** The OS status, live: polled while the panel shows (and faster during the guided setup). */
function useSystemStatus(client: DaemonClient, local: SystemApi | undefined, fast: boolean) {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [appClosed, setAppClosed] = useState(false);
  const load = useCallback(async () => {
    try {
      const s = local ? await local.status() : await client.req<SystemStatus>({ m: "host_ui", p: { op: "system.status" } });
      setStatus(s);
      setAppClosed(false);
    } catch (e) {
      if (local) fail(e);
      else setAppClosed(true);
    }
  }, [client, local]);
  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), fast ? 1500 : 6000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load, fast]);
  return { status, setStatus, appClosed, reload: load };
}

/** How the service runs (`host_system`); null for a daemon that does not know it. */
function useHostSystem(client: DaemonClient) {
  const [info, setInfo] = useState<HostSystem | null>(null);
  const load = useCallback(() => {
    if (!client.has("host_system")) return setInfo(null);
    client.req<HostSystem>({ m: "host_system" }).then(setInfo, () => setInfo(null));
  }, [client]);
  useEffect(() => {
    load();
    const off = client.onHello(load);
    const t = setInterval(load, 15_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [client, load]);
  return { info, reload: load };
}

async function restartService(client: DaemonClient, reload: () => void) {
  try {
    await client.req({ m: "host_restart" });
    toast("Restarting the service…");
    setTimeout(reload, 6000);
  } catch (e) {
    fail(e);
  }
}

export function SystemPanel({ hostName }: { hostName?: string }) {
  const platform = usePlatform();
  const client = useClient();
  const nav = useSettingsNav();
  const local = platform.system;
  const [guide, setGuide] = useState<string[] | null>(null);
  const { status, setStatus, appClosed } = useSystemStatus(client, local, !!guide);
  const { info, reload: reloadHost } = useHostSystem(client);
  const host = hostName ?? "this computer";

  return (
    <Stack>
      {/* Here the list below says it already; an older service's warning still matters. */}
      {(!local || !info?.host_mode) &&
        info?.warnings.map((w) => (
          <Banner key={w} tone="warning">
            {w}
          </Banner>
        ))}
      {guide && local && status && (
        <Guide api={local} status={status} ids={guide} onDone={() => setGuide(null)} onRestart={() => void restartService(client, reloadHost)} canRestart={!!info?.can_restart} />
      )}
      <Permissions status={status} api={local} host={host} appClosed={appClosed} onGuide={() => setGuide(toSetUp(status).map((p) => p.id))} guiding={!!guide} />
      {status && <Autostart status={status} api={local} onChange={setStatus} />}
      <Power />
      {info && (
        <SettingsGroup>
          <SettingRow
            data-setting="service"
            label="Background service"
            description="Keeps your agents running when the window is closed"
            detail={`Running since ${ago(info.started_at)}`}
            keywords={["daemon", "restart", "service"]}
            onClick={() => nav.push("service", "Background service", <ServiceDetail hostName={hostName} />)}
          />
        </SettingsGroup>
      )}
    </Stack>
  );
}

function Permissions({ status, api, host, appClosed, onGuide, guiding }: { status: SystemStatus | null; api?: SystemApi; host: string; appClosed: boolean; onGuide: () => void; guiding: boolean }) {
  const [confirm, confirming] = useConfirm();
  if (!status) {
    if (!api && appClosed)
      return (
        <SettingsGroup data-setting="permissions" title="Permissions">
          <EmptyState size="sm" icon={<LaptopIcon />} title="NeuralAgent is not open on the computer" description={`Open it on ${host} to see which permissions are on.`} />
        </SettingsGroup>
      );
    return (
      <SettingsGroup title="Permissions">
        <div className="na-set-block">
          <Skeleton lines={3} label="Checking permissions" />
        </div>
      </SettingsGroup>
    );
  }
  if (!status.permissions.length) return null;
  const missing = toSetUp(status);
  const remote = !api;
  const repair = (p: SystemPermission) =>
    confirm({
      title: `Repair ${p.title}?`,
      message: "NeuralAgent's entry is removed from System Settings and macOS asks again. Switch it on in the window that opens.",
      label: "Repair",
      safe: true,
      run: () => api?.repair(p.id),
    });
  return (
    <>
      {missing.length > 0 && !guiding && (
        <Banner
          tone="warning"
          title={`${missing.length} permission${missing.length > 1 ? "s" : ""} missing`}
          actions={
            remote ? undefined : (
              <Button size="sm" onClick={onGuide}>
                Set up
              </Button>
            )
          }
        >
          {remote ? "macOS only lets you switch these on at the computer itself: Settings → System → “Set up”." : "One step at a time: each opens the right place in System Settings."}
        </Banner>
      )}
      <SettingsGroup
        data-setting="permissions"
        title={`Permissions on ${host}`}
        footer={
          status.os === "macos"
            ? "Full Disk Access matters most for remote work: without it, agents in Documents, Desktop or Downloads stop at a dialog on the Mac's screen that nobody can answer from the phone. You grant it once; updates keep it."
            : undefined
        }
      >
        {status.permissions.map((p) => {
          const st = STATE[p.state];
          return (
            <SettingRow
              key={p.id}
              label={p.title}
              description={p.detail}
              control={
                <Controls>
                  <Badge tone={st.tone} dot>
                    {st.label}
                  </Badge>
                  {!remote && (
                    <Button size="sm" variant="ghost" onClick={() => void (p.state === "granted" ? api.open(p.id) : api.request(p.id)).catch(fail)}>
                      {p.state === "granted" ? "Open" : "Turn on"}
                    </Button>
                  )}
                </Controls>
              }
            />
          );
        })}
        {!remote && status.os === "macos" && (
          <SettingRow
            label="Repair a permission"
            description="For one that shows as on in System Settings but does not work, often after an update"
            keywords={["fix", "broken"]}
            control={
              <Menu
                aria-label="Repair a permission"
                placement="bottom-end"
                trigger={
                  <Button size="sm" variant="soft">
                    Repair…
                  </Button>
                }
                items={status.permissions.filter((p) => p.id !== "automation").map((p) => ({ label: p.title, onSelect: () => repair(p) }))}
              />
            }
          />
        )}
      </SettingsGroup>
      {confirming}
    </>
  );
}

const HOW: Record<string, string> = {
  full_disk_access: "System Settings opens at Full Disk Access and Finder shows NeuralAgent. Switch NeuralAgent on (or drag it into the list), then come back.",
  accessibility: "Switch NeuralAgent on in the list (it may ask for your password). Dictation needs this to type for you.",
  microphone: "Click “Allow” in the dialog, or switch NeuralAgent on in the list.",
  screen_recording: "Switch NeuralAgent on in the list.",
};

/** One permission at a time: open its pane, wait until it is on, go on. */
function Guide({ api, status, ids, onDone, onRestart, canRestart }: { api: SystemApi; status: SystemStatus; ids: string[]; onDone: () => void; onRestart: () => void; canRestart: boolean }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const asked = useRef<string | null>(null);
  const byId = new Map(status.permissions.map((p) => [p.id, p]));
  const left = ids.filter((id) => byId.get(id)?.state !== "granted" && !skipped.includes(id));
  const current = left[0] ? byId.get(left[0]) : undefined;
  const step = ids.length - left.length + 1;
  const fdaDone = ids.includes("full_disk_access") && byId.get("full_disk_access")?.state === "granted";
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.scrollIntoView({ block: "center", behavior: "smooth" }), []);
  useEffect(() => {
    if (!current || asked.current === current.id) return;
    asked.current = current.id;
    void api.request(current.id).catch(fail);
  }, [api, current]);
  if (!current)
    return (
      <Banner
        ref={box}
        tone="success"
        title="Done"
        actions={
          <>
            {fdaDone && canRestart && (
              <Button size="sm" onClick={onRestart}>
                Restart the service
              </Button>
            )}
            <Button size="sm" variant="soft" onClick={onDone}>
              Close
            </Button>
          </>
        }
      >
        {fdaDone && canRestart ? "Restart the background service once so it uses Full Disk Access (running agents stop and resume)." : "The permissions are set. Updates keep them."}
      </Banner>
    );
  return (
    <Banner
      ref={box}
      tone="info"
      title={`Step ${step} of ${ids.length}: ${current.title}`}
      actions={
        <>
          <Button size="sm" onClick={() => void api.request(current.id).catch(fail)}>
            Open again
          </Button>
          <Button size="sm" variant="soft" onClick={() => setSkipped((s) => [...s, current.id])}>
            Skip
          </Button>
        </>
      }
    >
      {HOW[current.id] ?? current.detail} This page goes on by itself once it is on.
    </Banner>
  );
}

const START: Record<string, { value: ServiceStart; label: string; description: string }[]> = {
  macos: [
    { value: "off", label: "When I open NeuralAgent", description: "Not before" },
    { value: "login", label: "When I log in", description: "Works without opening the window" },
    { value: "boot", label: "When the Mac starts", description: "Even before login (admin password once)" },
  ],
  windows: [
    { value: "off", label: "When I open NeuralAgent", description: "Not before" },
    { value: "login", label: "When I sign in", description: "Works without opening the window" },
    { value: "boot", label: "When Windows starts", description: "Even before sign-in (administrator once)" },
  ],
  linux: [
    { value: "off", label: "When I open NeuralAgent", description: "Not before" },
    { value: "login", label: "When I log in", description: "A systemd user service" },
    { value: "boot", label: "When the computer starts", description: "Even before login (password once)" },
  ],
};

const CAVEAT: Record<string, string> = {
  macos:
    "Before login the keychain is still locked: Claude Code (it keeps its login there) and saved Neural keys work once you have logged in, and there is no microphone. Codex and other agents work; in Documents, Desktop or Downloads only with Full Disk Access (nobody is there to answer a dialog). With FileVault on, a restarted Mac waits at the password screen; use `sudo fdesetup authrestart` for planned restarts.",
  windows: "Before sign-in the service has no access to network drives or saved Windows credentials.",
  linux: "Before login there is no desktop session (no microphone, no keyring).",
};

function Autostart({ status, api, onChange }: { status: SystemStatus; api?: SystemApi; onChange: (s: SystemStatus) => void }) {
  const [busy, setBusy] = useState(false);
  const options = START[status.os] ?? START.linux!;
  const a = status.autostart;
  const set = async (next: SystemAutostart) => {
    if (!api || busy) return;
    setBusy(true);
    try {
      onChange(await api.setAutostart(next));
      toast(next.service === "off" ? "Starts with the app again" : "Saved");
    } catch (e) {
      if (String((e as Error).message ?? e) !== "Cancelled.") fail(e);
    } finally {
      setBusy(false);
    }
  };
  if (!api)
    return (
      <SettingsGroup data-setting="autostart" title="Startup" footer="Change this at the computer.">
        <SettingRow label="Agents can run" control={<Value>{options.find((o) => o.value === a.service)?.label ?? a.service}</Value>} />
        <SettingRow label="Open the window at login" control={<Value>{a.window ? "On" : "Off"}</Value>} />
      </SettingsGroup>
    );
  const blocked = status.blocked;
  return (
    <SettingsGroup
      data-setting="autostart"
      title="Startup"
      footer={
        blocked ??
        (a.service === "boot"
          ? CAVEAT[status.os]
          : status.stale
            ? "Autostart pointed at another copy of NeuralAgent and now points at this one."
            : "The background service is what runs your agents; it can start before you open the window.")
      }
    >
      <SelectRow stack
        label="Start the background service"
        keywords={["autostart", "login", "boot", "startup"]}
        value={a.service}
        options={options}
        disabled={!!blocked || busy}
        onChange={(service) => void set({ ...a, service })}
      />
      <SwitchRow label="Open the window at login" keywords={["autostart", "startup"]} checked={a.window} disabled={!!blocked || busy} onChange={(window) => void set({ ...a, window })} />
    </SettingsGroup>
  );
}

const KEEP: { value: KeepAwake; label: string; description: string }[] = [
  { value: "off", label: "Never", description: "The computer sleeps as usual" },
  { value: "while_working", label: "While agents work", description: "Also on battery" },
  { value: "while_working_on_power", label: "While agents work, on power", description: "Not on battery" },
];

/** Sleep and restarts: so long tasks finish, and go on after the computer or the service stopped. */
function Power() {
  const { settings, set } = useSettings();
  if (!settings) return null;
  return (
    <SettingsGroup title="Long tasks">
      <SelectRow stack
        anchor="keep-awake"
        label="Keep the computer awake"
        description="So long tasks finish"
        keywords={["sleep", "battery", "power"]}
        value={settings.keep_awake}
        options={KEEP}
        onChange={(keep_awake) => void set({ keep_awake })}
      />
      <SwitchRow
        anchor="resume"
        label="Resume agents after a restart"
        description="Agents that ran when the computer or the service stopped start again where they were"
        keywords={["restart", "crash"]}
        checked={settings.resume_on_start}
        onChange={(resume_on_start) => void set({ resume_on_start })}
      />
    </SettingsGroup>
  );
}

const MODE: Record<string, string> = {
  boot: "Starts with the computer",
  login: "Starts when you log in",
  app: "Started by the app",
};

/** Settings → System → Background service: how it runs, and restarting it. */
export function ServiceDetail({ hostName }: { hostName?: string }) {
  const client = useClient();
  const { info, reload } = useHostSystem(client);
  const [confirm, confirming] = useConfirm();
  const host = hostName ?? "this computer";
  if (!info)
    return (
      <SettingsGroup>
        <div className="na-set-block">
          <Skeleton lines={3} label="Asking the service" />
        </div>
      </SettingsGroup>
    );
  return (
    <Stack>
      {info.before_login && (
        <Banner tone="info" title="Waiting for login">
          Nobody is logged in yet: the keychain and the microphone come after login.
        </Banner>
      )}
      <SettingsGroup
        footer={
          info.can_restart
            ? "If the service stops unexpectedly, it starts again by itself."
            : `This service was started by an older version. Quit NeuralAgent on ${host} and stop the agents once, then open it again.`
        }
      >
        <SettingRow label="Running since" control={<Value>{ago(info.started_at)}</Value>} />
        {info.booted_at && <SettingRow label="Computer started" control={<Value>{ago(info.booted_at)}</Value>} />}
        <SettingRow label="Kept running by" control={<Value>{info.host_mode ? (MODE[info.host_mode] ?? info.host_mode) : "Nothing (older version)"}</Value>} />
        {info.restarts > 0 && <SettingRow label="Restarted after a stop" control={<Value>{info.restarts}×</Value>} />}
      </SettingsGroup>
      {info.can_restart && (
        <SettingsGroup footer="Starts the newest installed version. Running agents stop for a few seconds and resume where they were.">
          <SettingRow
            destructive
            label="Restart the service"
            onClick={() =>
              confirm({
                title: "Restart the service?",
                message: "Running agents stop for a few seconds and resume where they were.",
                label: "Restart",
                run: () => restartService(client, reload),
              })
            }
          />
        </SettingsGroup>
      )}
      {confirming}
    </Stack>
  );
}
