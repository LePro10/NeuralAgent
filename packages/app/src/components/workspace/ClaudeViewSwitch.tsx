// Chat or terminal for Claude agents (D96: chat first, the terminal one click away). The app-wide
// choice is the default (Settings → Agents, `useUi.claudeView`, chat when never set); each agent
// can differ from it: the Chat | Terminal switch in its pane header (desktop) or the agent
// screen's menu (phone) remembers the choice for that agent only (localStorage `na.agentView`,
// the newest 200). Other engines have no chat view.
import { BubbleLeftIcon, SegmentedControl, TerminalIcon } from "fluid-goo";
import { useSyncExternalStore } from "react";
import { useUi } from "../../lib/store";

/** The app-wide default: whether Claude agents without their own choice show as a chat. */
export function useClaudeChat(_phone?: boolean): boolean {
  return useUi((u) => u.claudeView) ?? true;
}

type View = "chat" | "terminal";
const KEY = "na.agentView";
const KEEP = 200;
let views: Record<string, View> = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, View>) : {};
  } catch {
    return {};
  }
})();
const subs = new Set<() => void>();
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** Show this agent as chat or terminal from now on (on every surface of this device). */
export function setAgentChat(sid: string, chat: boolean) {
  const { [sid]: _, ...rest } = views;
  const next = { ...rest, [sid]: chat ? "chat" : "terminal" } as Record<string, View>;
  const ids = Object.keys(next);
  views = ids.length > KEEP ? Object.fromEntries(ids.slice(-KEEP).map((k) => [k, next[k]!])) : next;
  try {
    localStorage.setItem(KEY, JSON.stringify(views));
  } catch {
    /* private mode: the choice lasts for this run */
  }
  for (const f of subs) f();
}

/** Outside React (sending a file to an agent): its own choice, else the app-wide default. */
export function agentShowsChat(sid: string, appChat: boolean): boolean {
  const own = views[sid];
  return own ? own === "chat" : appChat;
}

/** Whether this agent shows the chat view: its own choice, else the app-wide default. */
export function useAgentChat(sid: string | null | undefined, _phone?: boolean): boolean {
  const app = useClaudeChat();
  const own = useSyncExternalStore(subscribe, () => (sid ? views[sid] : undefined));
  return own ? own === "chat" : app;
}

const OPTIONS = (labels: boolean) => [
  { value: "chat" as const, icon: <BubbleLeftIcon />, label: labels ? "Chat" : undefined, "aria-label": "Chat" },
  { value: "terminal" as const, icon: <TerminalIcon />, label: labels ? "Terminal" : undefined, "aria-label": "Terminal" },
];

/** The Chat | Terminal switch of one Claude agent (its pane header). `labels`: words beside the symbols. */
export function ClaudeViewSwitch({ sid, labels = true, className }: { sid: string; labels?: boolean; className?: string }) {
  const chat = useAgentChat(sid);
  return (
    <SegmentedControl
      size="sm"
      className={className}
      aria-label="Show this agent as"
      data-tour="view-switch"
      options={OPTIONS(labels)}
      value={chat ? "chat" : "terminal"}
      onValueChange={(v) => setAgentChat(sid, v === "chat")}
    />
  );
}
