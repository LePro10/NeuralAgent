// Settings → Profiles: your own launch profiles (an agent CLI with extra arguments, for example
// Claude with another model). The editor is a detail page of the section.
import { Answers } from "@neuralagent/ui";
import type { Profile } from "@neuralagent/protocol";
import { Button, PlusIcon, Select, SettingRow, SettingsGroup, TextField } from "fluid-goo";
import { useState } from "react";
import { joinArgs, splitArgs } from "../../lib/profiles";
import { useClient, useDaemon } from "../../lib/store";
import { useTypeFirst } from "../../lib/typeFirst";
import { AgentLogo } from "../AgentLogo";
import { Actions, Block, Path, Stack, fail, useConfirm } from "./kit";
import { useSettingsNav } from "./nav";
import type { Detail } from "./sections";

const CUSTOM = "custom";

/** The editor as a detail page: new (`profile === null`) or an existing custom profile. */
export function profileDetail(profile: Profile | null, back: () => void): Detail {
  return { title: profile ? profile.name : "New profile", node: <ProfileEditor key={profile?.id ?? "new"} profile={profile} onDone={back} /> };
}

/** The key a profile's detail page has (phones: `#/settings/profiles/<key>`). */
export const profileKey = (p: Profile | null) => (p ? `p-${p.id}` : "new");

export function ProfilesPanel() {
  const nav = useSettingsNav();
  const profiles = useDaemon((c) => c.state?.profiles);
  const custom = (profiles ?? []).filter((p) => !p.builtin);
  const open = (p: Profile | null) => {
    const d = profileDetail(p, nav.back);
    nav.push(profileKey(p), d.title, d.node);
  };
  return (
    <Stack>
      {custom.length > 0 && (
        <SettingsGroup title="Your profiles" footer="Each shows up wherever you start an agent.">
          {custom.map((p) => (
            <SettingRow
              key={p.id}
              icon={<AgentLogo profile={p} size={18} tone="mono" />}
              iconColor="gray"
              label={p.name}
              description={<Path>{[p.command, joinArgs(p.args)].filter(Boolean).join(" ")}</Path>}
              onClick={() => open(p)}
            />
          ))}
        </SettingsGroup>
      )}
      <SettingsGroup footer={custom.length === 0 ? "A profile starts an agent CLI with your own arguments, for example Claude with another model." : undefined}>
        <SettingRow data-setting="new" icon={<PlusIcon />} iconColor="green" label="New profile" onClick={() => open(null)} />
      </SettingsGroup>
    </Stack>
  );
}

/** Create or edit a custom profile: a name, which CLI, and extra arguments (e.g. a model). */
function ProfileEditor({ profile, onDone }: { profile: Profile | null; onDone: () => void }) {
  const client = useClient();
  const catalog = useDaemon((c) => c.state?.catalog);
  const installed = (catalog ?? []).filter((c) => c.installed);
  const [name, setName] = useState(profile?.name ?? "");
  const [engine, setEngine] = useState(profile?.engine ?? installed[0]?.id ?? CUSTOM);
  const [command, setCommand] = useState(profile?.engine === CUSTOM ? profile.command : "");
  const [args, setArgs] = useState(joinArgs(profile?.args ?? []));
  const [busy, setBusy] = useState(false);
  const [confirm, confirming] = useConfirm();
  const typeFirst = useTypeFirst();

  const entry = catalog?.find((c) => c.id === engine);
  const valid = name.trim() !== "" && (engine !== CUSTOM || command.trim() !== "");

  const save = async () => {
    setBusy(true);
    try {
      const next: Profile = {
        id: profile?.id ?? "",
        name: name.trim(),
        engine,
        command: engine === CUSTOM ? command.trim() : (entry?.command ?? engine),
        args: splitArgs(args),
        env: profile?.env ?? {},
        icon: engine,
        builtin: false,
      };
      await client.req({ m: "profile_save", p: { profile: next } });
      onDone();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    profile &&
    confirm({
      title: `Delete ${profile.name}?`,
      message: "Agents that run with it keep running.",
      label: "Delete",
      run: () => client.req({ m: "profile_delete", p: { id: profile.id } }),
      then: onDone,
    });

  return (
    <Stack>
      <SettingsGroup>
        <Block>
          <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Claude (Haiku)" autoFocus={!profile && typeFirst} />
          <Select
            label="Runs"
            fullWidth
            value={engine}
            onValueChange={setEngine}
            options={[...installed.map((c) => ({ value: c.id, label: c.name, icon: <AgentLogo engine={c.id} size={18} />, description: c.command })), { value: CUSTOM, label: "Other command", icon: <AgentLogo engine={CUSTOM} size={18} />, description: "Any program on your PATH" }]}
          />
          {engine === CUSTOM && (
            <TextField label="Command" description="The program name or a full path." value={command} onChange={(e) => setCommand(e.target.value)} placeholder="my-agent" spellCheck={false} autoCapitalize="off" />
          )}
          <TextField
            label="Extra arguments"
            description={'Quote values with spaces: --name "two words"'}
            className="na-set-mono"
            value={args}
            onChange={(e) => setArgs(e.target.value)}
            placeholder="--model haiku"
            spellCheck={false}
            autoCapitalize="off"
          />
        </Block>
      </SettingsGroup>
      <Actions>
        <Answers
          yes={
            <Button loading={busy} disabled={!valid} onClick={() => void save()}>
              Save
            </Button>
          }
          out={
            <Button variant="soft" onClick={onDone}>
              Cancel
            </Button>
          }
        />
        {profile && (
          <Button className="na-set-actions__end" variant="danger" onClick={remove}>
            Delete profile
          </Button>
        )}
      </Actions>
      {confirming}
    </Stack>
  );
}
