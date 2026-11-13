/**
 * States in the fluid design (D94).
 *
 *  Empty                → Fluid Goo `EmptyState` (md); without `bare` it sits in a solid `Card`.
 *  Callout              → built from tokens: a soft tint of the tone (Fluid Goo's badge tint),
 *                         `--fg-radius-md` corners, Fluid Goo's `StatusIcon` for the tone unless
 *                         the caller passes an icon. Fluid Goo has no inline message component.
 *  StatusDot            → built from tokens: the tone's `--fg-*` colour, pulse like a badge dot.
 *  Spinner              → Fluid Goo `Spinner` (activity), our px size via `--fg-spinner-size`.
 *  Skeleton*            → Fluid Goo's skeleton bones (`fg-skeleton__bone`, slow breathing),
 *                         rows and lists in Fluid Goo's grouped container (`fg-settings-group__rows`).
 *  Kbd                  → Fluid Goo `Kbd` (keycap, sm).
 */
import {
  Card as GooCard, EmptyState as GooEmptyState, Kbd as GooKbd, Spinner as GooSpinner, StatusIcon, type Tone as GooTone,
} from 'fluid-goo';
import type { LucideIcon } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import type { Tone } from './Chips';
import { FLUID_TONE_COLOR, fgTint } from './fluidKit';

export function FluidEmpty({ Icon, title, detail, action, bare, className }: { Icon?: LucideIcon; title: string; detail?: ReactNode; action?: ReactNode; bare?: boolean; className?: string }) {
  const empty = <GooEmptyState icon={Icon ? <Icon strokeWidth={1.75} /> : undefined} title={title} description={detail} actions={action} className={bare ? className : undefined} />;
  if (bare) return empty;
  return <GooCard variant="solid" padding={0} className={className}>{empty}</GooCard>;
}

const STATUS_TONE: Record<Tone, GooTone> = { neutral: 'neutral', accent: 'accent', tab: 'accent', success: 'success', warning: 'warning', danger: 'danger', live: 'accent', ember: 'warning' };

export function FluidCallout({ tone = 'neutral', title, children, action, Icon, className }: { tone?: Tone; title?: string; children?: ReactNode; action?: ReactNode; Icon?: LucideIcon; className?: string }) {
  const color = FLUID_TONE_COLOR[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cn('flex items-start gap-2.5', className)}
      style={{ padding: '10px 12px', borderRadius: 'var(--fg-radius-md)', background: fgTint(color, 12, 18) }}>
      <span className="mt-px grid shrink-0 place-items-center" style={{ color, fontSize: 17, lineHeight: 'var(--fg-leading-subhead)' }}>
        {Icon ? <Icon size={16} strokeWidth={1.75} /> : <StatusIcon tone={STATUS_TONE[tone]} size={17} />}
      </span>
      <div className="min-w-0 flex-1" style={{ color: 'var(--fg-label)', fontSize: 'var(--fg-text-subhead)', lineHeight: 'var(--fg-leading-subhead)', letterSpacing: 'var(--fg-tracking-subhead)' }}>
        {title && <p style={{ fontWeight: 'var(--fg-weight-semibold)' as CSSProperties['fontWeight'] }}>{title}</p>}
        {children && <div style={title ? { color: 'var(--fg-label-secondary)' } : undefined}>{children}</div>}
      </div>
      {action && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}

export function FluidStatusDot({ tone = 'success', glow, pulse, size = 6, label }: { tone?: Tone; glow?: boolean; pulse?: boolean; size?: number; label?: string }) {
  const c = FLUID_TONE_COLOR[tone];
  return (
    <i role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="relative inline-block shrink-0 rounded-full"
      style={{ width: size, height: size, background: c, boxShadow: glow ? `0 0 ${size * 1.4}px ${c}` : undefined }}>
      {pulse && <i aria-hidden="true" className="absolute inset-0 animate-ping rounded-full motion-reduce:hidden" style={{ background: c, animationDuration: '1.8s' }} />}
    </i>
  );
}

export function FluidSpinner({ size = 16, className, label = 'Loading' }: { size?: number; className?: string; label?: string }) {
  return <GooSpinner size="md" label={label} className={className} style={{ ['--fg-spinner-size' as string]: `${size}px` } as CSSProperties} />;
}

export function FluidSkeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" className={cn('fg-skeleton__bone fg-skeleton__bone--text', className)} style={style} />;
}

export function FluidSkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2.5', className)} aria-busy="true">
      {Array.from({ length: lines }, (_, i) => (
        <FluidSkeleton key={i} style={{ height: 12, width: `${[90, 72, 54, 80, 64][i % 5]}%`, animationDelay: `${i * 90}ms` }} />
      ))}
    </div>
  );
}

export function FluidSkeletonRow({ lead = true }: { lead?: boolean } = {}) {
  return (
    <div className="flex items-center gap-3" style={{ minHeight: 56, padding: '9px 16px' }} aria-hidden="true">
      {lead && <div className="fg-skeleton__bone shrink-0" style={{ width: 28, height: 28, borderRadius: 7 }} />}
      <div className="flex flex-1 flex-col gap-2"><FluidSkeleton style={{ height: 14, width: '66%' }} /><FluidSkeleton style={{ height: 12, width: '33%', animationDelay: '90ms' }} /></div>
    </div>
  );
}

export function FluidSkeletonList({ rows = 5, lead = true, label, className }: { rows?: number; lead?: boolean; label?: boolean; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-2', className)} aria-busy="true" aria-label="Loading">
      {label && <FluidSkeleton style={{ height: 12, width: 96, marginLeft: 16 }} />}
      <div className="fg-settings-group__rows fg-settings-group__rows--solid fg-continuous">
        {Array.from({ length: rows }, (_, i) => <FluidSkeletonRow key={i} lead={lead} />)}
      </div>
    </div>
  );
}

export function FluidKbd({ children, className }: { children: ReactNode; className?: string }) {
  return <GooKbd size="sm" className={className}>{children}</GooKbd>;
}
