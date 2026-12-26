// Files explorer: what you can do with a file or folder (the right-click / touch-and-hold menu and
// the viewer's "More" menu): copy its path, send it to an agent, open it on the computer, show it in
// Finder, or bring it to this device (download / share). The menus are Fluid Goo's `Menu` and
// `ContextMenu`; "which agent?" is its `Dialog`.
import type { FileEntry, Session } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { ArrowUpForwardSquareIcon, BubbleLeftIcon, CopyIcon, DownloadIcon, FolderIcon, ShareIcon, type MenuEntry } from "fluid-goo";
import { Dialog } from "../Dialog";
import { useState, type ReactNode } from "react";
import { writeClipboard } from "../../lib/clipboard";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { useBackCloses } from "../phone/overlay";
import { useClaudeChat } from "../workspace/ClaudeViewSwitch";
import { Aborted, giveToDevice, readWhole } from "./api";
import { formatSize } from "./model";
import { agentsFor, sendPathTo } from "./send";

/** Reads the whole file (reporting progress); stops asking for pieces once `signal` aborts. */
export type Fetch = (onProgress?: (done: number, total: number) => void, signal?: AbortSignal) => Promise<Blob>;

type Target = Pick<FileEntry, "path" | "name" | "dir" | "size">;

export interface FileActions {
  /** Menu entries for an entry (Fluid Goo's `MenuEntry`); `fetch` reuses a blob the viewer already has. */
  menu: (e: Target, fetch?: Fetch) => MenuEntry[];
  copyPath: (path: string) => void;
  sendToAgent: (path: string) => void;
  give: (e: Pick<FileEntry, "path" | "name" | "size">, fetch?: Fetch) => void;
  /** Render once (the agent picker). */
  sheet: ReactNode;
}

const fail = (err: Error) => void toast(err.message, { tone: "danger" });

export function useFileActions({ workspaceId, phone, onSent }: { workspaceId?: string; phone: boolean; onSent?: (sid: string) => void }): FileActions {
  const client = useClient();
  const platform = usePlatform();
  const appChat = useClaudeChat(phone);
  const agents = useDaemon((c) => c.state);
  const profiles = useDaemon((c) => c.state?.profiles);
  const [picking, setPicking] = useState<string | null>(null);
  /** The agents to choose from, as they were when the question opened: no button moves under the finger. */
  const [choice, setChoice] = useState<Session[]>([]);
  const live = agentsFor(agents, workspaceId);
  const local = platform.kind === "desktop";
  const share = !!platform.shareFile || (phone && typeof navigator !== "undefined" && "share" in navigator);
  useBackCloses(!!picking, () => setPicking(null));

  const copyPath = (path: string) =>
    void writeClipboard(path, platform).then((ok) => toast(ok ? "Path copied" : "Could not copy the path", ok ? undefined : { tone: "danger" }));

  const send = async (s: Session, path: string) => {
    try {
      const where = await sendPathTo(client, s, profiles, path, { appChat, phone, root: agents?.workspaces.find((w) => w.id === s.workspace_id)?.path });
      toast(where === "composer" ? `Added to your message for ${s.title}` : `Typed into ${s.title}`, { tone: "success" });
      onSent?.(s.id);
    } catch (e) {
      toast((e as Error).message, { tone: "danger" });
    }
  };
  const sendToAgent = (path: string) => {
    if (live.length === 0) return void toast("No agent runs in this project", { tone: "neutral" });
    if (live.length === 1) return void send(live[0]!, path);
    setChoice(live);
    setPicking(path);
  };

  const give = (e: Pick<FileEntry, "path" | "name" | "size">, fetch?: Fetch) => {
    // A long download can be stopped: no more pieces are asked for. The toast's words change in
    // place while it loads (same tone, same Cancel), so it never flickers.
    const ac = new AbortController();
    const stop = { undo: () => ac.abort(), actionLabel: "Cancel", tone: "loading" as const, glyph: "download" as const };
    const t = e.size > 512 * 1024 ? toast(`Loading ${e.name}…`, stop) : null;
    const progress = (done: number, total: number) => !ac.signal.aborted && t?.update(`Loading ${e.name}… ${formatSize(done)} of ${formatSize(total)}`, stop);
    (fetch ? fetch(progress, ac.signal) : readWhole(client, e.path, { onProgress: progress, signal: ac.signal }).then((r) => r.blob))
      .then((blob) => {
        if (ac.signal.aborted) throw new Aborted();
        return giveToDevice(platform, blob, e.name);
      })
      .then(
        (how) => (t ? t.update(how === "shared" ? "Ready" : `${e.name} downloaded`, { tone: "success", glyph: "download" }) : how === "downloaded" && toast(`${e.name} downloaded`, { tone: "success" })),
        (err: Error) => {
          if (err instanceof Aborted || ac.signal.aborted) {
            t?.dismiss();
            return void toast("Download stopped", { tone: "neutral" });
          }
          if (t) t.update(err.message, { tone: "danger" });
          else toast(err.message, { tone: "danger" });
        },
      );
  };

  const menu: FileActions["menu"] = (e, fetch) => {
    const open: MenuEntry[] = [];
    if (local && platform.openPath && !e.dir) {
      open.push({ label: "Open in default app", icon: <ArrowUpForwardSquareIcon />, onSelect: () => void platform.openPath!(e.path).catch(fail) });
    }
    if (local && platform.revealPath) {
      open.push({ label: "Show in Finder", icon: <FolderIcon />, onSelect: () => void platform.revealPath!(e.path).catch(fail) });
    }
    if (!local && !e.dir) {
      open.push({ label: share ? "Share or save…" : "Download", icon: share ? <ShareIcon /> : <DownloadIcon />, onSelect: () => give(e, fetch) });
    }
    const one = live.length === 1 ? live[0]! : null;
    return [
      ...open,
      ...(open.length ? [{ separator: true } as const] : []),
      { label: "Copy path", icon: <CopyIcon />, onSelect: () => copyPath(e.path) },
      {
        label: one ? `Send to ${one.title}` : "Send to agent…",
        icon: <BubbleLeftIcon />,
        disabled: live.length === 0,
        onSelect: () => sendToAgent(e.path),
      },
    ];
  };

  const name = picking?.split("/").pop() ?? "";
  const sheet = (
    <Dialog
      open={!!picking}
      onOpenChange={(o) => !o && setPicking(null)}
      size="sm"
      title="Send to which agent?"
      description={`${name} goes into its next message; you add the words.`}
      actions={[
        ...choice.map((s) => ({ label: s.status === "waiting" ? `${s.title} · needs you` : s.title, onClick: () => void (picking && send(s, picking)) })),
        { label: "Cancel" },
      ]}
    />
  );
  return { menu, copyPath, sendToAgent, give, sheet };
}
