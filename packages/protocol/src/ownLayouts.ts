import type { LayoutNode, WorkspaceLayout } from "./gen/index.ts";

/**
 * What makes two layouts the same. The daemon's copy may order its keys another way, and it keeps sizes as
 * f32: both are brought there first, or 0.3625 here and 0.36249998 there round to two different numbers.
 */
function keyOf(l: WorkspaceLayout): string {
  const node = (n: LayoutNode): unknown => {
    if (n.type === "split") return [n.id, n.dir, n.sizes.map((s) => Math.fround(s).toFixed(3)), n.children.map(node)];
    const c = n.content;
    return [n.id, c.kind, c.kind === "terminal" ? c.session : c.kind === "browser" ? c.url : c.kind === "files" ? [c.path, c.file ?? null] : null];
  };
  return JSON.stringify([l.active_tab, l.tabs.map((t) => [t.id, t.title, t.focused, t.zoomed ?? null, node(t.root)])]);
}

/**
 * `next`, said by somebody else, with this window's own place in it: the tab in front and its focused pane, as long
 * as both are still there.
 */
export function inPlace(next: WorkspaceLayout, now: WorkspaceLayout | undefined): WorkspaceLayout {
  const tab = now?.tabs.find((t) => t.id === now.active_tab);
  const has = (n: LayoutNode): boolean => (n.type === "pane" ? n.id === tab!.focused : n.children.some(has));
  if (!tab || !next.tabs.some((t) => t.id === tab.id && has(t.root))) return next;
  return { ...next, active_tab: tab.id, tabs: next.tabs.map((t) => (t.id === tab.id ? { ...t, focused: tab.focused } : t)) };
}

/**
 * The layouts this client changed and has not heard back yet, per workspace. The daemon says every
 * change to everybody, also to who made it: an older one of our own must not undo a newer one, and
 * one from elsewhere that came in before ours is replaced by ours there too.
 */
export class OwnLayouts {
  private open = new Map<string, { keys: string[]; theirs: WorkspaceLayout | undefined }>();

  clear() {
    this.open.clear();
  }

  /** Ours is on its way; `before`: what stood until now. */
  changed(ws: string, layout: WorkspaceLayout, before: WorkspaceLayout | undefined): { refused: () => WorkspaceLayout | undefined } {
    const at = this.open.get(ws) ?? { keys: [], theirs: before };
    const key = keyOf(layout);
    at.keys.push(key);
    this.open.set(ws, at);
    return {
      /** The daemon did not take it. Returns what stands then, unless a newer one of ours does. */
      refused: () => {
        const i = at.keys.indexOf(key);
        if (i < 0) return undefined;
        const newest = i === at.keys.length - 1;
        at.keys.splice(i, 1);
        if (!at.keys.length && this.open.get(ws) === at) this.open.delete(ws);
        return newest && !at.keys.length ? at.theirs : undefined;
      },
    };
  }

  /** The daemon says a layout. True: show it. */
  heard(ws: string, layout: WorkspaceLayout): boolean {
    const at = this.open.get(ws);
    if (!at) return true;
    at.theirs = layout;
    const i = at.keys.indexOf(keyOf(layout));
    if (i >= 0) at.keys.splice(0, i + 1);
    if (!at.keys.length) this.open.delete(ws);
    return false;
  }
}
