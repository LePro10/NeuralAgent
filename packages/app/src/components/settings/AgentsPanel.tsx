// Settings → Agents: which agent NeuralAgent starts on its own, how Claude agents open (chat or
// terminal), the agent CLIs that are installed, and the ones that can be installed with one click
// (the install runs visibly in a pane, so every step can be seen and answered).
import type { CatalogEntry, Profile, Session } from "@neuralagent/protocol";
import { toast, useLayoutMode } from "@neuralagent/ui";
import { ArrowClockwiseIcon, ArrowUpRightIcon, Banner, Button, SegmentedControl, SettingRow, SettingsGroup, Skeleton } from "fluid-goo";
import { useState } from "react";
import { findAgents, useLookForAgents } from "../../lib/findAgents";
import { builderAgents } from "../../lib/profiles";
import { phoneRouter } from "../../lib/phoneRoute";
import { closeSettings } from "../../lib/settingsRoute";
import { useClient, useDaemon, usePlatform, useUi } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { Controls, Path, STACK, SelectRow, Stack, Value, fail, useSettings } from "./kit";

/** The workspace an install runs in: the one Settings → Agents was opened from, else the first. */
let installTarget: string | null = null;
export function rememberInstallTarget(workspaceId: string | null) {
  installTarget = workspaceId;
}

const VIEWS = [
  { value: "chat" as const, label: "Chat" },
  { value: "terminal" as const, label: "Terminal" },
];

/** Two agents of the same name are told apart by their command ("Claude Code · fake-cli.sh"). */
const twinName = (p: Profile, all: Profile[]) =>
  all.filter((x) => x.name === p.name).length > 1 ? `${p.name} · ${[p.command.split(/[/\\]/).pop() ?? p.command, ...p.args].join(" ").trim()}` : p.name;

export function AgentsPanel() {
  const client = useClient();
  const platform = usePlatform();
  const catalog = useDaemon((c) => c.state?.catalog);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const profiles = useDaemon((c) => c.state?.profiles);
  const { settings, set } = useSettings();
  const setWorkspace = useUi((u) => u.setWorkspace);
  // Chat is the default (D96); the terminal stays one click away in every pane.
  const chat = useUi((u) => u.claudeView) ?? true;
  const setClaudeView = useUi((u) => u.setClaudeView);
  const phone = useLayoutMode() === "phone";
  const [refreshing, setRefreshing] = useState(false);
  const target = workspaces?.find((w) => w.id === installTarget) ?? workspaces?.[0];

  // Installed somewhere else meanwhile: it stands in the list when the section opens.
  useLookForAgents(true, 0);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const found = await findAgents(client);
      toast(found.length ? `Found ${found.join(", ")}` : "No new agents found", { tone: found.length ? "success" : "neutral" });
    } catch (e) {
      fail(e);
    } finally {
      setRefreshing(false);
    }
  };

  const install = async (a: CatalogEntry) => {
    if (!target) return;
    try {
      const s = await client.req<Session>({ m: "session_start", p: { workspace_id: target.id, profile_id: `install:${a.id}` } });
      // The installer runs visibly: phones open its screen, the desktop its workspace.
      if (phone) phoneRouter().openAgent(s.id);
      else {
        setWorkspace(target.id);
        closeSettings();
      }
    } catch (e) {
      fail(e);
    }
  };

  // Agents NeuralAgent may start on its own (Neural), default first.
  const agents = builderAgents(profiles, catalog, settings?.default_profile);
  const installed = (catalog ?? []).filter((a) => a.installed);
  const available = (catalog ?? []).filter((a) => !a.installed);
  const docs = (a: CatalogEntry) =>
    platform.openExternal && <Button size="sm" variant="ghost" aria-label={`${a.name} documentation`} leadingIcon={<ArrowUpRightIcon />} onClick={() => platform.openExternal?.(a.docs_url)} />;

  if (!catalog)
    return (
      <SettingsGroup title="Installed">
        <div className="na-set-block">
          <Skeleton lines={3} label="Looking for agents" />
        </div>
      </SettingsGroup>
    );

  return (
    <Stack>
      <SettingsGroup title="Defaults">
        {agents.length > 0 && (
          <SelectRow stack
            anchor="default-agent"
            label="Default agent"
            description="What New agent starts on the Agents page"
            keywords={["new agent"]}
            value={agents.find((a) => a.id === settings?.default_profile) ? settings!.default_profile! : agents[0]!.id}
            options={agents.map((a) => ({ value: a.id, label: twinName(a, agents) }))}
            onChange={(default_profile) => void set({ default_profile })}
          />
        )}
        <SettingRow
          className={STACK}
          data-setting="claude-view"
          label="Open Claude agents as"
          description={phone ? "Each agent's screen has the switch too" : "Every pane has the switch too"}
          keywords={["chat", "terminal", "view", "default"]}
          control={<SegmentedControl aria-label="Open Claude agents as" size="sm" options={VIEWS} value={chat ? "chat" : "terminal"} onValueChange={(v) => setClaudeView(v === "chat")} />}
        />
      </SettingsGroup>

      {installed.length > 0 && (
        <SettingsGroup title="Installed">
          {installed.map((a) => (
            <SettingRow
              key={a.id}
              icon={<AgentLogo engine={a.id} size={18} />}
              iconColor="gray"
              label={a.name}
              description={<Path>{a.path}</Path>}
              control={
                <Controls>
                  {a.version && <Value>{a.version}</Value>}
                  {docs(a)}
                </Controls>
              }
            />
          ))}
        </SettingsGroup>
      )}

      <SettingsGroup>
        <SettingRow
          data-setting="refresh"
          label="Look for agents again"
          description="Finds CLIs you installed outside NeuralAgent"
          keywords={["refresh", "detect"]}
          control={
            <Button size="sm" variant="soft" loading={refreshing} leadingIcon={<ArrowClockwiseIcon />} onClick={() => void refresh()}>
              Look again
            </Button>
          }
        />
      </SettingsGroup>

      {available.length > 0 && !target && (
        <Banner tone="warning" title={phone ? "Add a project first" : "Add a workspace first"}>
          Installs run there, so you see every step.
        </Banner>
      )}
      {available.length > 0 && (
        <SettingsGroup data-setting="available" title="Available" footer={target ? `Installs run in ${phone ? "" : "a pane of "}${target.name}, so you see every step.` : undefined}>
          {available.map((a) => (
            <SettingRow
              key={a.id}
              icon={<AgentLogo engine={a.id} size={18} />}
              iconColor="gray"
              label={a.name}
              // (A phone has no room for a command line: the first step on the agent's screen shows it whole.)
              description={a.install_note ?? (phone ? undefined : <Path>{a.install}</Path>)}
              control={
                <Controls>
                  {docs(a)}
                  {a.install && (
                    <Button size="sm" variant="tinted" disabled={!target} onClick={() => void install(a)}>
                      Install
                    </Button>
                  )}
                </Controls>
              }
            />
          ))}
        </SettingsGroup>
      )}
    </Stack>
  );
}
