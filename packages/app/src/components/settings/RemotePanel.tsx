// Settings → Remote access (on the computer): invite-only sign-in, then the switch, "Add phone",
// the paired devices, what they may see and what they did. Phones and browsers with an account
// show their own page instead (`platform.account`).
import type { AuditEntry, RemoteDevice, RemotePairCode, RemoteState } from "@neuralagent/protocol";
import { Avatar, Badge, Banner, Button, SettingRow, SettingsGroup, Spinner, TextArea } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { useKept } from "../../lib/kept";
import { reachText, relayLost } from "../../lib/remoteWords";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { ago } from "../../lib/time";
import { Actions, Block, Fold, Stack, SwitchRow, fail, useConfirm, useSettings } from "./kit";
import { KeyText } from "./KeyText";
import { KEPT, askAudit } from "./warm";

export function RemotePanel() {
  const remote = useDaemon((c) => c.state?.remote);
  if (!remote) return null;
  return <Stack>{remote.status === "signed_out" ? <SignIn remote={remote} /> : <Account remote={remote} />}</Stack>;
}

function useAct() {
  const client = useClient();
  return async <T,>(req: Parameters<typeof client.req>[0]): Promise<T | undefined> => {
    try {
      return (await client.req(req)) as T;
    } catch (e) {
      fail(e);
      return undefined;
    }
  };
}

function SignIn({ remote }: { remote: RemoteState }) {
  const act = useAct();
  const platform = usePlatform();
  const [message, setMessage] = useState("");
  const [waiting, setWaiting] = useState(false);
  // "Continue with Neural" shows only when this relay has it set up (its sign-in options say so).
  const [neural, setNeural] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`${remote.relay}/api/config`)
      .then((r) => r.json())
      .then((c: { providers?: string[] }) => live && setNeural(!!c.providers?.includes("neural")), () => {});
    return () => {
      live = false;
    };
  }, [remote.relay]);
  const start = async (provider: "google" | "github" | "neural") => {
    const r = await act<{ url: string }>({ m: "remote_sign_in", p: { provider, message: message.trim() || undefined } });
    if (!r) return;
    platform.openExternal(r.url);
    setWaiting(true);
  };
  return (
    <>
      <Banner tone="info" variant="plain" title="Use your agents from your phone">
        Remote access is by invitation. Once you are approved, your phone and any browser with your account can see and steer the agents here, end-to-end encrypted.
      </Banner>
      {remote.error && <Banner tone="warning">{remote.error}</Banner>}
      {waiting && (
        <Banner tone="neutral" icon={<Spinner />} title="Finish signing in in your browser">
          Then come back here.
        </Banner>
      )}
      <SettingsGroup title="Request access" footer="Signing in opens your browser.">
        <Block>
          <TextArea label="Why do you want access? (optional)" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} minRows={2} placeholder="A sentence helps us say yes." />
          <Actions>
            <Button onClick={() => void start("google")}>Continue with Google</Button>
            <Button variant="soft" onClick={() => void start("github")}>
              Continue with GitHub
            </Button>
            {neural && (
              <Button variant="soft" onClick={() => void start("neural")}>
                Continue with Neural
              </Button>
            )}
          </Actions>
        </Block>
      </SettingsGroup>
    </>
  );
}

const STATUS: Record<RemoteState["status"], { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  signed_out: { label: "Signed out", tone: "neutral" },
  pending: { label: "Waiting for approval", tone: "warning" },
  denied: { label: "Not approved", tone: "danger" },
  blocked: { label: "Blocked", tone: "danger" },
  off: { label: "Off", tone: "neutral" },
  connecting: { label: "Connecting", tone: "neutral" },
  online: { label: "Online", tone: "success" },
  offline: { label: "Relay unreachable", tone: "warning" },
};

function Account({ remote }: { remote: RemoteState }) {
  const act = useAct();
  const [confirm, confirming] = useConfirm();
  const approved = !["pending", "denied", "blocked"].includes(remote.status);
  const s = STATUS[relayLost(remote) ? "offline" : remote.status];
  const name = remote.account?.name || remote.account?.email || "Signed in";
  return (
    <>
      {remote.status === "pending" && (
        <Banner tone="warning" title="Waiting for approval">
          You get an email as soon as your request is approved.
        </Banner>
      )}
      {remote.status === "denied" && (
        <Banner tone="danger" title="Not approved">
          NeuralAgent keeps working on this computer as before.
        </Banner>
      )}
      {remote.status === "blocked" && (
        <Banner tone="danger" title="Blocked">
          This account cannot use remote access.
        </Banner>
      )}
      {remote.error && approved && !relayLost(remote) && <Banner tone="warning">{remote.error}</Banner>}

      <SettingsGroup>
        <div className="na-set-account">
          <Avatar name={name} src={remote.account?.avatar ?? undefined} size="lg" />
          <span className="na-set-account__text">
            <span className="na-set-account__name">{name}</span>
            {remote.account?.email && remote.account.name && <span className="na-set-account__mail">{remote.account.email}</span>}
          </span>
          <Badge tone={s.tone} dot>
            {s.label}
          </Badge>
        </div>
        {approved && (
          <SwitchRow
            anchor="enable"
            label="Remote access"
            description={reachText(remote)}
            keywords={["disconnect", "pause"]}
            checked={!remote.paused}
            onChange={(enabled) => void act({ m: "remote_enable", p: { enabled } })}
          />
        )}
      </SettingsGroup>

      {approved && <AddPhone disabled={remote.status !== "online"} />}
      {approved && remote.devices.length > 0 && <Devices devices={remote.devices} />}
      {approved && <FilesHome />}
      {approved && <Activity />}

      {remote.fingerprint && (
        <SettingsGroup title="Security" footer="A phone shows the same code when it connects for the first time.">
          <SettingRow data-setting="key" label="This computer’s key" control={<KeyText>{remote.fingerprint}</KeyText>} />
        </SettingsGroup>
      )}
      <SettingsGroup data-setting="sign-out">
        <SettingRow
          destructive
          label="Sign out on this computer"
          onClick={() =>
            confirm({ title: "Sign out on this computer?", message: "Phones and browsers can no longer reach it until you sign in again.", label: "Sign out", run: () => act({ m: "remote_sign_out" }) })
          }
        />
        {approved && (
          <SettingRow
            destructive
            label="Sign out everywhere"
            onClick={() =>
              confirm({
                title: "Sign out everywhere?",
                message: "Every phone, browser and computer of this account has to sign in again.",
                label: "Sign out all",
                run: () => act({ m: "remote_sign_out_everywhere" }),
              })
            }
          />
        )}
      </SettingsGroup>
      {confirming}
    </>
  );
}

function AddPhone({ disabled }: { disabled: boolean }) {
  const act = useAct();
  const [code, setCode] = useState<{ pair: RemotePairCode; until: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!code) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [code]);
  // Its button goes with the row or the code: the keyboard goes on to the one that takes its place.
  const box = useRef<HTMLDivElement>(null);
  const showing = !!code && code.until > now;
  const before = useRef(showing);
  useEffect(() => {
    if (before.current !== showing) box.current?.querySelector<HTMLElement>("[data-open] button")?.focus({ preventScroll: true });
    before.current = showing;
  }, [showing]);
  const left = code ? Math.max(0, Math.round((code.until - now) / 1000)) : 0;
  const create = async () => {
    const pair = await act<RemotePairCode>({ m: "remote_pair" });
    if (pair) {
      setNow(Date.now());
      setCode({ pair, until: Date.now() + pair.expires_in * 1000 });
    }
  };
  return (
    <div ref={box}>
    <SettingsGroup data-setting="pair" title="Add a phone" footer="Or sign in on the phone with the same account.">
      <Fold open={showing}>
        <div className="na-set-qr">
          {/* The daemon renders the QR (black on white, readable in any theme). */}
          <div className="na-set-qr__code" dangerouslySetInnerHTML={{ __html: code?.pair.svg ?? "" }} />
          <p className="na-set-qr__hint">Scan it with the phone's camera · works once, {left} s left</p>
          <Button size="sm" variant="soft" onClick={() => setCode(null)}>
            Done
          </Button>
        </div>
      </Fold>
      <Fold open={!showing}>
        <SettingRow
          label="Show a code to scan"
          description={code ? "That code expired." : disabled ? "Available while remote access is online." : undefined}
          keywords={["qr", "pair"]}
          control={
            <Button size="sm" variant="tinted" disabled={disabled} onClick={() => void create()}>
              {code ? "New code" : "Show code"}
            </Button>
          }
        />
      </Fold>
    </SettingsGroup>
    </div>
  );
}

function Devices({ devices }: { devices: RemoteDevice[] }) {
  const act = useAct();
  const [confirm, confirming] = useConfirm();
  const seen = (d: RemoteDevice) => (d.online ? "Online" : d.last_seen ? `Last seen ${new Date(d.last_seen * 1000).toLocaleDateString()}` : "Never connected");
  return (
    <SettingsGroup data-setting="devices" title="Devices" footer="A removed device has to be paired again.">
      {devices.map((d) => (
        <SettingRow
          key={d.id}
          label={d.this ? `${d.name} (this computer)` : d.name}
          description={seen(d)}
          control={
            d.this ? undefined : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  confirm({
                    title: `Remove ${d.name}?`,
                    message: "It can no longer reach this computer until you pair it again.",
                    label: "Remove",
                    run: () => act({ m: "remote_revoke", p: { device_id: d.id } }),
                  })
                }
              >
                Remove
              </Button>
            )
          }
        />
      ))}
      {confirming}
    </SettingsGroup>
  );
}

/** Files explorer (D67): lets phones browse the home folder, not only approved projects. Only the computer can turn it on. */
function FilesHome() {
  const platform = usePlatform();
  const { settings, set } = useSettings();
  const supported = useDaemon((c) => c.has("files"));
  if (!settings || !supported || platform.kind !== "desktop") return null;
  const on = settings.remote_files_home === true;
  return (
    <SettingsGroup title="Files" footer="Phones always see the files of approved workspaces.">
      <SwitchRow
        anchor="home"
        label="Home folder on phones"
        description={on ? `Phones can look into your home folder, but not change it. Folders with keys${platform.trafficLights ? ", Documents, Desktop and Downloads" : ""} stay closed` : "Phones see approved workspaces only"}
        checked={on}
        onChange={(remote_files_home) => void set({ remote_files_home })}
      />
    </SettingsGroup>
  );
}

const ACTIONS: Record<string, string> = {
  session_start: "Started an agent",
  session_prompt: "Prompted",
  session_stop: "Stopped",
  session_restart: "Restarted",
  session_close: "Closed",
  session_rename: "Renamed",
  term_write: "Typed into",
  layout_set: "Changed the layout",
  worktree_merge: "Merged",
  worktree_discard: "Discarded",
  workspace_add: "Added a workspace",
  workspace_update: "Changed a workspace",
  remote_enable: "Disconnected remote",
};

/** The audit log: what phones, browsers and Neural did here. */
function Activity() {
  const client = useClient();
  const [entries, setEntries] = useKept<AuditEntry[]>(client, KEPT.audit);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      void askAudit(client).then(
        (r) => live && setEntries(r),
        () => {},
      );
    load();
    const t = setInterval(load, 10_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [client, setEntries]);
  if (!entries) return null;
  const shown = all ? entries : entries.slice(0, 8);
  return (
    <SettingsGroup
      data-setting="activity"
      title="Activity"
    >
      {shown.map((a, i) => (
        <SettingRow
          key={`${a.at}-${i}`}
          label={`${ACTIONS[a.action] ?? a.action.replaceAll("_", " ")}${a.target ? ` · ${a.target}` : ""}`}
          description={`${a.client === "orchestrator" ? "Neural" : a.device} · ${ago(a.at)}${a.ok ? "" : ` · ${a.error ?? "error"}`}`}
          control={a.ok ? undefined : <Badge tone="danger">Refused</Badge>}
        />
      ))}
      {entries.length > 8 && !all && <SettingRow label={`Show all ${entries.length}`} onClick={() => setAll(true)} />}
      {entries.length === 0 && <SettingRow label="Nothing yet" description="What phones and browsers do on this computer shows up here" />}
    </SettingsGroup>
  );
}
