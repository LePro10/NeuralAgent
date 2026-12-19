// Settings → Remote access (on the computer): invite-only sign-in, then the switch, "Add phone",
// the paired devices, what they may see and what they did. Phones and browsers with an account
// show their own page instead (`platform.account`).
import type { AuditEntry, RemoteDevice, RemotePairCode, RemoteState } from "@neuralagent/protocol";
import { Avatar, Badge, Banner, Button, SettingRow, SettingsGroup, Spinner, TextArea } from "fluid-goo";
import { useEffect, useState } from "react";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { ago } from "../../lib/time";
import { Actions, Block, Stack, SwitchRow, Value, fail, useConfirm, useSettings } from "./kit";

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
      <Banner tone="info" variant="material" title="Use your agents from your phone">
        Remote access is invite-only. Sign in to ask for it; once approved, your phone and any browser signed in to the same account can see and steer the agents on this computer. Everything between them
        is end-to-end encrypted.
      </Banner>
      {remote.error && <Banner tone="warning">{remote.error}</Banner>}
      {waiting && (
        <Banner tone="neutral" icon={<Spinner />} title="Finish signing in in your browser">
          This page goes on by itself.
        </Banner>
      )}
      <SettingsGroup title="Request access" footer="Signing in opens your browser. Nothing on this computer changes until you are approved.">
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
  const s = STATUS[remote.status];
  const name = remote.account?.name || remote.account?.email || "Signed in";
  return (
    <>
      {remote.status === "pending" && (
        <Banner tone="warning" title="Waiting for approval">
          Your request was sent. You get an email, and this page unlocks by itself, as soon as it is approved.
        </Banner>
      )}
      {remote.status === "denied" && (
        <Banner tone="danger" title="Not approved">
          This request was not approved. NeuralAgent keeps working on this computer as before.
        </Banner>
      )}
      {remote.status === "blocked" && (
        <Banner tone="danger" title="Blocked">
          This account cannot use remote access.
        </Banner>
      )}
      {remote.error && approved && <Banner tone="warning">{remote.error}</Banner>}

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
            description={remote.paused ? "Disconnected on this computer" : "Phones and browsers can reach this computer"}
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
        <SettingsGroup title="Security" footer="Compare this code with the one shown when a phone connects for the first time.">
          <SettingRow label="This computer's key" control={<Value mono>{remote.fingerprint}</Value>} />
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
  const left = code ? Math.max(0, Math.round((code.until - now) / 1000)) : 0;
  const create = async () => {
    const pair = await act<RemotePairCode>({ m: "remote_pair" });
    if (pair) {
      setNow(Date.now());
      setCode({ pair, until: Date.now() + pair.expires_in * 1000 });
    }
  };
  return (
    <SettingsGroup data-setting="pair" title="Add a phone" footer="The code works once, for two minutes, and only for this account. Or sign in on the phone with the same account.">
      {code && left > 0 ? (
        <div className="na-set-qr">
          {/* The daemon renders the QR (black on white, readable in any theme). */}
          <div className="na-set-qr__code" dangerouslySetInnerHTML={{ __html: code.pair.svg }} />
          <p className="na-set-qr__hint">Scan with your phone's camera · {left} s left</p>
          <Button size="sm" variant="soft" onClick={() => setCode(null)}>
            Done
          </Button>
        </div>
      ) : (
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
      )}
    </SettingsGroup>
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
    <SettingsGroup title="Files" footer="Phones always see the files of approved projects. Desktop, Documents and Downloads are never opened in the background.">
      <SwitchRow
        anchor="home"
        label="Home folder on phones"
        description={on ? "Phones can browse your whole home folder" : "Phones see approved projects only"}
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
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () =>
      void client.req({ m: "audit_list", p: { limit: 100 } }).then(
        (r) => live && setEntries(r as AuditEntry[]),
        () => {},
      );
    load();
    const t = setInterval(load, 10_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [client]);
  if (!entries) return null;
  const shown = all ? entries : entries.slice(0, 8);
  return (
    <SettingsGroup
      data-setting="activity"
      title="Activity"
      footer={entries.length ? "What phones, browsers and Neural did on this computer. Refused actions are listed too." : "Nothing yet. What phones, browsers and Neural do on this computer shows up here."}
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
      {entries.length === 0 && <SettingRow label="No activity yet" disabled />}
    </SettingsGroup>
  );
}
