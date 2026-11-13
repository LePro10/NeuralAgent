/**
 * Workspace chrome in the fluid design (D94, docs/notes/fluid-design.md), built from Fluid Goo:
 *
 *  FluidTabStrip   → `TerminalTabs`' strip (`fg-terminal-tabs__list/__tab/__close/__add`) inside a
 *                    glass capsule (`fg-toolbar-group`), with its liquid thumb (`useLiquidEdges` +
 *                    `squashFor`, as the package moves it). Built from the parts because our tabs
 *                    carry a status dot, keep their own width and live in the layout store.
 *  FluidBarGroup   → `ToolbarGroup`; `FluidBarButton` → `ToolbarButton` (icon or capsule with label).
 *                    `compact` fits a pane header (32 px capsule, 28 px buttons).
 */
import { PlusIcon, ToolbarButton, ToolbarGroup, XmarkIcon, squashFor, useLiquidEdges } from "fluid-goo";
import { cn } from "@neuralagent/ui";
import { forwardRef, useLayoutEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export interface StripTab {
  id: string;
  title: string;
  /** A status dot before the title. */
  lead?: ReactNode;
}

export function FluidTabStrip({ tabs, active, onSelect, onClose, onAdd }: { tabs: StripTab[]; active: string; onSelect: (id: string) => void; onClose: (id: string) => void; onAdd: () => void }) {
  const list = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const refs = useRef(new Map<string, HTMLDivElement>());
  const placed = useRef(false);
  const edges = useLiquidEdges((start, end, stretch) => {
    const el = thumb.current;
    if (!el) return;
    el.style.width = `${Math.max(0, end - start)}px`;
    el.style.translate = `${start}px 0`;
    el.style.transform = `scaleY(${squashFor(stretch, 0.35, 0.3)})`;
  });
  const place = (immediate: boolean) => {
    const tab = refs.current.get(active);
    if (tab) edges.moveTo(tab.offsetLeft, tab.offsetLeft + tab.offsetWidth, { immediate });
  };
  const placeRef = useRef(place);
  placeRef.current = place;
  useLayoutEffect(() => {
    place(!placed.current);
    placed.current = true;
    tabs.find((t) => t.id === active) && refs.current.get(active)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.map((t) => `${t.id}:${t.title}`).join("|")]);
  // A title or a status dot changes a tab's width: follow it without the spring.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => placeRef.current(true));
    for (const c of el.children) ro.observe(c);
    return () => ro.disconnect();
  }, [tabs.length]);

  const onKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === active);
    const to = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (to === null || !tabs.length) return;
    e.preventDefault();
    const next = tabs[(to + tabs.length) % tabs.length]!;
    onSelect(next.id);
    refs.current.get(next.id)?.focus();
  };

  return (
    <div className="fg-toolbar-group fg-material flex min-w-0 items-center gap-1" data-tauri-drag-region>
      <div ref={list} role="tablist" aria-label="Tabs" aria-orientation="horizontal" onKeyDown={onKey} className="fg-terminal-tabs__list scroll-x h-8 items-stretch">
        <span ref={thumb} className="fg-terminal-tabs__thumb" aria-hidden />
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <div
              key={t.id}
              ref={(el) => void (el ? refs.current.set(t.id, el) : refs.current.delete(t.id))}
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              title={t.title}
              onClick={() => !on && onSelect(t.id)}
              className={cn("fg-terminal-tabs__tab group max-w-52 flex-none cursor-default", on && "is-active")}
            >
              {t.lead && <span className="fg-terminal-tabs__icon">{t.lead}</span>}
              <span className="fg-terminal-tabs__label">{t.title}</span>
              <button
                type="button"
                className="fg-terminal-tabs__close group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={`Close ${t.title}`}
                title={`Close ${t.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(t.id);
                }}
              >
                <XmarkIcon size={11} weight="bold" />
              </button>
            </div>
          );
        })}
      </div>
      <button type="button" className="fg-terminal-tabs__add size-8" aria-label="New tab" title="New tab (⌘T)" onClick={onAdd}>
        <PlusIcon size={14} weight="semibold" />
      </button>
    </div>
  );
}

const COMPACT = { ["--fg-tb-size" as string]: "28px" } as CSSProperties;

export function FluidBarGroup({ label, compact, className, children }: { label: string; compact?: boolean; className?: string; children: ReactNode }) {
  return (
    <ToolbarGroup aria-label={label} className={cn("shrink-0", compact && "h-8", className)}>
      {children}
    </ToolbarGroup>
  );
}

type BarButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { icon: ReactNode; label: string; compact?: boolean; active?: boolean; children?: ReactNode };

/** An icon button (`label` is its name and tooltip), or a capsule when it has `children`. */
export const FluidBarButton = forwardRef<HTMLButtonElement, BarButtonProps>(function FluidBarButton({ icon, label, compact, children, style, title, ...rest }, ref) {
  return (
    <ToolbarButton ref={ref} icon={icon} aria-label={children == null ? label : undefined} title={title ?? label} style={compact ? { ...COMPACT, ...style } : style} {...rest}>
      {children}
    </ToolbarButton>
  );
});
