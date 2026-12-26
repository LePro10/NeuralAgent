// The one list you start an agent from: in an empty pane (EmptyPane.tsx) and in "New tab"
// (NewTab.tsx). A row is the agent's mark, its name and the number that starts it. The numbers stay
// where they are; the agent started last here is the one that has the keyboard, so Enter starts it.
import type { Profile } from "@neuralagent/protocol";
import { Kbd, Spinner } from "fluid-goo";
import { useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { isThere, keysTaken } from "../../lib/keyboard";
import { AgentLogo } from "../AgentLogo";
import { choiceDetails } from "./agents";

export function AgentRows({ agents, last, active, busy, onStart, "aria-labelledby": labelledBy }: {
  agents: readonly Profile[];
  /** The one started last: it stands out and takes the keyboard. */
  last?: string;
  /** The list has the keyboard (its pane is the focused one, its dialog is open). */
  active: boolean;
  /** The id of the agent that is starting. */
  busy?: string | null;
  onStart: (p: Profile) => void;
  "aria-labelledby"?: string;
}) {
  const details = useMemo(() => choiceDetails(agents), [agents]);
  const list = useRef<HTMLDivElement>(null);
  const first = agents.some((p) => p.id === last) ? last : agents[0]?.id;

  useEffect(() => {
    const row = active && !keysTaken(list.current) && !isThere(list.current) ? list.current?.querySelector<HTMLElement>("[data-first]") : null;
    if (!row) return;
    row.focus({ preventScroll: true });
    // In a small pane: what Enter would start is in sight. (Only its own list scrolls, never the wall.)
    const box = row.closest<HTMLElement>(".na-launch, .na-newtab > .na-picks");
    if (box) box.scrollTop += Math.max(0, row.getBoundingClientRect().bottom + 12 - box.getBoundingClientRect().bottom);
  }, [active, first]);

  // The arrows walk the list; its owner listens for the numbers (`numberOf`).
  const onKeyDown = (e: KeyboardEvent) => {
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!by || e.metaKey || e.ctrlKey || e.altKey) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    const next = rows[(i + by + rows.length) % rows.length];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };

  return (
    <div ref={list} className="na-picks" role="group" aria-label={labelledBy ? undefined : "Agents"} aria-labelledby={labelledBy} onKeyDown={onKeyDown}>
      {agents.map((p, i) => (
        <button
          key={p.id}
          type="button"
          className="na-picks__row"
          data-first={p.id === first || undefined}
          aria-label={`Start ${p.name}${details[p.id] ? ` (${details[p.id]})` : ""}`}
          aria-busy={busy === p.id || undefined}
          // One row is lit, as in a menu: Enter starts the one under the pointer.
          onPointerMove={(e) => active && document.activeElement !== e.currentTarget && e.currentTarget.focus({ preventScroll: true, focusVisible: false } as FocusOptions)}
          onClick={() => onStart(p)}
        >
          <span className="na-picks__mark" aria-hidden>
            {busy === p.id ? <Spinner size="sm" /> : <AgentLogo profile={p} size={20} />}
          </span>
          <span className="na-picks__name">{p.name}</span>
          {details[p.id] && <span className="na-picks__detail">{details[p.id]}</span>}
          {i < 9 && <Kbd className="na-picks__key" keys={String(i + 1)} size="sm" variant="plain" />}
        </button>
      ))}
    </div>
  );
}

/** The agent a number key stands for (1 to 9, without a modifier, outside a text field). */
export function numberOf(e: KeyboardEvent, agents: readonly Profile[]): Profile | undefined {
  if (e.metaKey || e.ctrlKey || e.altKey || !/^[1-9]$/.test(e.key)) return undefined;
  if ((e.target as Element).closest("input, textarea, [contenteditable]")) return undefined;
  return agents[Number(e.key) - 1];
}
