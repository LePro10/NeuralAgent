import { Banner, Button, Checkbox, CopyIcon, EmptyState, KeyIcon, SettingRow, SettingsGroup, Tag, TextField, TrashIcon, toast } from "fluid-goo";
import { useState } from "react";
import { api, type KeyScope } from "./api";
import { ago, date } from "./format";
import { usePolled } from "./hooks";
import { ErrorBanner, ListSkeleton, fail, useConfirm } from "./ui";

const SCOPES: { value: KeyScope; label: string; hint: string }[] = [
  { value: "reports:read", label: "Read reports", hint: "List and open problem reports." },
  { value: "reports:reply", label: "Answer reports", hint: "Send answers and change the status." },
  { value: "stats:read", label: "Read statistics", hint: "Anonymous counters: visits, downloads, installs. No accounts." },
];

/** Scoped keys for tools that talk to the admin API (for example the NeuralAgent admin connector). */
export function ApiKeys() {
  const keys = usePolled(() => api.keys(), 30_000);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<KeyScope[]>(["reports:read"]);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null);
  const [ask, confirm] = useConfirm();

  const create = async () => {
    setBusy(true);
    try {
      const r = await api.createKey(name.trim(), scopes);
      setFresh({ name: name.trim(), key: r.key });
      setName("");
      await keys.reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fresh?.key ?? "");
      toast("Copied");
    } catch {
      toast.danger("Copy failed");
    }
  };

  if (keys.error && !keys.data) return <ErrorBanner title="Could not load the keys" message={keys.error} onRetry={() => void keys.reload()} />;
  if (!keys.data) return <ListSkeleton label="Loading keys" />;

  return (
    <div className="na-admin__stack">
      <p className="na-admin__note">
        A key lets a tool use the report routes of this admin API without your sign-in. It can never manage users, devices or keys. Send it as <code>Authorization: Bearer …</code>.
      </p>

      {fresh && (
        <Banner
          tone="warning"
          title={`Key "${fresh.name}" created`}
          actions={
            <>
              <Button size="sm" leadingIcon={<CopyIcon />} onClick={() => void copy()}>Copy key</Button>
              <Button size="sm" variant="glass" onClick={() => setFresh(null)}>I saved it</Button>
            </>
          }
        >
          Copy it now. It is shown only once and stored hashed.
          <code className="na-admin__secret">{fresh.key}</code>
        </Banner>
      )}

      <SettingsGroup title="New key">
        <div className="na-admin__block na-admin__form">
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Autopilot on my Mac" maxLength={60} />
          {SCOPES.map((s) => (
            <Checkbox
              key={s.value}
              label={s.label}
              description={s.hint}
              checked={scopes.includes(s.value)}
              onCheckedChange={(on) => setScopes((cur) => (on ? [...cur, s.value] : cur.filter((x) => x !== s.value)))}
            />
          ))}
          <div>
            <Button loading={busy} disabled={!name.trim() || scopes.length === 0} onClick={() => void create()}>Create key</Button>
          </div>
        </div>
      </SettingsGroup>

      {keys.data.length === 0 ? (
        <EmptyState icon={<KeyIcon />} title="No keys yet" description="Create one for a tool that should read or answer reports." />
      ) : (
        <SettingsGroup title={`${keys.data.length} ${keys.data.length === 1 ? "key" : "keys"}`}>
          {keys.data.map((k) => (
            <SettingRow
              key={k.id}
              icon={<KeyIcon />}
              iconColor="gray"
              label={<span className="na-admin__tags">{k.name}{k.scopes.map((s) => <Tag key={s} size="sm">{s}</Tag>)}</span>}
              description={`${k.hint}… · created ${date(k.created_at)} by ${k.created_by} · ${k.last_used ? `last used ${ago(k.last_used)}` : "never used"}`}
              control={
                <Button
                  size="sm"
                  variant="danger"
                  leadingIcon={<TrashIcon />}
                  onClick={() =>
                    ask({
                      title: `Revoke "${k.name}"?`,
                      message: "Tools using this key lose access right away.",
                      label: "Revoke",
                      run: async () => {
                        await api.revokeKey(k.id);
                        toast("Revoked");
                        await keys.reload();
                      },
                    })
                  }
                >
                  Revoke
                </Button>
              }
            />
          ))}
        </SettingsGroup>
      )}
      {confirm}
    </div>
  );
}
