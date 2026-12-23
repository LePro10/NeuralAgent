/**
 * Suggestions, after Fluid Goo's ChatGreeting capsules.
 *
 *  ours          Fluid Goo
 *  rail       →  `fg-chat-suggestion fg-material` glass capsules (they pop in one after another
 *                on the goo curve, `--fg-i` staggers them), scrolling sideways on phones
 *  grid       →  the same glass (`fg-material`, glass edge and glow) as two-line tiles with a
 *                symbol tile and the arrow that shows on hover
 *
 * `delay` maps onto Fluid Goo's stagger start.
 */
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { ArrowUpRightIcon } from 'fluid-goo';
import type { CSSProperties } from 'react';

export interface Suggestion { title: string; detail?: string; Icon?: LucideIcon; prompt?: string }

export interface SuggestionGridProps {
  items: Suggestion[]; onPick: (s: Suggestion) => void; layout?: 'grid' | 'rail'; delay?: number; className?: string;
}

const GLASS_EDGE = 'inset 0 0 0 1px var(--fg-glass-edge), inset 0 0 10px 0 var(--fg-glass-glow), var(--fg-shadow-sm)';

export function SuggestionGrid({ items, onPick, layout = 'grid', delay = 0.15, className }: SuggestionGridProps) {
  const stagger = (i: number) => ({ ['--fg-i' as string]: i, animationDelay: `calc(${delay}s + ${i} * 45ms)` }) as CSSProperties;
  if (layout === 'rail') {
    return (
      // No snapping: the capsules pop in from a smaller scale, and snapping to that box would
      // leave the rail scrolled past its first capsule.
      <div data-no-swipe className={cn('rail -mx-4 snap-none gap-2 px-4 py-1', className)}>
        {items.map((s, i) => (
          <button key={s.title} type="button" style={stagger(i)} onClick={() => { haptic('select'); onPick(s); }}
            className="fg-chat-suggestion fg-material relative shrink-0 after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']">
            {s.Icon && <span className="fg-chat-suggestion__icon"><s.Icon size={15} strokeWidth={1.75} /></span>}
            {s.title}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className={cn('grid grid-cols-1 gap-2 @min-[480px]:grid-cols-2', className)}>
      {items.map((s, i) => (
        <button key={s.title} type="button" onClick={() => { haptic('select'); onPick(s); }}
          className="fg-material group flex min-h-[56px] items-center gap-2.5 px-3 py-2.5 text-left transition-[scale] duration-300 active:scale-[.97]"
          style={{ animation: 'fg-chat-suggestion-in var(--fg-duration-goo) var(--fg-ease-goo) both', ...stagger(i), borderRadius: 'var(--fg-radius-lg)', boxShadow: GLASS_EDGE, ['--fg-translucency' as string]: 0.35 }}>
          {s.Icon && (
            <span className="grid h-[28px] w-[28px] shrink-0 place-items-center" style={{ borderRadius: 'var(--fg-radius-sm)', background: 'var(--fg-fill-tertiary)', color: 'var(--fg-accent)' }}>
              <s.Icon size={14} strokeWidth={1.75} />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate" style={{ color: 'var(--fg-label)', fontSize: 'var(--fg-text-subhead)', fontWeight: 'var(--fg-weight-medium)' as CSSProperties['fontWeight'] }}>{s.title}</span>
            {s.detail && <span className="block truncate" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)' }}>{s.detail}</span>}
          </span>
          <ArrowUpRightIcon size={12} weight="semibold" className="shrink-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100" style={{ color: 'var(--fg-label-tertiary)' }} />
        </button>
      ))}
    </div>
  );
}
