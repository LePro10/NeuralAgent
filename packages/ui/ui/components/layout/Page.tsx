/**
 * Page, Section and BackButton, our screen frame.
 *
 *  large title   → Fluid Goo's page header (`fg-page-header__title`, display face, bold; the
 *                  `lg` title size on desktop), eyebrow `fg-page-header__eyebrow` (accent)
 *  nav bar       → on scroll a frosted bar of the package's background with its separator; the
 *                  inline title is headline semibold
 *  BackButton    → Fluid Goo's glass toolbar button (`ToolbarButton`) with its chevron symbol,
 *                  44px so it stays a finger target; the label shows beside it unless `compact`
 *  Section       → a quiet group label in Fluid Goo's grouped-list voice (footnote, semibold,
 *                  secondary label), the spacing of ours
 *
 * Scroll container, spacing contract (`--safe-top`, `--tabbar-space`, `--sidebar-space`), place
 * light (Ambient) and signal colour, reveal, scrollTopKey and NavBack are ours.
 */
import { createContext, useContext, type ComponentType, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { type AmbientName, type Place, type Signal, PLACES } from '../../lib/tokens';
import { type AmbientMotion, Ambient } from '../effects/Ambient';
import { motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { ChevronLeftIcon, ToolbarButton } from 'fluid-goo';
import { EASE } from '../../lib/motion';
import { useNavBack } from '../../lib/navigation';

export interface PageProps {
  title: string;
  eyebrow?: string;
  /** Top-right actions (IconButtons, a small Button). */
  actions?: ReactNode;
  /** Shows a back button labelled with the previous level. */
  backLabel?: string;
  onBack?: () => void;
  /** Between title and body (search field, segmented control). */
  header?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  /** Replaces the large title (e.g. a date with a weekday). */
  heading?: ReactNode;
  /** Light + signal colour of a place in one go. */
  place?: Place;
  /** Signal colour of this page (overrides the place's). */
  signal?: Signal;
  /** Ambient light: a named palette, five colours, or false for none (overrides the place's). */
  ambient?: AmbientName | readonly string[] | false;
  ambientMotion?: AmbientMotion;
  /** Title rises out of a mask when the page opens. */
  reveal?: boolean;
  scrollRef?: RefObject<HTMLDivElement | null>;
  /** Scrolls to top when this value changes (re-tapping the active tab). */
  scrollTopKey?: unknown;
  /** Desktop: who calls on this page (each call its own word). A page comes back where it was left, but at the top when somebody new calls. */
  calls?: string[];
  className?: string;
}

/**
 * How a page is framed depends on the shell it sits in (D96): the desktop window puts the title
 * in its toolbar, the phone shell in a navigation bar. A shell provides its frame here; without
 * one (sign-in screens, admin) the page frames itself.
 */
export const PageFrameContext = createContext<ComponentType<PageProps> | null>(null);

export function Page(props: PageProps) {
  const Frame = useContext(PageFrameContext) ?? FluidPage;
  return <Frame {...props} />;
}

const HANDOFF: [number, number] = [26, 46];

export function BackButton({ label, onBack, compact }: { label: string; onBack: () => void; compact?: boolean }) {
  return (
    <ToolbarButton onClick={onBack} aria-label={`Back to ${label}`} icon={<ChevronLeftIcon size={18} weight="semibold" />}
      className="max-w-[44vw]" style={{ ['--fg-tb-size' as string]: '44px' }}>
      {!compact ? <span className="block truncate">{label}</span> : undefined}
    </ToolbarButton>
  );
}

export function FluidPage({ title, eyebrow, actions, backLabel, onBack, header, children, wide, heading, place, signal, ambient, ambientMotion, reveal = true, scrollRef, scrollTopKey, className }: PageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollY } = useScroll({ container: ref });
  const ctx = useNavBack();
  const back = onBack ? { label: backLabel ?? 'Back', onBack } : ctx;
  const inline = useTransform(scrollY, HANDOFF, [0, 1]);
  const inlineY = useTransform(scrollY, HANDOFF, [6, 0]);
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, 'change', (v) => setScrolled(v > 2));

  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    ref.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [scrollTopKey]);

  const sig = signal ?? (place ? PLACES[place].signal : undefined);
  const light = ambient === false ? null : ambient ?? (place ? PLACES[place].ambient : undefined);
  const width = wide ? 'max-w-[1200px]' : 'max-w-[920px]';

  const titleNode = heading ?? (
    <h1 className="fg-page-header__title @min-[900px]:[--fg-page-title-size:clamp(40px,4.2cqi,56px)] @min-[900px]:[--fg-page-title-leading:1.06]" style={{ color: 'var(--fg-label)' }}>{title}</h1>
  );

  return (
    <div data-signal={sig} className={cn('@container relative h-full', className)}>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20" style={{ paddingTop: 'var(--safe-top)', paddingLeft: 'var(--sidebar-space, 0px)' }}>
        {scrolled && (
          <motion.div aria-hidden="true" className="absolute inset-0 @min-[900px]:hidden"
            style={{
              opacity: inline,
              background: 'color-mix(in srgb, var(--fg-background) 72%, transparent)',
              backdropFilter: 'blur(var(--fg-blur, 20px)) saturate(var(--fg-saturate, 180%))',
              WebkitBackdropFilter: 'blur(var(--fg-blur, 20px)) saturate(var(--fg-saturate, 180%))',
              boxShadow: '0 1px 0 0 var(--fg-separator)',
            }} />
        )}
        {scrolled && <div className="top-fade fade-in @max-[899px]:hidden" />}
        <div className={cn('relative mx-auto grid h-navbar w-full grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 @min-[900px]:mt-3 @min-[900px]:h-[52px] @min-[900px]:px-8', width)}>
          <div className="pointer-events-auto flex min-w-0">{back && <BackButton label={back.label} onBack={back.onBack} />}</div>
          <motion.div aria-hidden="true" className="max-w-[52vw] truncate @min-[900px]:hidden"
            style={{ opacity: inline, y: inlineY, color: 'var(--fg-label)', fontSize: 'var(--fg-text-headline)', fontWeight: 'var(--fg-weight-semibold)', letterSpacing: 'var(--fg-tracking-headline)' }}>{title}</motion.div>
          <div className={cn('pointer-events-auto flex min-w-0 items-center justify-end gap-1', !back && '@min-[900px]:hidden')}>{actions}</div>
        </div>
      </div>

      <div ref={(n) => { ref.current = n; if (scrollRef) scrollRef.current = n; }} className="scroller page-scroll page-body relative h-full"
        style={{ paddingTop: 'calc(var(--safe-top) + var(--spacing-navbar))', paddingBottom: 'calc(var(--tabbar-space) + 24px)' }}>
        {light && (typeof light === 'string'
          ? <Ambient name={light as AmbientName} scrollY={scrollY} motion={ambientMotion} />
          : <Ambient colors={light} scrollY={scrollY} motion={ambientMotion} />)}
        <div className="relative transition-[padding] duration-300 ease-out-soft" style={{ paddingLeft: 'var(--sidebar-space, 0px)' }}>
          <div className={cn('relative mx-auto w-full px-4 @min-[900px]:px-8', width)}>
            <header className="pt-0.5 pb-4 @min-[900px]:pt-6 @min-[900px]:pb-7">
              <div className="relative flex items-end justify-between gap-6">
                <div className="min-w-0 flex-1">
                  {eyebrow && (
                    <motion.p className="fg-page-header__eyebrow" initial={reveal ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: 0.12 }}>{eyebrow}</motion.p>
                  )}
                  <div className="-mb-1 overflow-hidden pb-1">
                    <motion.div initial={reveal ? { y: '105%' } : false} animate={{ y: 0 }} transition={{ duration: 0.55, ease: EASE.outSoft }}>
                      {titleNode}
                    </motion.div>
                  </div>
                </div>
                {actions && !back && <div className="fg-page-header__actions mb-1 !hidden @min-[900px]:!flex">{actions}</div>}
              </div>
            </header>
            <div className="@container">
              {header}
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Section({ label, action, children, className }: { label: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mt-7 @min-[700px]:mt-9', className)}>
      <div className="mb-2 flex items-end justify-between px-4 @min-[900px]:px-1">
        <h2 style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)', fontWeight: 'var(--fg-weight-semibold)', letterSpacing: 'var(--fg-tracking-footnote)', lineHeight: 'var(--fg-leading-footnote)' }}>{label}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
