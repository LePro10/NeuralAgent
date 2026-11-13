/**
 * The permission card in the fluid design (D94): Fluid Goo's `PermissionPrompt`, docked where
 * the composer sits. PromptCard.tsx works out what the CLI asks; this file only draws it.
 *
 *  ours                              Fluid Goo
 *  "Allow Claude to edit form.ts?"   eyebrow "Claude wants to" + summary "edit `form.ts`"
 *  command / diff / boxed text       detail: CodeBlock (bash) / DiffView / CodeBlock
 *  Allow once · Deny                 Allow (Enter) · Deny (Escape)
 *  "Always allow" and other "Yes,…"  the "Always allow…" menu (value = the CLI's option number)
 *  Tell Claude what to do instead    allowInstead (Deny turns into "Deny with message")
 *  terminal, dismiss                 two ChatActions in the sheet's top corner
 * The prompt stays open (controlled): the daemon replaces it once the CLI moved on.
 */
import { ChatAction, CodeBlock, PermissionPrompt, XmarkIcon } from "fluid-goo";
import { SquareTerminal } from "lucide-react";
import type { ReactNode } from "react";
import { Diff, type Row } from "./tools";

export interface FluidPermissionProps {
  tool: string;
  summary: ReactNode;
  eyebrow?: ReactNode;
  command: string;
  description: string;
  rows: Row[] | null;
  path: string;
  boxed: string;
  extra: string;
  cwd: string;
  phone: boolean;
  always: { n: string; label: string; note: string }[];
  canDeny: boolean;
  onAllow: (n?: string) => void;
  onDeny: () => void;
  onTell: (reason: string) => void;
  onTerminal: () => void;
  onDismiss: () => void;
}

export function FluidPermission(p: FluidPermissionProps) {
  const detail = p.command ? (
    <CodeBlock code={p.command} language="bash" wrap />
  ) : p.rows ? (
    <Diff rows={p.rows} path={p.path} max={p.phone ? 40 : 60} />
  ) : p.boxed ? (
    <CodeBlock code={p.boxed} wrap syntax={false} />
  ) : undefined;
  const reason = [p.description, p.extra, ...p.always.filter((a) => a.note && a.label === "Always allow").map((a) => `Always allow: ${a.note}`)].filter(Boolean).join("\n");
  return (
    <FluidDock label="Permission request" phone={p.phone} onTerminal={p.onTerminal} onDismiss={p.onDismiss}>
      <PermissionPrompt
        tool={p.tool}
        summary={p.summary}
        eyebrow={p.eyebrow}
        reason={reason ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{reason}</span> : undefined}
        detail={detail}
        cwd={p.cwd || undefined}
        state="open"
        allowInstead={p.canDeny}
        alwaysOptions={p.always.length ? p.always.map((a) => ({ value: a.n, label: a.label })) : undefined}
        onAllow={(scope) => p.onAllow(scope)}
        onDeny={(message) => (message ? p.onTell(message) : p.onDeny())}
        allowLabel="Allow once"
      />
    </FluidDock>
  );
}

/** Where a fluid card docks (permission, question): scrolls inside, terminal and dismiss on top. */
export function FluidDock({ label, phone, onTerminal, onDismiss, children }: { label: string; phone: boolean; onTerminal: () => void; onDismiss: () => void; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="relative mb-2 overflow-y-auto overscroll-contain animate-cv-rise" style={{ maxHeight: phone ? "60svh" : "min(60vh, 560px)", borderRadius: "var(--fg-radius-lg)" }}>
      {children}
      <div className="absolute top-2 right-2 flex items-center">
        <ChatAction label="Open the terminal" onClick={onTerminal}>
          <SquareTerminal size={16} strokeWidth={1.75} />
        </ChatAction>
        <ChatAction label="Dismiss (Esc)" onClick={onDismiss}>
          <XmarkIcon size={14} weight="semibold" />
        </ChatAction>
      </div>
    </div>
  );
}
