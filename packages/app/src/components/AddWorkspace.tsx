// "Add workspace": a library Dialog that asks where the project is and lets you pick its folder.
//
//   where    this computer or another computer over SSH (the hosts used before, then the ones
//            from ~/.ssh/config, or a new one)
//   browse   the folders of that computer through the daemon, in this dialog: quick places
//            (where your projects are, home, recent workspaces, the usual project folders) and
//            the folder tree. On this computer the app's system dialog is one button away.
//
// R8: "This computer" used to open the system's folder dialog at once. macOS's open panel takes
// 0.7-1.6 s to build and slide in (measured with a bare AppKit probe, research-local/round-
// 2026-12-11/B-report.md), so the click felt stuck; the daemon lists a folder in 2-7 ms.
//
// `addWorkspaceFlow` keeps its contract for every caller: resolves with the new workspace or null.
import type { FsEntry, FsRoots, SshHost, SshKnown, Workspace } from "@neuralagent/protocol";
import {
  Button,
  ChipGroup,
  ClockIcon,
  DisplayIcon,
  Dialog,
  EmptyState,
  FolderIcon,
  FolderPicker,
  HouseIcon,
  LockFillIcon,
  PlusIcon,
  SettingRow,
  SettingsGroup,
  Spinner,
  TextField,
  toast,
  type TreeNode,
} from "fluid-goo";
import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import type { Platform } from "../lib/platform";
import { useClient, useDaemon, usePlatform } from "../lib/store";
import { pickHostFolder, sameHost, sshLabel } from "./FolderBrowser";

type Client = ReturnType<typeof useClient>;
/** `native`: the system's folder dialog picks; `path`: picked here (on `ssh`, a folder of that computer). */
type Choice = { kind: "native" } | { kind: "path"; path: string; ssh?: SshHost } | null;

const useChooser = create<{ resolve: ((c: Choice) => void) | null }>(() => ({ resolve: null }));

function choose(): Promise<Choice> {
  useChooser.getState().resolve?.(null);
  return new Promise((resolve) => useChooser.setState({ resolve }));
}

/** Parses `user@host:port` (or just a host name, e.g. an alias from ~/.ssh/config). */
export function parseHost(text: string): SshHost | null {
  const m = /^(?:([^@\s]+)@)?([^:@\s]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?$/i.exec(text.trim());
  if (!m) return null;
  const port = m[3] ? Number(m[3]) : undefined;
  if (port !== undefined && (port < 1 || port > 65535)) return null;
  return { host: m[2], ...(m[1] && { user: m[1] }), ...(port && { port }) };
}

/** Add workspace: asks where (this computer or an SSH host) and which folder, then adds it. */
export async function addWorkspaceFlow(client: Client, platform: Platform): Promise<Workspace | null> {
  const c = await choose();
  if (!c) return null;
  const path = c.kind === "native" ? await platform.pickFolder?.() : c.path;
  if (!path) return null;
  const ssh = c.kind === "path" ? c.ssh : undefined;
  try {
    return (await client.req({ m: "workspace_add", p: ssh ? { path, ssh, unchecked: true } : { path } })) as Workspace;
  } catch (e) {
    toast.danger((e as Error).message);
    return null;
  }
}

/** Another folder for an existing workspace (the right-click "Change folder…"). */
export async function changeFolderFlow(client: Client, platform: Platform, w: Workspace): Promise<void> {
  const path = await (w.ssh ? pickHostFolder(w.ssh) : (platform.pickFolder ?? pickHostFolder)());
  if (!path || path === w.path) return;
  try {
    await client.req({ m: "workspace_update", p: { id: w.id, path } });
    toast("Folder changed. Agents already running stay where they are.");
  } catch (e) {
    toast.danger((e as Error).message);
  }
}

type Step = { kind: "where" } | { kind: "browse"; ssh?: SshHost };

/** Mounted once (App.tsx); opens while `addWorkspaceFlow` waits for an answer. */
export function AddWorkspaceSheet() {
  const resolve = useChooser((s) => s.resolve);
  const client = useClient();
  const platform = usePlatform();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const open = resolve !== null;
  const [step, setStep] = useState<Step>({ kind: "where" });
  const [known, setKnown] = useState<SshKnown[]>([]);
  const [text, setText] = useState("");
  const [form, setForm] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep({ kind: "where" });
    setText("");
    setForm(false);
    client.req<SshKnown[]>({ m: "ssh_hosts" }).then(setKnown, () => setKnown([]));
    // This computer's places, ahead of the click that shows them.
    localRoots = client.req<FsRoots>({ m: "fs_roots", p: {} });
    localRoots.catch(() => (localRoots = null));
  }, [open, client]);

  // Hosts used before come first, then the ones from ~/.ssh/config.
  const hosts = useMemo(() => {
    const out: { host: SshHost; detail?: string }[] = [];
    for (const w of workspaces ?? []) if (w.ssh && !out.some((o) => sameHost(o.host, w.ssh))) out.push({ host: w.ssh });
    for (const k of known) {
      const h: SshHost = { host: k.alias };
      if (!out.some((o) => sameHost(o.host, h))) out.push({ host: h, detail: [k.user && `${k.user}@`, k.hostname ?? ""].join("") || undefined });
    }
    return out;
  }, [workspaces, known]);

  const done = (c: Choice) => {
    resolve?.(c);
    useChooser.setState({ resolve: null });
  };
  const parsed = parseHost(text);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && done(null)}
      size="md"
      title={step.kind === "where" ? "Add a project" : "Choose the project folder"}
      description={
        step.kind === "where"
          ? "A project is a folder on your computer. The agents you start there run side by side in panes."
          : step.ssh
            ? `On ${sshLabel(step.ssh)}`
            : "On this computer"
      }
      footer={
        step.kind === "where" ? (
          <Button variant="soft" onClick={() => done(null)}>
            Cancel
          </Button>
        ) : undefined
      }
    >
      {step.kind === "where" ? (
        <div className="na-add">
          <SettingsGroup>
            <SettingRow
              icon={<FolderIcon />}
              iconColor="blue"
              label="This computer"
              description="Browse its folders"
              onClick={() => setStep({ kind: "browse" })}
            />
          </SettingsGroup>
          <SettingsGroup
            title="Another computer (SSH)"
            footer="NeuralAgent connects with your own ssh, so your keys and ~/.ssh/config apply. Nothing to install there."
          >
            {hosts.map((h) => (
              <SettingRow key={sshLabel(h.host)} icon={<DisplayIcon />} iconColor="green" label={sshLabel(h.host)} description={h.detail} onClick={() => setStep({ kind: "browse", ssh: h.host })} />
            ))}
            {form ? (
              <form
                className="na-add__host"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (parsed) setStep({ kind: "browse", ssh: parsed });
                }}
              >
                <TextField
                  autoFocus
                  label="Host"
                  description="me@192.168.1.20, devbox, root@server.com:2222"
                  value={text}
                  onChange={(e) => setText(e.currentTarget.value)}
                  placeholder="user@host"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
                <Button type="submit" disabled={!parsed}>
                  Continue
                </Button>
              </form>
            ) : (
              <SettingRow icon={<PlusIcon />} iconColor="gray" label="New SSH connection" description="user@host, or a name from ~/.ssh/config" onClick={() => setForm(true)} />
            )}
          </SettingsGroup>
        </div>
      ) : (
        <Browse
          ssh={step.ssh}
          onBack={() => setStep({ kind: "where" })}
          onPick={(path) => done({ kind: "path", path, ssh: step.ssh })}
          system={!step.ssh && platform.pickFolder ? { label: platform.trafficLights ? "Choose in Finder…" : "Choose in a window…", pick: () => done({ kind: "native" }) } : undefined}
        />
      )}
    </Dialog>
  );
}

interface Listing {
  path: string;
  parent: string | null;
  git: boolean;
  entries: FsEntry[];
}

const NEEDS_FDA = "Needs Full Disk Access on the Mac";
const lastPart = (p: string) => p.replace(/\/+$/, "").split("/").pop() || p;
const parentOf = (p: string) => p.replace(/\/+$/, "").replace(/\/[^/]*$/, "") || "/";

/** This computer's `fs_roots`, asked for when the dialog opens. */
let localRoots: Promise<FsRoots> | null = null;

/** The folders of a computer through the daemon: quick places, then the tree under the chosen place. */
function Browse({ ssh, onBack, onPick, system }: { ssh?: SshHost; onBack: () => void; onPick: (path: string) => void; system?: { label: string; pick: () => void } }) {
  const client = useClient();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const [roots, setRoots] = useState<FsRoots | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const on = ssh ? { ssh } : {};

  const nodesOf = (l: Listing): TreeNode[] =>
    l.entries
      .filter((e) => e.dir)
      .map((e) => ({
        id: e.path,
        label: e.name,
        icon: e.needs_fda ? <LockFillIcon /> : <FolderIcon />,
        hasChildren: !e.needs_fda,
        disabled: !!e.needs_fda,
        trailing: e.needs_fda ? NEEDS_FDA : e.git ? "git" : undefined,
      }));
  const list = (path: string) => client.req<Listing>({ m: "fs_list", p: { path, ...on } });

  // Recent: the folders of the newest workspaces on this computer.
  const recent = useMemo(
    () => [...(workspaces ?? [])].filter((w) => (ssh ? sameHost(w.ssh, ssh) : !w.ssh)).sort((a, b) => b.created_at - a.created_at).slice(0, 3),
    [workspaces, ssh],
  );
  // Where the newest workspace lies is where the next project most likely is too.
  const usual = recent[0] && parentOf(recent[0].path);

  useEffect(() => {
    (!ssh && localRoots ? localRoots : client.req<FsRoots>({ m: "fs_roots", p: on })).then(
      (r) => {
        setRoots(r);
        setPlace(usual && usual !== r.home && usual.startsWith(r.home) ? usual : r.home);
      },
      (e: Error) => setFailed(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ssh?.host, ssh?.user, ssh?.port]);

  useEffect(() => {
    if (!place) return;
    setTree(null);
    setPicked(null);
    list(place).then(
      (l) => setTree(nodesOf(l)),
      (e: Error) =>
        // The usual place may be closed to the computer's NeuralAgent: home instead, quietly.
        place !== roots?.home && place === usual && roots
          ? setPlace(roots.home)
          : e.message.startsWith(NEEDS_FDA)
            ? (toast(`${NEEDS_FDA}. Turn it on once at the Mac: Settings → System.`), setTree([]))
            : setFailed(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place]);

  const places = roots
    ? [
        ...(usual && usual !== roots.home && usual.startsWith(roots.home) ? [{ value: usual, label: lastPart(usual), icon: <FolderIcon /> }] : []),
        { value: roots.home, label: "Home", icon: <HouseIcon /> },
        ...recent.map((w) => ({ value: w.path, label: w.name, icon: <ClockIcon /> })),
        ...roots.projects.filter((p) => !p.needs_fda).map((p) => ({ value: p.path, label: p.name, icon: <FolderIcon /> })),
      ].filter((p, i, all) => all.findIndex((q) => q.value === p.value) === i)
    : [];
  const target = picked ?? place;

  if (failed)
    return (
      <div className="na-add">
        <EmptyState
          size="sm"
          tone="error"
          title={ssh ? "Could not look at that computer" : "Could not read the folders"}
          description={ssh ? `${failed} If it asks for a password, add it anyway: the first terminal there asks once, then everything works.` : failed}
          actions={
            <>
              <Button variant="soft" onClick={onBack}>
                Back
              </Button>
              {ssh && <Button onClick={() => onPick("~")}>Add anyway</Button>}
            </>
          }
        />
      </div>
    );

  return (
    <div className="na-add">
      {places.length > 0 && (
        <ChipGroup type="single" size="sm" aria-label="Places" value={place ?? undefined} onValueChange={(v) => v && setPlace(v)} options={places} />
      )}
      <div className="na-add__tree">
        {tree === null ? (
          <div className="na-add__wait">
            <Spinner size="sm" label="Loading" />
          </div>
        ) : (
          <FolderPicker
            key={place ?? ""}
            root={tree}
            height={260}
            aria-label="Folders"
            emptyPathLabel={place ? lastPart(place) : undefined}
            value={picked}
            onValueChange={(id) => setPicked(id)}
            loadChildren={(node) => list(node.id).then(nodesOf)}
            onCreateFolder={async (parent, name) => {
              const made = await client.req<FsEntry>({ m: "fs_mkdir", p: { path: parent ?? place ?? "", name, ...on } });
              return { id: made.path, label: made.name, icon: <FolderIcon />, hasChildren: true };
            }}
          />
        )}
      </div>
      <div className="na-add__foot">
        <Button variant="soft" onClick={onBack}>
          Back
        </Button>
        {system && (
          <Button variant="plain" onClick={system.pick}>
            {system.label}
          </Button>
        )}
        <span className="na-add__space" />
        <Button disabled={!target} onClick={() => target && onPick(target)}>
          Add “{target ? lastPart(target) : "…"}”
        </Button>
      </div>
    </div>
  );
}
