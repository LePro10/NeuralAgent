/**
 * ConfirmCard: Fluid Goo's `PermissionPrompt`, controlled.
 *
 *  ours                 Fluid Goo
 *  title             →  summary          detail  → reason      children → detail
 *  decision          →  state (null → open, approved → allowed, denied → denied)
 *  danger            →  risk="high" (orange tint, focus on Deny); otherwise risk="low"
 *  folded one line   →  the prompt's own one-line record (compact)
 *
 * The prompt does not take focus (a card in a chat feed must not scroll the page), and the
 * "Claude wants to" eyebrow becomes a neutral one.
 */
import type { ReactNode } from 'react';
import { haptic } from '../../lib/haptics';
import { CheckmarkShieldIcon, PermissionPrompt } from 'fluid-goo';
import { useYesFirst } from './Ask';

export type Decision = 'approved' | 'denied' | null;

export interface ConfirmCardProps {
  title: string;
  detail?: ReactNode;
  /** Preview of what happens (recipient, amount, diff …). */
  children?: ReactNode;
  decision: Decision;
  onDecide: (d: Exclude<Decision, null>) => void;
  approveLabel?: string;
  denyLabel?: string;
  /** Destructive: the approve button turns red. */
  danger?: boolean;
  className?: string;
}

export function ConfirmCard({ title, detail, children, decision, onDecide, approveLabel = 'Allow', denyLabel = 'Deny', danger, className }: ConfirmCardProps) {
  return (
    <PermissionPrompt
      ref={useYesFirst<HTMLDivElement>()}
      tool=""
      icon={<CheckmarkShieldIcon size={18} weight="semibold" />}
      eyebrow="Needs your approval"
      summary={title}
      reason={detail}
      detail={children}
      risk={danger ? 'high' : 'low'}
      state={decision === 'approved' ? 'allowed' : decision === 'denied' ? 'denied' : 'open'}
      onAllow={() => { haptic('heavy'); onDecide('approved'); }}
      onDeny={() => { haptic('select'); onDecide('denied'); }}
      allowLabel={approveLabel}
      denyLabel={denyLabel}
      allowedLabel="Allowed"
      deniedLabel="Denied"
      autoFocus={false}
      className={className}
    />
  );
}
