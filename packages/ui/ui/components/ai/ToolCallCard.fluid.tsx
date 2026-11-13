/**
 * ToolCallCard in the fluid design (D94): Fluid Goo's `ToolStep` (one calm row that pours open
 * on the goo spring), in a glass card so it stands on its own in a chat.
 *
 *  ours                   Fluid Goo
 *  announce            →  status "pending" + an "Up next" badge
 *  running             →  status "running" (activity indicator); live `status` as the detail line,
 *                         elapsed time counting as the duration
 *  done                →  status "done"; `result` is the expandable body (`defaultOpen`)
 *  error               →  status "error"; the error as the detail line, Retry as a plain button
 *  Icon                →  the row's glyph (our lucide icon)
 *  input               →  the detail line when not running / failed
 */
import { Badge, Button, Card, ToolStep, type ToolStepStatus } from 'fluid-goo';
import { Wrench } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useElapsed } from './stream';
import type { ToolCallCardProps, ToolState } from './ToolCallCard';

const STATUS: Record<ToolState, ToolStepStatus> = { announce: 'pending', running: 'running', done: 'done', error: 'error' };

export function FluidToolCallCard({ name, Icon = Wrench, state, input, status, result, error, ms, onRetry, defaultOpen = true, className }: ToolCallCardProps) {
  const running = state === 'running';
  const elapsed = useElapsed(running);
  const time = running ? `${elapsed.toFixed(1)} s` : ms !== undefined ? (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`) : undefined;
  const detail = running ? (status ?? 'Running…') : state === 'error' ? <span style={{ color: 'var(--fg-system-red)' }}>{error ?? 'Failed'}</span> : input;
  return (
    <Card padding={1} radius="md" className={cn('min-w-0', className)}>
      <ToolStep tool={name} icon={<Icon size={14} strokeWidth={1.75} />} status={STATUS[state]} defaultOpen={defaultOpen}
        title={<span className="inline-flex items-center gap-1.5">{name}{state === 'announce' && <Badge size="sm">Up next</Badge>}</span>}
        detail={detail} duration={time}
        meta={state === 'error' && onRetry ? <Button size="sm" variant="plain" onClick={onRetry}>Retry</Button> : undefined}>
        {state === 'done' && result ? <div style={{ fontSize: 'var(--fg-text-subhead)', color: 'var(--fg-label)' }}>{result}</div> : undefined}
      </ToolStep>
    </Card>
  );
}
