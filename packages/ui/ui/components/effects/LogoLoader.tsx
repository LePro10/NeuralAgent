/**
 * The NeuralAgent logo at work (logo system "Impuls", state `arbeitet`): the blue impulse runs
 * along the lines in a loop (`nm-loop`). Use it wherever the app is busy on your behalf.
 *
 * At rest (`active` false) it is the still logo. Decorative loop: carries `.deko`, so rest mode
 * and hidden pages pause it, and reduced motion stops it (CSS from neuralmarke).
 * `speed` is kept for callers; the system fixes one lap at 1.5 s.
 */
import { cn } from '../../lib/cn';
import { markeSvg } from './Logo';

export function LogoLoader({ size = 24, active = true, speed: _speed = 1.6, label = 'Working', className }: {
  size?: number;
  /** Running impulse on/off; off shows the resting logo. */
  active?: boolean;
  /** Seconds per lap (kept for callers; the logo system uses 1.5 s). */
  speed?: number;
  label?: string;
  className?: string;
}) {
  const html = markeSvg(size, active ? { animiert: true, css: true, zustand: 'arbeitet' } : {});
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} role="img" aria-label={active ? label : undefined} aria-hidden={active ? undefined : true}
      className={cn('shrink-0', active && 'deko', className)} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
