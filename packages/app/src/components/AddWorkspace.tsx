// "Add workspace": a library Dialog that opens on the folders of this computer. That is what nearly
// everybody wants, so nothing is asked first.
//
//   browse   a computer's folders through the daemon: quick places (where your projects are, home,
//            recent workspaces, the usual project folders) and the folder tree. On this computer the
//            app's system dialog is one button away.
//   hosts    behind "Another computer…": the SSH hosts used before, then the ones from
//            ~/.ssh/config, or a new one; picking one shows its folders
//
// R8: "This computer" used to open the system's folder dialog at once. macOS's open panel takes
// 0.7-1.6 s to build and slide in (measured with a bare AppKit probe, research-local/round-
// 2026-12-11/B-report.md), so the click felt stuck; the daemon lists a folder in 2-7 ms.
//
// `addWorkspaceFlow` keeps its contract for every caller: resolves with the new workspace or null.
// "Change folder" of a project is the same dialog: it opens where the project lies now.
import { toast } from "@neuralagent/ui";
import type { FsEntry, FsRoots, SshHost, SshKnown, Workspace } from "@neuralagent/protocol";
import {
  Button,
  ChipGroup,
  ClockIcon,
  DisplayIcon,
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
  type TreeNode,
} from "fluid-goo";
import { Dialog } from "./Dialog";
import { useEffect, useLayoutEffect, useMemo, useState, type KeyboardEvent } from "react";
import { create } from "zustand";
import type { Platform } from "../lib/platform";
import { useClient, useDaemon, usePlatform } from "../lib/store";

/** `user@host:port`, for titles. */
export const sshLabel = (h: SshHost) => `${h.user ? `${h.user}@` : ""}${h.host}${h.port ? `:${h.port}` : ""}`;
export const sameHost = (a?: SshHost | null, b?: SshHost | null) => !!a && !!b && a.host === b.host && (a.user ?? "") === (b.user ?? "") && (a.port ?? 22) === (b.port ?? 22);

/** fluid-goo gap: the "New folder" field goes with Enter and Escape and takes the keyboard with it (library-asks.md). */
export const keepKeys = (e: KeyboardEvent<HTMLElement>) => {
  if ((e.key !== "Enter" && e.key !== "Escape") || !(e.target as Element).matches("input")) return;
  const [field, box] = [e.target as Element, e.currentTarget];
  const seen = new MutationObserver(() => {
    if (field.isConnected) return;
    seen.disconnect();
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body) return;
      (box.querySelector<HTMLElement>('[role="treeitem"][aria-selected="true"]') ?? box.querySelector<HTMLElement>("button"))?.focus({ preventScroll: true });
    });
  });
  seen.observe(box, { childList: true, subtree: true });
};

type Client = ReturnType<typeof useClient>;
/** `native`: the system's folder dialog picks; `path`: picked here (on `ssh`, a folder of that computer). */
type Choice = { kind: "native" } | { kind: "path"; path: string; ssh?: SshHost } | null;

const useChooser = create<{ resolve: ((c: Choice) => void) | null; first: Folders | null; change: Workspace | null }>(() => ({ resolve: null, first: null, change: null }));

/** So long the dialog waits for its folders (a listing takes 2-7 ms); a service that hangs does not hold it back. */
const FIRST_MS = 200;

/** Opens with the folders in it: it has its size from the first frame. */
async function choose(client: Client, change: Workspace | null = null): Promise<Choice> {
  useChooser.getState().resolve?.(null);
  const first = await Promise.race([change?.ssh ? null : firstFolders(client, change).catch(() => null), new Promise<null>((late) => setTimeout(() => late(null), FIRST_MS))]);
  return new Promise((resolve) => useChooser.setState({ resolve, first, change }));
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
  const c = await choose(client);
  if (!c) return null;
  const path = c.kind === "native" ? await platform.pickFolder?.() : c.path;
  if (!path) return null;
  const ssh = c.kind === "path" ? c.ssh : undefined;
  try {
    return (await client.req({ m: "workspace_add", p: ssh ? { path, ssh, unchecked: true } : { path } })) as Workspace;
  } catch (e) {
    toast.error((e as Error).message);
    return null;
  }
}

/** Another folder for an existing workspace (the right-click "Change folder…"). */
export async function changeFolderFlow(client: Client, platform: Platform, w: Workspace): Promise<void> {
  const c = !w.ssh && platform.pickFolder ? null : await choose(client, w);
  const path = c ? c.kind === "path" && c.path : !w.ssh && (await platform.pickFolder?.());
  if (!path || path === w.path) return;
  try {
    await client.req({ m: "workspace_update", p: { id: w.id, path } });
    toast("Folder changed. Agents already running stay where they are.");
  } catch (e) {
    toast.error((e as Error).message);
  }
}

/** The folders come first: this computer's, and behind "Another computer…" the ones over SSH. */
type Step = { kind: "hosts" } | { kind: "browse"; ssh?: SshHost };

/** Mounted once (App.tsx); opens while `addWorkspaceFlow` waits for an answer. */
export function AddWorkspaceSheet() {
  const resolve = useChooser((s) => s.resolve);
  const first = useChooser((s) => s.first);
  const change = useChooser((s) => s.change);
  const client = useClient();
  const platform = usePlatform();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const open = resolve !== null;
  const [step, setStep] = useState<Step>({ kind: "browse" });
  const [known, setKnown] = useState<SshKnown[]>([]);
  const [text, setText] = useState("");
  const [form, setForm] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;
    setStep({ kind: "browse", ssh: change?.ssh ?? undefined });
    setText("");
    setForm(false);
    client.req<SshKnown[]>({ m: "ssh_hosts" }).then(setKnown, () => setKnown([]));
  }, [open, client, change]);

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
      size="lg"
      title={step.kind === "hosts" ? "Another computer" : change ? `Folder of ${change.name}` : "Choose a project folder"}
      description={
        step.kind === "hosts"
          ? "Its agents run there, over your own ssh."
          : step.ssh
            ? `On ${sshLabel(step.ssh)}`
            : change
              ? "New agents start in it. The ones that run stay where they are."
              : "Its agents run side by side in one workspace."
      }
    >
      {step.kind === "hosts" ? (
        <div className="na-add">
          <div className="na-add__hosts">
          <SettingsGroup footer="Your keys and ~/.ssh/config apply. Nothing to install there.">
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
          <div className="na-add__foot">
            <Button variant="soft" onClick={() => setStep({ kind: "browse" })}>
              Back
            </Button>
          </div>
        </div>
      ) : (
        <Browse
          key={step.ssh ? sshLabel(step.ssh) : ""}
          ssh={step.ssh}
          first={step.ssh ? null : first}
          change={change}
          onHosts={() => setStep({ kind: "hosts" })}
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

/** The quick places of a computer, and the folders in one of them. */
interface Folders {
  roots: FsRoots;
  place: string;
  tree: TreeNode[];
}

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

/** The newest workspaces on a computer. */
const recentOn = (workspaces: Workspace[] | undefined, ssh?: SshHost) => [...(workspaces ?? [])].filter((w) => (ssh ? sameHost(w.ssh, ssh) : !w.ssh)).sort((a, b) => b.created_at - a.created_at).slice(0, 3);
/** Where the newest workspace lies is where the next project most likely is too. */
const usualOf = (recent: Workspace[]) => recent[0] && parentOf(recent[0].path);
const startOf = (roots: FsRoots, usual: string | undefined) => (usual && usual !== roots.home && usual.startsWith(roots.home) ? usual : roots.home);

/** What the dialog shows first on this computer. */
async function firstFolders(client: Client, change: Workspace | null): Promise<Folders> {
  const roots = await client.req<FsRoots>({ m: "fs_roots", p: {} });
  const place = startOf(roots, change ? parentOf(change.path) : usualOf(recentOn(client.state?.workspaces)));
  return { roots, place, tree: nodesOf(await client.req<Listing>({ m: "fs_list", p: { path: place } })) };
}

/** The folders of a computer through the daemon: quick places, then the tree under the chosen place. */
function Browse({ ssh, first, change, onHosts, onPick, system }: { ssh?: SshHost; first: Folders | null; change: Workspace | null; onHosts: () => void; onPick: (path: string) => void; system?: { label: string; pick: () => void } }) {
  const client = useClient();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const [roots, setRoots] = useState<FsRoots | null>(first?.roots ?? null);
  const [failed, setFailed] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(first?.place ?? null);
  const [tree, setTree] = useState<{ place: string; nodes: TreeNode[] } | null>(first && { place: first.place, nodes: first.tree });
  const [picked, setPicked] = useState<string | null>(null);
  // The home folder is only where the list starts: it counts as the choice once its chip was pressed.
  const [meant, setMeant] = useState(false);
  const on = ssh ? { ssh } : {};
  const list = (path: string) => client.req<Listing>({ m: "fs_list", p: { path, ...on } });

  const recent = useMemo(() => recentOn(workspaces, ssh), [workspaces, ssh]);
  const usual = change ? parentOf(change.path) : usualOf(recent);

  useEffect(() => {
    if (first) return;
    client.req<FsRoots>({ m: "fs_roots", p: on }).then(
      (r) => {
        setRoots(r);
        setPlace(startOf(r, usual));
      },
      (e: Error) => setFailed(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, ssh?.host, ssh?.user, ssh?.port]);

  useEffect(() => {
    if (!place || tree?.place === place) return;
    // Here the next list is there in a moment: the old one stays until then.
    if (ssh) setTree(null);
    setPicked(null);
    let left = false;
    list(place).then(
      (l) => left || setTree({ place, nodes: nodesOf(l) }),
      (e: Error) =>
        left ||
        // The usual place may be closed to the computer's NeuralAgent: home instead, quietly.
        (place !== roots?.home && place === usual && roots
          ? setPlace(roots.home)
          : e.message.startsWith(NEEDS_FDA)
            ? (toast(`${NEEDS_FDA}. Turn it on once at the Mac: Settings → System.`), setTree({ place, nodes: [] }))
            : setFailed(e.message)),
    );
    return () => void (left = true);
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
  const chosen = picked ?? (place !== roots?.home || meant ? place : null);
  // (The folder it has, and the one that holds it, are only where one looks around.)
  const target = change && (chosen === change.path || (chosen === usual && !picked && !meant)) ? null : chosen;

  if (failed)
    return (
      <div className="na-add">
        <div className="na-add__failed">
        <EmptyState
          size="sm"
          tone="error"
          title={ssh ? "Could not look at that computer" : "Could not read the folders"}
          description={failed}
          actions={
            <>
              {!change && (
                <Button variant="soft" onClick={onHosts}>
                  {ssh ? "Back" : "Another computer…"}
                </Button>
              )}
              {ssh && !change && <Button onClick={() => onPick("~")}>Add anyway</Button>}
            </>
          }
        />
        </div>
      </div>
    );

  return (
    <div className="na-add">
      <div className="na-add__places">
        {places.length > 0 && (
          <ChipGroup type="single" size="sm" aria-label="Places" value={place ?? undefined} onClick={() => setMeant(true)} onValueChange={(v) => v && setPlace(v)} options={places} />
        )}
      </div>
      <div className="na-add__tree" onKeyDownCapture={keepKeys}>
        {tree === null ? (
          <div className="na-add__wait">
            <Spinner size="sm" label="Loading" />
          </div>
        ) : (
          <>
          {tree.nodes.length === 0 && <p className="na-add__none">No folders in “{lastPart(tree.place)}”</p>}
          <FolderPicker
            key={tree.place}
            root={tree.nodes}
            height={260}
            aria-label="Folders"
            emptyPathLabel={lastPart(tree.place)}
            value={picked}
            onValueChange={(id) => setPicked(id)}
            loadChildren={(node) => list(node.id).then(nodesOf)}
            onCreateFolder={async (parent, name) => {
              const made = await client.req<FsEntry>({ m: "fs_mkdir", p: { path: parent ?? place ?? "", name, ...on } });
              return { id: made.path, label: made.name, icon: <FolderIcon />, hasChildren: true };
            }}
          />
          </>
        )}
      </div>
      <div className="na-add__foot">
        {!change && (
          <Button variant={ssh ? "soft" : "plain"} size={ssh ? "md" : "sm"} onClick={onHosts}>
            {ssh ? "Back" : "Another computer…"}
          </Button>
        )}
        {system && (
          <Button variant="plain" size="sm" onClick={system.pick}>
            {system.label}
          </Button>
        )}
        <span className="na-add__space" />
        <Button className="na-add__do" title={target ?? undefined} disabled={!target} onClick={() => target && onPick(target)}>
          {target ? <span className="na-add__name">{change ? "Use" : "Add"} “{lastPart(target)}”</span> : change ? "Choose another folder" : "Add"}
        </Button>
      </div>
    </div>
  );
}
