// Settings → MCP servers: the servers every agent started here gets. Secret values live in the
// daemon and never come back: a stored one shows as saved and can only be replaced. The editor is
// a detail page of the section (`useSettingsNav`).
import type { McpServer } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { Button, DownloadIcon, EllipsisIcon, EmptyState, Menu, PlusIcon, PuzzlepieceExtensionIcon, SecretField, SegmentedControl, SettingRow, SettingsGroup, Switch, TextField, XmarkIcon } from "fluid-goo";
import { useState } from "react";
import { joinArgs, splitArgs } from "../../lib/profiles";
import { useClient, useDaemon } from "../../lib/store";
import { useTypeFirst } from "../../lib/typeFirst";
import { Actions, Block, Controls, Stack, fail, useConfirm } from "./kit";
import { useSettingsNav } from "./nav";

const NAME = /^[A-Za-z0-9_-]{1,48}$/;

/** One secret row in the editor: a name and a value; `kept` marks a stored value that stays unless replaced. */
interface Secret {
  name: string;
  value: string;
  kept: boolean;
}

const what = (s: McpServer) => (s.transport.type === "stdio" ? `${s.transport.command} ${joinArgs(s.transport.args)}`.trim() : s.transport.url);

export function McpPanel() {
  const client = useClient();
  const servers = useDaemon((c) => c.state?.mcp ?? []);
  const nav = useSettingsNav();
  const [importing, setImporting] = useState(false);
  const [confirm, confirming] = useConfirm();
  const edit = (s: McpServer | null) => nav.push(s ? `s-${s.id}` : "new", s ? s.id : "Add server", <McpEditor key={s?.id ?? "new"} server={s} onDone={nav.back} />);

  const toggle = (s: McpServer, enabled: boolean) => client.req({ m: "mcp_save", p: { server: { ...s, enabled }, values: {} } }).catch(fail);
  const remove = (s: McpServer) =>
    confirm({
      title: `Delete “${s.id}”?`,
      message: "Agents started from now on no longer get this server. Its stored secrets are deleted too.",
      label: "Delete",
      run: () => client.req({ m: "mcp_delete", p: { id: s.id } }),
    });

  const importAll = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const n = (await client.req({ m: "mcp_import" })) as number;
      toast(n > 0 ? `Imported ${n} ${n === 1 ? "server" : "servers"}` : "Nothing new to import");
    } catch (e) {
      fail(e);
    } finally {
      setImporting(false);
    }
  };

  if (servers.length === 0)
    return (
      <EmptyState
        icon={<PuzzlepieceExtensionIcon />}
        title="No MCP servers"
        description="Servers give your agents tools: GitHub, a browser, your issue tracker. Add one, or import the ones you already use."
        actions={
          <>
            <Button data-setting="add" leadingIcon={<PlusIcon />} onClick={() => edit(null)}>
              Add server
            </Button>
            <Button data-setting="import" variant="soft" loading={importing} onClick={() => void importAll()}>
              Import from Claude Code and Codex
            </Button>
          </>
        }
      />
    );

  return (
    <Stack>
      <SettingsGroup
        title="Servers"
        footer="Every Claude Code, Codex and OpenCode agent started here gets the servers that are on. Secret values stay on this computer and reach agents only through their environment."
      >
        {servers.map((s) => (
          <SettingRow
            key={s.id}
            label={s.id}
            description={<span className="na-set-mono">{what(s)}</span>}
            control={
              <Controls>
                <Menu
                  aria-label={`${s.id} actions`}
                  placement="bottom-end"
                  trigger={<Button size="sm" variant="ghost" aria-label={`${s.id} actions`} leadingIcon={<EllipsisIcon />} />}
                  items={[
                    { label: "Edit", onSelect: () => edit(s) },
                    { separator: true },
                    { label: "Delete", danger: true, onSelect: () => remove(s) },
                  ]}
                />
                <Switch aria-label={`${s.id} on`} checked={s.enabled} onCheckedChange={(v) => void toggle(s, v)} />
              </Controls>
            }
          />
        ))}
      </SettingsGroup>
      <SettingsGroup>
        <SettingRow data-setting="add" icon={<PlusIcon />} iconColor="green" label="Add server" onClick={() => edit(null)} />
        <SettingRow
          data-setting="import"
          icon={<DownloadIcon />}
          iconColor="gray"
          label="Import from Claude Code and Codex"
          description={importing ? "Importing…" : "Copies the servers you already use there"}
          disabled={importing}
          onClick={() => void importAll()}
        />
      </SettingsGroup>
      {confirming}
    </Stack>
  );
}

/** A server's editor page by its key ("new" or "s-<id>"): phone links and reloads rebuild it. */
export function mcpDetail(servers: McpServer[] | undefined, key: string, back: () => void) {
  if (key === "new") return { title: "Add server", node: <McpEditor key="new" server={null} onDone={back} /> };
  const s = servers?.find((x) => `s-${x.id}` === key);
  return s ? { title: s.id, node: <McpEditor key={s.id} server={s} onDone={back} /> } : undefined;
}

function McpEditor({ server, onDone }: { server: McpServer | null; onDone: () => void }) {
  const client = useClient();
  const all = useDaemon((c) => c.state?.mcp);
  const existing = server !== null;
  const t = server?.transport;
  const [id, setId] = useState(server?.id ?? "");
  const [type, setType] = useState<"stdio" | "http">(t?.type ?? "stdio");
  const [command, setCommand] = useState(t?.type === "stdio" ? t.command : "");
  const [args, setArgs] = useState(t?.type === "stdio" ? joinArgs(t.args) : "");
  const [url, setUrl] = useState(t?.type === "http" ? t.url : "");
  const [secrets, setSecrets] = useState<Secret[]>((server?.secrets ?? []).map((name) => ({ name, value: "", kept: true })));
  const [busy, setBusy] = useState(false);
  const [confirm, confirming] = useConfirm();
  const typeFirst = useTypeFirst();

  const clash = !existing && !!all?.some((s) => s.id === id);
  const nameOk = NAME.test(id) && !clash;
  const valid = nameOk && (type === "stdio" ? command.trim() !== "" : url.trim() !== "");
  const patch = (i: number, p: Partial<Secret>) => setSecrets((list) => list.map((s, j) => (j === i ? { ...s, ...p } : s)));

  const save = async () => {
    setBusy(true);
    try {
      const rows = secrets.map((s) => ({ ...s, name: s.name.trim() })).filter((s) => s.name !== "");
      const values: Record<string, string> = {};
      for (const s of rows) if (s.value !== "") values[s.name] = s.value;
      const next: McpServer = {
        id,
        enabled: server?.enabled ?? true,
        transport: type === "stdio" ? { type: "stdio", command: command.trim(), args: splitArgs(args) } : { type: "http", url: url.trim() },
        secrets: [...new Set(rows.map((s) => s.name))],
      };
      await client.req({ m: "mcp_save", p: { server: next, values } });
      onDone();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    confirm({
      title: `Delete “${id}”?`,
      message: "Agents started from now on no longer get this server. Its stored secrets are deleted too.",
      label: "Delete",
      run: async () => {
        await client.req({ m: "mcp_delete", p: { id } });
        onDone();
      },
    });

  const secretName = type === "stdio" ? "variable" : "header";
  return (
    <Stack>
      <SettingsGroup title="Server">
        <Block>
          <TextField
            label="Name"
            value={id}
            onChange={(e) => setId(e.target.value)}
            placeholder="github"
            readOnly={existing}
            autoFocus={!existing && typeFirst}
            autoCapitalize="off"
            spellCheck={false}
            error={clash ? "A server with this name exists." : id !== "" && !nameOk ? "Letters, digits, - and _ only, up to 48." : undefined}
          />
          <SegmentedControl
            label="Type"
            fullWidth
            value={type}
            onValueChange={setType}
            options={[
              { value: "stdio", label: "Command" },
              { value: "http", label: "HTTP" },
            ]}
          />
          {type === "stdio" ? (
            <>
              <TextField label="Command" description="The program name or a full path." value={command} onChange={(e) => setCommand(e.target.value)} placeholder="npx" autoCapitalize="off" spellCheck={false} />
              <TextField
                label="Arguments"
                description={'Separated by spaces. Quote values with spaces: "two words".'}
                value={args}
                onChange={(e) => setArgs(e.target.value)}
                placeholder="-y @modelcontextprotocol/server-github"
                autoCapitalize="off"
                spellCheck={false}
              />
            </>
          ) : (
            <TextField label="URL" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/mcp" autoCapitalize="off" spellCheck={false} />
          )}
        </Block>
      </SettingsGroup>

      <SettingsGroup title={type === "stdio" ? "Environment variables" : "Headers"} footer="Values are stored on this computer and never shown again.">
        <Block>
          {secrets.map((s, i) => (
            <div key={i} className="na-set-pair">
              <TextField
                aria-label="Name"
                value={s.name}
                onChange={(e) => patch(i, { name: e.target.value })}
                placeholder={type === "stdio" ? "GITHUB_TOKEN" : "Authorization"}
                readOnly={s.kept}
                autoCapitalize="off"
                spellCheck={false}
              />
              <SecretField
                aria-label="Value"
                value={s.value}
                onValueChange={(value) => patch(i, { value })}
                placeholder="Value"
                copyable={false}
                stored={s.kept}
                onReplaceCancel={() => patch(i, { value: "" })}
                autoComplete="off"
              />
              <Button size="sm" variant="ghost" aria-label={`Remove ${s.name || secretName}`} leadingIcon={<XmarkIcon />} onClick={() => setSecrets((list) => list.filter((_, j) => j !== i))} />
            </div>
          ))}
          <Actions>
            <Button size="sm" variant="soft" leadingIcon={<PlusIcon />} onClick={() => setSecrets((list) => [...list, { name: "", value: "", kept: false }])}>
              Add {secretName}
            </Button>
          </Actions>
        </Block>
      </SettingsGroup>

      <Actions>
        <Button variant="soft" onClick={onDone}>
          Cancel
        </Button>
        <Button loading={busy} disabled={!valid} onClick={() => void save()}>
          Save
        </Button>
        {existing && (
          <Button className="na-set-actions__end" variant="danger" onClick={remove}>
            Delete server
          </Button>
        )}
      </Actions>
      {confirming}
    </Stack>
  );
}
