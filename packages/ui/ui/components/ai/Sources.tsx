/**
 * Sources. Fluid Goo has no citation part, so these are built from its
 * parts and tokens:
 *
 *  ours            Fluid Goo
 *  SourceIcon   →  letter tile in a system colour (blue, teal, mint, orange, pink, cyan; picked
 *                  from `where` as before), `--fg-radius-xs`, white glyph
 *  Citation     →  a quiet numbered chip (`--fg-fill-tertiary`) with Fluid Goo's `Tooltip`
 *                  (glass capsule) naming the source
 *  SourceCards  →  a sideways rail of glass `Card`s
 *  SourceStack  →  a soft capsule button (`fg-button--soft`, sm) with stacked tiles
 */
import { Mail } from 'lucide-react';
import { cn } from '../../lib/cn';
import { ArrowUpRightIcon, Card, DocTextIcon, Tooltip } from 'fluid-goo';

export interface Source {
  title: string;
  /** Domain or place ("wikipedia.org", "Mail · Anna", "Files / Notes"). */
  where: string;
  href?: string;
  snippet?: string;
  kind?: 'web' | 'file' | 'mail';
  /** Tile colour; derived from `where` if omitted. */
  color?: string;
}

const COLORS = ['blue', 'teal', 'mint', 'orange', 'pink', 'cyan'] as const;
const colorOf = (s: string) => `var(--fg-system-${COLORS[[...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length]})`;

export function SourceIcon({ source, size = 18 }: { source: Source; size?: number }) {
  const glyph = source.kind === 'file' ? <DocTextIcon size={size * 0.62} /> : source.kind === 'mail' ? <Mail size={size * 0.58} strokeWidth={2} /> : null;
  return (
    <span className="grid shrink-0 place-items-center font-semibold" aria-hidden="true"
      style={{ width: size, height: size, fontSize: size * 0.56, borderRadius: 'var(--fg-radius-xs)', color: 'var(--fg-on-solid)', background: source.color ?? colorOf(source.where) }}>
      {glyph ?? source.where.replace(/^www\./, '')[0]?.toUpperCase()}
    </span>
  );
}

export function Citation({ n, source }: { n: number; source?: Source }) {
  const chip = source?.href
    ? <a href={source.href} target="_blank" rel="noreferrer" aria-label={`Source ${n}: ${source.title}`} className={CHIP} style={CHIP_STYLE}>{n}</a>
    : <span tabIndex={0} aria-label={source ? `Source ${n}: ${source.title}` : `Source ${n}`} className={CHIP} style={CHIP_STYLE}>{n}</span>;
  if (!source) return chip;
  return (
    <Tooltip content={<span className="flex max-w-[236px] flex-col gap-0.5"><span style={{ color: 'var(--fg-label-secondary)' }}>{source.where}</span><span>{source.title}</span></span>}>
      {chip}
    </Tooltip>
  );
}
const CHIP = 'mx-px inline-grid h-[15px] min-w-[15px] -translate-y-px place-items-center px-[3px] align-middle leading-none tabular-nums no-underline transition-colors';
const CHIP_STYLE = { borderRadius: 'var(--fg-radius-xs)', background: 'var(--fg-fill-tertiary)', color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-2xs)' } as const;

export function SourceCards({ sources, className }: { sources: Source[]; className?: string }) {
  return (
    <div data-no-swipe className={cn('rail -mx-4 gap-2 px-4', className)}>
      {sources.map((s, i) => {
        const body = (
          <Card padding={3} radius="md" className="flex h-[76px] w-[184px] flex-col justify-between">
            <span className="line-clamp-2" style={{ fontSize: 'var(--fg-text-footnote)', color: 'var(--fg-label)' }}>{s.title}</span>
            <span className="flex items-center gap-1.5" style={{ fontSize: 'var(--fg-text-caption2)', color: 'var(--fg-label-secondary)' }}>
              <SourceIcon source={s} size={14} />
              <span className="min-w-0 flex-1 truncate">{s.where}</span>
              <span className="tabular-nums" style={{ color: 'var(--fg-label-tertiary)' }}>{i + 1}</span>
              {s.href && <ArrowUpRightIcon size={11} weight="semibold" />}
            </span>
          </Card>
        );
        return s.href
          ? <a key={s.title + i} href={s.href} target="_blank" rel="noreferrer" className="shrink-0 transition-[scale] active:scale-[.97]">{body}</a>
          : <div key={s.title + i} className="shrink-0">{body}</div>;
      })}
    </div>
  );
}

export function SourceStack({ sources, onClick }: { sources: Source[]; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className="fg-button fg-button--soft fg-button--sm relative after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']">
      <span className="flex">
        {sources.slice(0, 3).map((s, i) => (
          <span key={i} className={cn('rounded-[5px]', i && '-ml-1')} style={{ boxShadow: '0 0 0 1.5px var(--fg-bg)' }}><SourceIcon source={s} size={16} /></span>
        ))}
      </span>
      {sources.length} source{sources.length === 1 ? '' : 's'}
    </button>
  );
}
