// Small shared pieces of the Settings sections: the daemon's settings with a setter, error toasts,
// a confirmation (Fluid Goo's Dialog), and the few layout helpers a section needs around the
// library's SettingsGroup / SettingRow. Styles: settings.css.
import type { Settings } from "@neuralagent/protocol";
import { inOrder, toast } from "@neuralagent/ui";
import { Select, SettingRow, Switch, type DialogAction, type SelectOption, type SettingRowProps, type SystemColor } from "fluid-goo";
import { Dialog } from "../Dialog";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { useClient, useDaemon } from "../../lib/store";
import { pathPieces, tildePath } from "./path";

export const fail = (e: unknown) => toast((e as Error).message ?? String(e), { tone: "danger" });

/** Changes sent and not yet answered, per computer. */
const coming = new WeakMap<object, Partial<Settings>>();

/** The computer's settings (kept by the daemon) and a setter that sends the whole record back. */
export function useSettings() {
  const client = useClient();
  const settings = useDaemon((c) => c.state?.settings);
  const set = (patch: Partial<Settings>) => {
    if (!settings) return;
    // The whole record goes out: a change still on its way has to be in it, or this one would undo it.
    const on = { ...coming.get(client), ...patch };
    coming.set(client, on);
    return client
      .req({ m: "settings_set", p: { settings: { ...settings, ...on } } })
      .catch(fail)
      .finally(() => coming.get(client) === on && coming.delete(client));
  };
  return { settings, set };
}

export interface Ask {
  title: string;
  message?: string;
  /** The word on the button that does it. */
  label: string;
  /** Not destructive: the button is the accent one, not red. */
  safe?: boolean;
  run: () => unknown;
  /** Once it is done and the question has gone: leave the page of what was removed. */
  then?: () => void;
  /** Asked from a menu: the name of the menu's button, which has the keyboard again afterwards. */
  from?: string;
}

/** Steps that cannot be undone ask first. Returns the function that asks and the dialog to render. */
export function useConfirm(): [(a: Ask) => void, ReactNode] {
  const [ask, setAsk] = useState<Ask | null>(null);
  // The words stay while the dialog closes.
  const [last, setLast] = useState<Ask | null>(null);
  const open = useCallback((a: Ask) => {
    // Asked from a menu: its entry is gone by the time the question is answered.
    if (a.from) document.querySelector<HTMLElement>(`button[aria-label=${JSON.stringify(a.from)}]`)?.focus({ preventScroll: true });
    setLast(a);
    setAsk(a);
  }, []);
  const shown = ask ?? last;
  const node = (
    <Dialog
      open={!!ask}
      onOpenChange={(o) => !o && setAsk(null)}
      size="sm"
      className="na-set-ask"
      title={shown?.title}
      description={shown?.message}
      actions={inOrder<DialogAction>(
        {
          label: shown?.label ?? "OK",
          variant: shown?.safe ? "preferred" : "destructive",
          onClick: async () => {
            try {
              await shown?.run();
            } catch (e) {
              return fail(e);
            }
            setAsk(null);
            shown?.then?.();
          },
        },
        { label: "Cancel" },
      )}
    />
  );
  return [open, node];
}

/** A value at the end of a row that is only read ("0.9.2", "3 days ago"). */
export function Value({ children, mono }: { children: ReactNode; mono?: boolean }) {
  return <span className={mono ? "na-set-value na-set-value--mono" : "na-set-value"}>{children}</span>;
}

/**
 * A path or a command line in a row's description: the home folder as "~", and lines that break
 * after a "/", "\" or a space, never inside a folder's name (only a name longer than the row
 * breaks). Helpers: path.ts.
 */
export function Path({ children }: { children?: string | null }) {
  if (!children) return null;
  const parts = pathPieces(tildePath(children));
  return (
    <span className="na-set-mono na-set-path" title={children}>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <wbr />}
        </span>
      ))}
    </span>
  );
}

/** The same on one line: what has no room goes out of the middle, the folder itself stays (its whole path is one click away). */
export function PathLine({ children }: { children: string }) {
  const path = tildePath(children);
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return (
    <span className="na-set-mono na-set-pathline" title={children}>
      {cut > 0 && <span>{path.slice(0, cut)}</span>}
      <span>{path.slice(Math.max(0, cut))}</span>
    </span>
  );
}

/**
 * A section's symbol on its coloured tile, as the rows of the phone's Settings list draw it (the
 * library's SettingRow tile): the desktop dialog's section list speaks the same language.
 */
export function Tile({ color, children }: { color: SystemColor | "accent"; children: ReactNode }) {
  return (
    <span className="na-set-tile" style={{ background: color === "accent" ? "var(--fg-accent)" : `var(--fg-system-${color}-solid)` }} aria-hidden>
      {children}
    </span>
  );
}

/** Several controls at the end of one row. */
export function Controls({ children }: { children: ReactNode }) {
  return <span className="na-set-controls">{children}</span>;
}

/** Fields and buttons inside a group (a group's rows are the library's; this is the padded block for a form). */
export function Block({ children, anchor }: { children: ReactNode; anchor?: string }) {
  return (
    <div className="na-set-block" data-setting={anchor}>
      {children}
    </div>
  );
}

/** Content of a group that comes and goes: it unfolds and folds away, and keeps its words on the way out. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const last = useRef(children);
  if (open) last.current = children;
  return (
    <div className="na-set-fold" data-open={open || undefined} inert={!open}>
      <div>{last.current}</div>
    </div>
  );
}

/** Buttons side by side under a form. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="na-set-actions">{children}</div>;
}

/** A section's groups, one under the other. */
export function Stack({ children }: { children: ReactNode }) {
  return <div className="na-set-stack">{children}</div>;
}

type RowBase = Omit<SettingRowProps, "control" | "htmlFor" | "onClick" | "href" | "pane" | "onChange">;

/** A row with a switch; a click on the label toggles it. `anchor` names the row for search. */
export function SwitchRow({
  checked,
  onChange,
  anchor,
  loading,
  disabled,
  ...row
}: RowBase & { checked: boolean; onChange: (v: boolean) => void; anchor?: string; loading?: boolean }) {
  const id = useId();
  return (
    <SettingRow {...row} disabled={disabled} data-setting={anchor} htmlFor={id} control={<Switch id={id} checked={checked} disabled={disabled} loading={loading} onCheckedChange={onChange} />} />
  );
}

/** On a phone-wide group the control of such a row goes under its label instead of squeezing it (settings.css). */
export const STACK = "na-set-row--stack";

/**
 * A row with one choice out of a few (a menu of options, each with a line of explanation).
 * `stack`: the options are long ("While agents work, on power"), so on a phone the menu goes under the label.
 */
export function SelectRow<T extends string>({
  value,
  options,
  onChange,
  anchor,
  disabled,
  stack,
  className,
  ...row
}: RowBase & { value: T; options: ReadonlyArray<SelectOption<T>>; onChange: (v: T) => void; anchor?: string; stack?: boolean }) {
  const name = typeof row.label === "string" ? row.label : undefined;
  return (
    <SettingRow
      {...row}
      className={[stack && STACK, className].filter(Boolean).join(" ") || undefined}
      disabled={disabled}
      data-setting={anchor}
      control={<Select aria-label={name} size="sm" value={value} options={options} disabled={disabled} onValueChange={onChange} />}
    />
  );
}
