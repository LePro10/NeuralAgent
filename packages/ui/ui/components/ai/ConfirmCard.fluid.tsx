/**
 * ConfirmCard in the fluid design (D94): Fluid Goo's `PermissionPrompt`, controlled.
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
import { CheckmarkShieldIcon, PermissionPrompt } from 'fluid-goo';
import { haptic } from '../../lib/haptics';
import { useYesFirst } from './Ask';
import type { ConfirmCardProps } from './ConfirmCard';

export function FluidConfirmCard({ title, detail, children, decision, onDecide, approveLabel = 'Allow', denyLabel = 'Deny', danger, className }: ConfirmCardProps) {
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
