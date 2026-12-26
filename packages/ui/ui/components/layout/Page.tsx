/**
 * A scrollable screen with a large title — and the one owner of page spacing.
 *
 * Phones (iOS anatomy): a 44px nav bar under the status bar holds back (left)
 * and actions (right). The large title (34px) sits in the content and scrolls
 * away; as it passes under the bar, a small centred title fades in and the bar
 * turns into frosted material with a hairline. Back comes from `onBack`, or
 * from the shell's NavPage (useNavBack) for pushed pages.
 * Desktop: the title line carries the actions; a soft fade appears on scroll.
 *
 * A page belongs to a place: `place="plan"` gives it the place's light
 * (ambient SVG) and its signal colour (`--color-tab`, used by text-tab,
 * bg-tab, Button tint …). Both can also be set on their own.
 *
 * Spacing contract — nothing else adds space around a page:
 *   top     safe area + 44px bar
 *   sides   16px phone / 32px desktop
 *   width   920px max (`wide` 1200px)
 *   bottom  var(--tabbar-space) + 24px, so the end is never under a tab bar
 *   left    var(--sidebar-space): the light runs under a floating sidebar,
 *           the content stays clear of it
 *
 * Phone/desktop is decided by the page's own width (container query), so a
 * page in a narrow pane or a device preview behaves like a phone.
 */
import { ChevronLeft } from 'lucide-react';
import { createContext, useContext, type ComponentType, type ReactNode, type RefObject } from 'react';
import { cn } from '../../lib/cn';
import type { AmbientName, Place, Signal } from '../../lib/tokens';
import type { AmbientMotion } from '../effects/Ambient';
import { byDesign } from '../../lib/design';
import { FluidBackButton, FluidPage, FluidSection } from './Page.fluid';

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
  /** Desktop: names the place in the page. Coming back while it is the same, the page is scrolled to where it was left. @default the title */
  placeKey?: string;
  className?: string;
}


/** iOS back button: accent chevron + the previous level's title. */
/** iOS back: accent chevron + previous title. `compact` shows the chevron only (crowded bars). */
function NeuralBackButton({ label, onBack, compact }: { label: string; onBack: () => void; compact?: boolean }) {
  return (
    <button type="button" onClick={onBack} aria-label={`Back to ${label}`}
      className={cn('pressable flex h-tap min-w-tap items-center gap-0.5 rounded-full text-body text-accent', compact ? 'justify-center' : '-ml-2 pr-2')}>
      <ChevronLeft className="size-icon-lg" strokeWidth={2} />
      {!compact && <span className="max-w-[34vw] truncate">{label}</span>}
    </button>
  );
}

/** A section inside a page, labelled in the quiet index voice. */
function NeuralSection({ label, action, children, className }: { label: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('mt-7 @min-[700px]:mt-9', className)}>
      <div className="mb-2 flex items-end justify-between px-4 @min-[900px]:px-1">
        <h2 className="text-footnote text-dim uppercase tracking-[.04em] @min-[900px]:eyebrow">{label}</h2>
        {action}
      </div>
      {children}
    </section>
  );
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
export const Section = byDesign(NeuralSection, FluidSection);
export const BackButton = byDesign(NeuralBackButton, FluidBackButton);
