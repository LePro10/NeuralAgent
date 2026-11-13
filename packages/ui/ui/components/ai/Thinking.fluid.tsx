/**
 * ThinkingIndicator in the fluid design (D94).
 *
 *  ours        Fluid Goo
 *  dots     →  `TypingIndicator` variant="dots" (the Messages dots, brightening in turn)
 *  pulse    →  `Spinner` (activity indicator, sm) beside the label
 *  mark     →  our mark at work (brand, colour from the label token) + the shimmering label
 *  orb      →  our orb (the assistant's face) + the shimmering label
 *  shimmer  →  the shimmering label
 */
import { Spinner, TypingIndicator } from 'fluid-goo';
import { cn } from '../../lib/cn';
import { LogoLoader } from '../effects/LogoLoader';
import { Shimmer } from '../effects/Shimmer';
import { AssistantOrb } from './AssistantOrb';
import type { ThinkingVariant } from './Thinking';

const LABEL = { fontSize: 'var(--fg-text-subhead)', color: 'var(--fg-label-secondary)' } as const;

export function FluidThinkingIndicator({ variant = 'mark', label = 'Thinking', className }: { variant?: ThinkingVariant; label?: string; className?: string }) {
  const text = `${label.replace(/[.…]+$/, '')}…`;
  if (variant === 'dots') return <TypingIndicator variant="dots" label={text} className={cn('h-5', className)} />;
  if (variant === 'pulse') {
    return (
      <span role="status" className={cn('inline-flex items-center gap-2', className)} style={LABEL}>
        <Spinner size="sm" aria-hidden="true" />{text}
      </span>
    );
  }
  return (
    <span role="status" className={cn('inline-flex items-center gap-2', className)} style={LABEL}>
      {variant === 'mark' && <LogoLoader size={15} label={text} className="text-[var(--fg-label)]" />}
      {variant === 'orb' && <AssistantOrb size={16} state="busy" />}
      <Shimmer>{text}</Shimmer>
    </span>
  );
}
