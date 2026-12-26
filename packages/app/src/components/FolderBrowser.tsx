// Folder picker for clients without a native one (phones, browsers): browses the folders of the
// host computer (or an SSH host) through the daemon. Fluid Goo's FolderPicker (a path bar, the
// folder outline that opens as you go, "New folder") in its Dialog on the desktop and a bottom
// Drawer on the phone. Top level: the home folder, the usual project folders and recent projects.
import type { FsEntry, FsRoots, SshHost } from "@neuralagent/protocol";
import { toast, useLayoutMode } from "@neuralagent/ui";
import { Button, ChipGroup, ClockIcon, Drawer, EmptyState, FolderIcon, FolderPicker, HouseIcon, LockFillIcon, Skeleton, type TreeNode } from "fluid-goo";
import { Dialog } from "./Dialog";
import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { create } from "zustand";
import { useClient, useDaemon } from "../lib/store";
import { useBackCloses } from "./phone/overlay";

interface Listing {
  path: string;
  parent: string | null;
  git: boolean;
  entries: FsEntry[];
}

/** What the daemon says where macOS would first ask on the computer (permissions.rs NEEDS_FDA). */
const NEEDS_FDA = "Needs Full Disk Access on the Mac";
const locked = () => toast(`${NEEDS_FDA}. Turn it on once at the Mac: Settings → System.`, { tone: "neutral" });

/** Opens the host folder browser; resolves with the chosen path, or null when closed. */
const useBrowser = create<{ resolve: ((p: string | null) => void) | null; ssh: SshHost | null }>(() => ({ resolve: null, ssh: null }));

/** `ssh`: browse that computer (through the daemon) instead of the host itself. */
export function pickHostFolder(ssh?: SshHost): Promise<string | null> {
  useBrowser.getState().resolve?.(null);
  return new Promise((resolve) => useBrowser.setState({ resolve, ssh: ssh ?? null }));
}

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

const lastPart = (path: string) => path.replace(/\/+$/, "").split("/").pop() || path;

/** A folder in the outline; one macOS guards is shown locked and never opened from here. */
const nodeOf = (e: FsEntry): TreeNode => ({
  id: e.path,
  label: e.name,
  icon: e.needs_fda ? <LockFillIcon /> : <FolderIcon />,
  hasChildren: !e.needs_fda,
  disabled: !!e.needs_fda,
  trailing: e.needs_fda ? "Full Disk Access" : e.git ? "git" : undefined,
});

/**
 * Mounted once (App.tsx): opens while `pickHostFolder` waits. Same anatomy as the Add-workspace
 * browser (AddWorkspace.tsx): the places as chips, then the folder outline under the chosen place.
 */
export function FolderBrowserSheet() {
  const resolve = useBrowser((s) => s.resolve);
  const ssh = useBrowser((s) => s.ssh);
  const client = useClient();
  const phone = useLayoutMode() === "phone";
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const [roots, setRoots] = useState<FsRoots | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [tree, setTree] = useState<TreeNode[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);
  const open = resolve !== null;
  const on = ssh ? { ssh } : {};
  const list = (path: string) => client.req<Listing>({ m: "fs_list", p: { path, ...on } });

  useEffect(() => {
    if (!open) return;
    setRoots(null);
    setFailed(null);
    setPlace(null);
    client.req<FsRoots>({ m: "fs_roots", p: on }).then(
      (r) => {
        setRoots(r);
        setPlace(r.home);
      },
      (e: Error) => setFailed(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, client, ssh, asked]);

  useEffect(() => {
    if (!place) return;
    setTree(null);
    setPicked(null);
    list(place).then(
      (l) => setTree(l.entries.filter((e) => e.dir).map(nodeOf)),
      (e: Error) => (e.message.startsWith(NEEDS_FDA) ? (locked(), setTree([])) : setFailed(e.message)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place]);

  const close = (path: string | null) => {
    resolve?.(path);
    useBrowser.setState({ resolve: null, ssh: null });
  };
  useBackCloses(open && phone, () => close(null));

  // Recent: the folders of the newest workspaces on that computer.
  const recent = useMemo(() => [...(workspaces ?? [])].filter((w) => (ssh ? sameHost(w.ssh, ssh) : !w.ssh)).sort((a, b) => b.created_at - a.created_at).slice(0, 3), [workspaces, ssh]);
  const places = roots
    ? [
        { value: roots.home, label: "Home", icon: <HouseIcon /> },
        ...recent.map((w) => ({ value: w.path, label: w.name, icon: <ClockIcon /> })),
        ...roots.projects.filter((p) => !p.needs_fda).map((p) => ({ value: p.path, label: p.name, icon: <FolderIcon /> })),
      ].filter((p, i, all) => all.findIndex((q) => q.value === p.value) === i)
    : [];
  const target = picked ?? place;
  const where = ssh ? `On ${sshLabel(ssh)}` : "On the host computer";

  const loadChildren = (node: TreeNode) =>
    list(node.id).then(
      (l) => l.entries.filter((e) => e.dir).map(nodeOf),
      (e: Error) => {
        if (e.message.startsWith(NEEDS_FDA)) locked();
        else toast(e.message, { tone: "danger" });
        throw e;
      },
    );

  const body = failed ? (
    <EmptyState
      tone="error"
      size="sm"
      title={ssh ? "Could not look at that computer" : "Could not read the folders"}
      description={failed}
      actions={
        <Button variant="soft" size="sm" onClick={() => setAsked((n) => n + 1)}>
          Try again
        </Button>
      }
    />
  ) : (
    <div className="na-pick" onKeyDownCapture={keepKeys}>
      {places.length > 0 && <ChipGroup type="single" size={phone ? "md" : "sm"} aria-label="Places" value={place ?? undefined} onValueChange={(v) => v && setPlace(v)} options={places} />}
      {tree === null ? (
        <Skeleton lines={6} label="Loading folders" />
      ) : (
        <FolderPicker
          key={place ?? ""}
          root={tree}
          height={phone ? 340 : 300}
          aria-label="Folders"
          emptyPathLabel={place ? (place === roots?.home ? "Home" : lastPart(place)) : undefined}
          value={picked}
          onValueChange={(id) => setPicked(id)}
          loadChildren={loadChildren}
          onCreateFolder={async (parent, name) => nodeOf(await client.req<FsEntry>({ m: "fs_mkdir", p: { path: parent ?? place ?? "", name: name.trim(), ...on } }))}
        />
      )}
    </div>
  );

  const useLabel = target ? `Use “${target === roots?.home ? "Home" : lastPart(target)}”` : "Choose";
  const use = () => target && close(target);

  if (phone) {
    return (
      <Drawer
        open={open}
        onOpenChange={(o) => !o && close(null)}
        side="bottom"
        detents={["large"]}
        title="Choose a folder"
        description={where}
        footer={
          <Button variant="primary" size="lg" fullWidth disabled={!target || !!failed} onClick={use}>
            {useLabel}
          </Button>
        }
      >
        {body}
      </Drawer>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && close(null)}
      size="lg"
      title="Choose a folder"
      description={where}
      footer={
        <>
          <Button variant="soft" onClick={() => close(null)}>
            Cancel
          </Button>
          {!failed && (
            <Button className="na-add__do" variant="primary" disabled={!target} onClick={use}>
              {useLabel}
            </Button>
          )}
        </>
      }
    >
      {body}
    </Dialog>
  );
}
