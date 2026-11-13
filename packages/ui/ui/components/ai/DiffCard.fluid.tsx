/**
 * DiffCard in the fluid design (D94): a Fluid Goo `Card` holding `DiffView` (green/red washes,
 * word marks, folded unchanged runs). The card header carries what our card had:
 *
 *  ours                       Fluid Goo
 *  title + "+3 −1"         →  Card title + `DiffStat`
 *  Inline / Split toggle   →  `SegmentedControl` (sm), only where split fits (DiffView's 860px)
 *  mode inline / split     →  DiffView mode unified / auto
 *  Undo                    →  Button soft sm with the uturn symbol
 *  context                 →  DiffView context
 */
import { ArrowUturnBackwardIcon, Button, Card, DiffStat, DiffView, ListBulletIcon, ColumnsIcon, SegmentedControl, diffStat } from 'fluid-goo';
import { useMemo, useState } from 'react';
import { cn } from '../../lib/cn';
import type { DiffCardProps } from './DiffCard';

export function FluidDiffCard({ title, before, after, mode: initialMode = 'inline', context = 2, onUndo, className }: DiffCardProps) {
  const [mode, setMode] = useState(initialMode);
  const { added, removed } = useMemo(() => diffStat(before, after), [before, after]);
  return (
    <Card padding={3} title={title} description={<DiffStat added={added} removed={removed} />} className={cn('@container min-w-0', className)}
      actions={
        <span className="flex items-center gap-1.5">
          <SegmentedControl size="sm" aria-label="Diff view" value={mode} onValueChange={setMode} className="hidden @min-[860px]:flex"
            options={[{ value: 'inline', icon: <ListBulletIcon />, 'aria-label': 'Inline' }, { value: 'split', icon: <ColumnsIcon />, 'aria-label': 'Split' }]} />
          {onUndo && <Button size="sm" variant="soft" leadingIcon={<ArrowUturnBackwardIcon />} onClick={onUndo}>Undo</Button>}
        </span>
      }>
      <DiffView before={before} after={after} context={context} mode={mode === 'split' ? 'auto' : 'unified'} hideHeader syntax={false} className="mt-2" />
    </Card>
  );
}
