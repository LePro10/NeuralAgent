/**
 * EmptyChatHero: Fluid Goo's `ChatGreeting`.
 *
 *  ours                       Fluid Goo
 *  mark / orb / `orb` node →  the greeting's mark (our brand mark or orb, in the accent colour)
 *  greeting + dim name     →  title; the name on its own line in the secondary label colour
 *  children (suggestions)  →  under the title, after a 22px gap as Fluid Goo's capsules sit
 *  align start             →  the greeting set flush left
 */
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { LogoLoader } from '../effects/LogoLoader';
import { AssistantOrb } from './AssistantOrb';
import { ChatGreeting } from 'fluid-goo';

export interface EmptyChatHeroProps {
  name?: string; greeting?: string;
  /** The mark at rest (default) or a small voice orb. */
  visual?: 'mark' | 'orb';
  /** The mark runs its light (e.g. while context loads). */
  working?: boolean;
  /** Replace the visual entirely (e.g. a particle sphere). */
  orb?: ReactNode;
  /** Suggestions under the greeting. */
  children?: ReactNode;
  align?: 'center' | 'start';
  className?: string;
}

export function EmptyChatHero({ name, greeting = 'How can I help', visual = 'mark', working, orb, children, align = 'center', className }: EmptyChatHeroProps) {
  const icon = orb ?? (visual === 'orb'
    ? <AssistantOrb size={56} className="[@media(max-height:700px)]:!h-10 [@media(max-height:700px)]:!w-10" />
    : <LogoLoader size={40} active={!!working} label="Getting ready" className="[@media(max-height:700px)]:h-8 [@media(max-height:700px)]:w-8" />);
  return (
    <ChatGreeting headingLevel={1} icon={icon} className={cn('w-full', align === 'start' && '!items-start !text-left', className)}
      title={name ? <>{greeting},<br /><span style={{ color: 'var(--fg-label-secondary)' }}>{name}?</span></> : `${greeting}?`}>
      {children && <div className="mt-[22px] w-full max-w-[540px]">{children}</div>}
    </ChatGreeting>
  );
}
