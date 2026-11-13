/**
 * Sidebar in the fluid design (D94), same props as ours: Fluid Goo's macOS-26 sidebar.
 *
 * Fluid Goo's `AppShell`/`NavList` cannot take our slots (rail + peek + pin, activity marks,
 * context menus, drag to reorder, rename in place, brand, account foot), so it is built from
 * their parts:
 *
 *  island      → `fg-shell__sidebar-panel fg-material` (the package's floating glass panel);
 *                collapsed it is clearer glass without the drop shadow
 *  rows        → `fg-nav__item` (symbols in the accent, macOS), group labels `fg-nav__label`
 *  selection   → NavList's liquid drop (`fg-nav__drop`, `useLiquidEdges` + `squashFor`)
 *  symbols     → search / pin / settings from Fluid Goo (magnifying glass, sidebar.left, gear)
 *
 * Peek on rest, pin (⌘\), ⌘1–9, ⌘K, context menus, reorder, rename, `--sidebar-space` and the
 * shell report are the neural behaviour, unchanged.
 */
import { motion, Reorder } from 'motion/react';
import { GearIcon, MagnifyingglassIcon, SidebarLeftIcon, squashFor, useLiquidEdges } from 'fluid-goo';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { MOD_KEY } from '../../lib/hooks';
import { SPRING } from '../../lib/motion';
import { useShell } from '../../lib/surface';
import { PLACES } from '../../lib/tokens';
import { ACTIVITY_LABEL, ActivityMark } from '../core/Activity';
import { ContextMenu } from '../overlays/ContextMenu';
import type { SidebarItem } from './Sidebar';

const RAIL = 60, OPEN = 196, INSET = 8;
const INTENT_OUT = 240;
const REST_SLOP = 8;

const kbdStyle = { fontSize: 'var(--fg-text-caption2)', color: 'var(--fg-label-tertiary)', fontFamily: 'var(--fg-font-sans)', letterSpacing: '.04em' } as const;

export function FluidSidebar<T extends string>({ items: given, value, onChange, brand, above, footer, onSettings, settingsActive, search, shortcuts = true, openDelay = 200, pinned: pinnedProp, onPinnedChange, onReorder, renaming, onRename, className }: {
  items: SidebarItem<T>[];
  value: T;
  onChange: (id: T) => void;
  brand?: { mark: ReactNode; word?: ReactNode; onClick?: () => void };
  above?: (open: boolean) => ReactNode;
  footer?: (open: boolean) => ReactNode;
  onSettings?: () => void;
  settingsActive?: boolean;
  search?: () => void;
  shortcuts?: boolean;
  openDelay?: number;
  pinned?: boolean;
  onPinnedChange?: (v: boolean) => void;
  onReorder?: (ids: T[], moved: T) => void;
  renaming?: T | null;
  onRename?: (id: T, name: string | null) => void;
  className?: string;
}) {
  const [order, setOrder] = useState<T[] | null>(null);
  const orderRef = useRef<T[] | null>(null);
  orderRef.current = order;
  const runKeyRef = useRef('');
  const runIds = given.filter((i) => i.reorder).map((i) => i.id);
  const runKey = runIds.join('\n');
  runKeyRef.current = runKey;
  useEffect(() => {
    if (!order) return;
    if (order.join('\n') === runKey) { setOrder(null); return; }
    const t = window.setTimeout(() => setOrder(null), 2000);
    return () => window.clearTimeout(t);
  }, [order, runKey]);
  const items = order && order.length === runIds.length && order.every((id) => runIds.includes(id))
    ? (() => { const byId = new Map(given.map((i) => [i.id, i])); let k = 0; return given.map((i) => (i.reorder ? byId.get(order[k++])! : i)); })()
    : given;
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState<T | null>(null);
  const dragged = useRef(false);
  const [ownPin, setOwnPin] = useState(false);
  const pinned = pinnedProp ?? ownPin;
  const setPinned = (v: boolean) => { setOwnPin(v); onPinnedChange?.(v); };
  const [peek, setPeek] = useState(false);
  const open = pinned || peek || menuOpen || !!renaming || !!dragging;
  const shell = useShell();
  const timer = useRef(0);
  const clicked = useRef(false);
  const frame = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(0);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFull(el.clientHeight - INSET * 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => { shell?.setSidebarSpace(INSET * 2 + (pinned ? OPEN : RAIL)); }, [pinned, shell]);
  useLayoutEffect(() => () => shell?.setSidebarSpace(0), [shell]);

  const intend = (v: boolean) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeek(v), v ? openDelay : INTENT_OUT);
  };
  const rest = useRef({ x: 0, y: 0 });
  const restAt = (e: ReactPointerEvent) => { rest.current = { x: e.clientX, y: e.clientY }; };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!shortcuts) return;
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (search && e.key.toLowerCase() === 'k') { e.preventDefault(); search(); return; }
      if (e.key === '\\') { e.preventDefault(); setPinned(!pinned); setPeek(false); return; }
      const i = Number(e.key) - 1;
      if (i >= 0 && i < Math.min(9, items.length)) { e.preventDefault(); onChange(items[i].id); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // NavList's liquid selection: one drop that flows to the active row.
  const list = useRef<HTMLUListElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const edges = useLiquidEdges((start, end, stretch) => {
    const el = drop.current;
    if (!el) return;
    el.style.height = `${Math.max(0, end - start)}px`;
    el.style.translate = `0 ${start}px`;
    el.style.transform = `scaleX(${squashFor(stretch, 0.1, 0.07)})`;
  });
  const place = (immediate: boolean) => {
    const ul = list.current, el = drop.current;
    if (!ul || !el) return;
    const row = ul.querySelector<HTMLElement>('[data-active]');
    el.style.opacity = row ? '1' : '0';
    if (!row) return;
    let top = 0;
    for (let n: HTMLElement | null = row; n && n !== ul; n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
    edges.moveTo(top, top + row.offsetHeight, { immediate });
  };
  useLayoutEffect(() => { place(!placed.current); placed.current = true; });
  useEffect(() => {
    const ul = list.current;
    if (!ul) return;
    const ro = new ResizeObserver(() => place(true));
    ro.observe(ul);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fade = 'whitespace-nowrap transition-opacity duration-200';
  const show = { opacity: open ? 1 : 0, transitionDelay: open ? '60ms' : '0ms' };
  const heading = (it: SidebarItem<T>, i: number) => {
    const head = it.group !== undefined ? (i === 0 || items[i - 1].group !== it.group ? it.group : null) : it.groupStart ? '' : null;
    if (head === null || i === 0) return null;
    return (
      <div className="relative mt-2 h-6" aria-hidden={!head || undefined}>
        <span className="absolute top-1/2 left-[19px] h-px w-[14px] transition-opacity duration-200" style={{ background: 'var(--fg-separator)', opacity: open && head ? 0 : 1 }} />
        {head && <span className={cn('fg-nav__label absolute top-1/2 left-0 !m-0 -translate-y-1/2', fade)} style={show}>{head}</span>}
      </div>
    );
  };
  const row = (it: SidebarItem<T>, i: number) => {
    const active = it.id === value;
    const sig = it.signal ?? (it.place ? PLACES[it.place].signal : undefined);
    const editing = renaming === it.id;
    const cls = cn('fg-nav__item group !pl-[13px]', active && 'is-active');
    const inner = (
      <>
        <span className="fg-nav__icon relative" style={active && sig ? { color: `var(--color-signal-${sig})` } : undefined}>
          <it.Icon size={17} strokeWidth={active ? 1.9 : 1.7} />
          {it.activity ? <ActivityMark activity={it.activity} edge="ring-chrome" size={7} /> : it.badge && <i className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full" style={{ background: 'var(--fg-system-red)' }} />}
        </span>
        {editing ? (
          <RenameField name={it.label} onDone={(name) => onRename?.(it.id, name)} />
        ) : (
          <span className={cn('fg-nav__text', fade)} style={{ ...show, fontWeight: active ? 'var(--fg-weight-semibold)' : undefined }}>{it.label}</span>
        )}
        {shortcuts && i < 9 && !editing && <kbd className={cn('ml-auto opacity-0 transition-opacity', open && 'group-hover:opacity-100')} style={kbdStyle}>{MOD_KEY}{i + 1}</kbd>}
      </>
    );
    const button = editing ? <div className={cls} data-active={active || undefined}>{inner}</div> : (
      <button type="button" onClick={() => { if (dragged.current) return; haptic('select'); onChange(it.id); }} aria-current={active ? 'page' : undefined} aria-label={it.label}
        aria-description={it.activity ? ACTIVITY_LABEL[it.activity] : typeof it.badge === 'string' ? it.badge : undefined}
        title={it.title} data-active={active || undefined} className={cn(cls, dragging === it.id && '!bg-[var(--fg-fill-tertiary)]')}>
        {inner}
      </button>
    );
    return it.menu && !editing ? <ContextMenu items={it.menu} radius={999} onOpenChange={setMenuOpen}>{button}</ContextMenu> : button;
  };

  return (
    <div ref={frame} className={cn('pointer-events-none absolute inset-y-0 left-0 z-[var(--z-sidebar)] flex items-center', className)} style={{ padding: INSET }}>
      <motion.nav
        aria-label="Main"
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') { clicked.current = false; restAt(e); intend(true); } }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse' || peek || clicked.current) return;
          if (Math.hypot(e.clientX - rest.current.x, e.clientY - rest.current.y) > REST_SLOP) { restAt(e); intend(true); }
        }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') { clicked.current = false; intend(false); } }}
        onPointerDown={() => { if (!peek) { clicked.current = true; window.clearTimeout(timer.current); } }}
        onFocus={(e) => { if ((e.target as HTMLElement).matches(':focus-visible')) { window.clearTimeout(timer.current); setPeek(true); } }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setPeek(false); }}
        className="fg-shell__sidebar-panel fg-material pointer-events-auto max-h-full p-2"
        initial={false}
        animate={{ width: open ? OPEN : RAIL, height: open && full ? full : 'auto' }}
        style={{
          ['--fg-shell-radius' as string]: '18px', ['--fg-shell-inset' as string]: '8px',
          ...(open ? {} : { ['--fg-translucency' as string]: 0.7, boxShadow: 'inset 0 0 0 1px var(--fg-glass-edge)' }),
        }}
        transition={SPRING.sheet}
      >
        <div className="mb-3 flex h-10 shrink-0 items-center">
          {brand && (
            <button type="button" onClick={brand.onClick} className="flex h-10 min-w-0 flex-1 items-center gap-3 rounded-full px-[12px]" aria-label="Home">
              <span className="block">{brand.mark}</span>
              {brand.word && <span className={fade} style={show}>{brand.word}</span>}
            </button>
          )}
          <button type="button" onClick={() => { setPinned(!pinned); setPeek(false); }} aria-pressed={pinned} aria-keyshortcuts="Control+\ Meta+\"
            aria-label={pinned ? 'Collapse sidebar' : 'Keep sidebar open'} title={`${pinned ? 'Collapse' : 'Keep open'}  ${MOD_KEY}\\`}
            tabIndex={open ? 0 : -1}
            className={cn('fg-toolbar-button is-grouped ml-auto shrink-0 !size-7', pinned && 'is-active', !open && 'pointer-events-none')}
            style={{ ...show, transition: 'opacity .2s' }}>
            <span className="fg-toolbar-button__icon"><SidebarLeftIcon size={15} /></span>
          </button>
        </div>
        {search && (
          <button type="button" onClick={search} aria-keyshortcuts="Control+K Meta+K" aria-label="Search"
            className="fg-nav__item group mb-1.5 shrink-0 !pl-[14px]"
            style={{ color: 'var(--fg-label-secondary)', background: open ? 'var(--fg-fill-quaternary)' : undefined }}>
            <span className="fg-nav__icon" style={{ color: 'inherit' }}><MagnifyingglassIcon size={15} /></span>
            <span className={cn('fg-nav__text', fade)} style={show}>Search</span>
            <kbd className={cn('ml-auto opacity-0 transition-opacity', open && 'group-hover:opacity-100')} style={kbdStyle}>{MOD_KEY}K</kbd>
          </button>
        )}
        <motion.ul ref={list} layoutScroll className="fg-nav relative -mx-2 !flex min-h-0 flex-1 !flex-col !gap-px overflow-y-auto px-2 [scrollbar-width:none]">
          <span ref={drop} className="fg-nav__drop !inset-x-2" aria-hidden="true" />
          {items.map((it, i) => {
            if (it.reorder && onReorder) {
              if (i > 0 && items[i - 1].reorder) return null;
              let end = i;
              while (end < items.length && items[end].reorder) end++;
              const run = items.slice(i, end);
              return (
                <li key={`run-${it.group ?? i}`}>
                  {heading(it, i)}
                  <Reorder.Group as="ul" axis="y" values={run.map((r) => r.id)} onReorder={(ids: T[]) => { orderRef.current = ids; setOrder(ids); }} className="flex flex-col gap-px">
                    {run.map((r, k) => (
                      <Reorder.Item key={r.id} as="li" value={r.id} className="relative"
                        onDragStart={() => { dragged.current = true; setDragging(r.id); }}
                        onDragEnd={() => {
                          setDragging(null);
                          window.setTimeout(() => { dragged.current = false; }, 0);
                          const ids = orderRef.current;
                          if (ids && ids.join('\n') !== runKeyRef.current) onReorder(ids, r.id);
                        }}
                        whileDrag={{ scale: 1.03 }}>
                        {row(r, i + k)}
                      </Reorder.Item>
                    ))}
                  </Reorder.Group>
                </li>
              );
            }
            return (
              <li key={it.id}>
                {heading(it, i)}
                {row(it, i)}
              </li>
            );
          })}
        </motion.ul>

        {above && <div className="shrink-0">{above(open)}</div>}
        {(footer || onSettings) && (
          <div className="-mx-2 -mb-2 mt-2 flex shrink-0 items-center gap-1 p-2 transition-[background-color,box-shadow] duration-300"
            style={open ? { background: 'var(--fg-fill-quaternary)', boxShadow: 'inset 0 1px 0 0 var(--fg-separator)' } : undefined}>
            <div className="min-w-0 flex-1">{footer?.(open)}</div>
            {onSettings && (
              <button type="button" onClick={() => { haptic('select'); onSettings(); }} aria-label="Settings" title="Settings" tabIndex={open ? 0 : -1}
                aria-current={settingsActive ? 'page' : undefined}
                className={cn('fg-toolbar-button is-grouped shrink-0 overflow-hidden', settingsActive && 'is-active', open ? '!size-8' : 'pointer-events-none !h-8 !w-0')}
                style={{ ...show, transition: 'opacity .2s' }}>
                <span className="fg-toolbar-button__icon"><GearIcon size={16} /></span>
              </button>
            )}
          </div>
        )}
      </motion.nav>
    </div>
  );
}

function RenameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [v, setV] = useState(name);
  const done = useRef(false);
  const finish = (n: string | null) => { if (done.current) return; done.current = true; onDone(n); };
  return (
    <input
      autoFocus
      value={v}
      aria-label="Name"
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setV(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(v.trim() && v.trim() !== name ? v.trim() : null);
        if (e.key === 'Escape') finish(null);
      }}
      onBlur={() => finish(v.trim() && v.trim() !== name ? v.trim() : null)}
      className="relative -my-1 -ml-1.5 h-7 min-w-0 flex-1 rounded-full px-2 outline-none"
      style={{ background: 'var(--fg-fill-tertiary)', color: 'var(--fg-label)', fontSize: '.875rem', boxShadow: '0 0 0 2px var(--fg-accent)' }}
    />
  );
}
