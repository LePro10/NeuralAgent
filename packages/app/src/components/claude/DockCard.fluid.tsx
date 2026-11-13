/**
 * The docked card's frame and buttons in the fluid design (D94), for the plan approval and the
 * CLI's other menus (permission and question cards use PermissionPrompt / QuestionCard).
 *
 *  ours        Fluid Goo
 *  DockCard    a raised Fluid Goo surface (radius lg, shadow md, separators), terminal and
 *              dismiss as ChatActions; same scroll body, "Show full" on phones and footer
 *  Btn         Button: primary → primary, secondary → soft, ghost → plain, danger → danger;
 *              phones take the large (48 px) size
 */
import { cn } from "@neuralagent/ui";
import { Button, ChatAction, ChevronDownIcon, ChevronUpIcon, XmarkIcon } from "fluid-goo";
import { SquareTerminal } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export function FluidDockCard({ label, head, phone, onTerminal, onDismiss, children, footer, eyebrow }: {
  label: string;
  head: ReactNode;
  eyebrow?: ReactNode;
  phone: boolean;
  onTerminal: () => void;
  onDismiss: () => void;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [vh, setVh] = useState(() => window.visualViewport?.height ?? window.innerHeight);
  useEffect(() => {
    if (!phone) return;
    const vv = window.visualViewport;
    const fit = () => setVh(vv?.height ?? window.innerHeight);
    fit();
    vv?.addEventListener("resize", fit);
    window.addEventListener("resize", fit);
    return () => {
      vv?.removeEventListener("resize", fit);
      window.removeEventListener("resize", fit);
    };
  }, [phone]);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 4);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [children]);
  const line = { borderColor: "var(--fg-separator)" };
  return (
    <div
      role="group"
      aria-label={label}
      className="relative mb-2 flex flex-col overflow-hidden animate-cv-rise"
      style={{ maxHeight: phone ? Math.round(vh * (full ? 0.85 : 0.45)) : "min(60vh, 560px)", background: "var(--fg-surface-raised)", borderRadius: "var(--fg-radius-lg)", boxShadow: "var(--fg-shadow-md)", color: "var(--fg-label)" }}
    >
      <div className="flex flex-none items-start gap-1 px-4 pt-3 pb-1">
        <div className="min-w-0 flex-1 pt-1">
          {eyebrow && <div style={{ fontSize: "var(--fg-text-footnote)", color: "var(--fg-label-secondary)" }}>{eyebrow}</div>}
          <div className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ fontSize: "var(--fg-text-headline)", fontWeight: "var(--fg-weight-semibold)" }}>{head}</div>
        </div>
        <ChatAction label="Open the terminal" onClick={onTerminal}>
          <SquareTerminal size={16} strokeWidth={1.75} />
        </ChatAction>
        <ChatAction label="Dismiss (Esc)" onClick={onDismiss}>
          <XmarkIcon size={14} weight="semibold" />
        </ChatAction>
      </div>
      {children && (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={body} className="cv-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div>{children}</div>
          </div>
          {phone && (overflows || full) && (
            <div className="absolute right-3 bottom-1">
              <Button size="sm" variant="glass" aria-expanded={full} onClick={() => setFull((f) => !f)} leadingIcon={full ? <ChevronDownIcon size={12} weight="semibold" /> : <ChevronUpIcon size={12} weight="semibold" />}>
                {full ? "Show less" : "Show full"}
              </Button>
            </div>
          )}
        </div>
      )}
      {footer && <div className="flex-none border-t px-3 pt-2.5 pb-3" style={line}>{footer}</div>}
    </div>
  );
}

const VARIANT = { primary: "primary", secondary: "soft", ghost: "plain", danger: "danger" } as const;

export function FluidBtn({ children, kind, onClick, phone, className }: { children: ReactNode; kind: "primary" | "secondary" | "ghost" | "danger"; onClick: () => void; phone: boolean; className?: string }) {
  return (
    <Button variant={VARIANT[kind]} size={phone ? "lg" : "md"} onClick={onClick} className={cn("min-w-0", className)}>
      {children}
    </Button>
  );
}
