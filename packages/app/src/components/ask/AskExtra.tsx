/**
 * What a yes would also allow ("Always allow rm commands in /work/app", "Auto-accept edits"): check marks in
 * the row of the answers. They belong there by construction, not by a margin: beside the buttons where both
 * fit, on a line above them where they do not (ask.css), never in the part of the card that scrolls away.
 */
import { CheckmarkIcon } from "fluid-goo";
import { Fragment, useLayoutEffect, useMemo, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface Extra {
  /** Names the group for a screen reader. */
  label: string;
  rows: { value: string; label: ReactNode }[];
  on: readonly string[];
  toggle: (value: string) => void;
}

/** A path goes on behind one of its slashes, not in the middle of a name. */
const soft = (label: ReactNode) => (typeof label === "string" ? label.split("/").map((part, i, all) => <Fragment key={i}>{i > 0 && "/"}{i > 0 && /\S$/.test(all[i - 1]!) && /^\S/.test(part) && <wbr />}{part}</Fragment>) : label);

export function AskExtra({ actions, extra }: { actions: HTMLElement | null; extra: Extra }) {
  // The first thing in the row, also for the Tab key and a screen reader: a portal alone would be its last.
  const host = useMemo(() => {
    const el = document.createElement("div");
    el.className = "na-ask-extra";
    return el;
  }, []);
  useLayoutEffect(() => {
    actions?.prepend(host);
    return () => host.remove();
  }, [actions, host]);
  if (!extra.rows.length) return null;
  return createPortal(
    <div role="group" aria-label={extra.label}>
      {extra.rows.map((r) => (
        <button key={r.value} type="button" role="checkbox" className="na-ask-extra__row" aria-checked={extra.on.includes(r.value)} onClick={() => extra.toggle(r.value)}>
          <span className="na-ask-extra__box" aria-hidden>
            <CheckmarkIcon size={10} weight="bold" />
          </span>
          <span className="na-ask-extra__label">{soft(r.label)}</span>
        </button>
      ))}
    </div>,
    host,
  );
}
