/**
 * Command palette in the fluid design (D94): Fluid Goo's `CommandPalette`, same props as ours.
 *
 *  groups[].label  → item.group (its headings)      recent → group "Recent" while the field is empty
 *  Command.label   → label (string, matched by Fluid Goo's own scorer)
 *  detail          → description, and matched       keywords → keywords
 *  Icon / glyph    → icon                           shortcut → shortcut (Kbd)
 *  empty(query)    → empty(query)                   open/onClose → open/onOpenChange
 *
 * The package's hotkey is off: the app opens it with `useCommandShortcut`. It portals to <body>
 * (not the Surface target); Escape closes it there, the Android back gesture through our layer
 * stack. Lost against ours: matched letters lit in the accent, the "Best match" group, and Escape
 * first clearing the field.
 */
import { CommandPalette as GooCommandPalette, type CommandItem } from 'fluid-goo';
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePortalTarget } from '../../lib/surface';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import type { Command, CommandGroup } from './CommandPalette';

export function FluidCommandPalette({ open, onClose, groups, recent, placeholder = 'Search or jump to…', empty }: {
  open: boolean;
  onClose: () => void;
  groups: CommandGroup[];
  recent?: Command[];
  placeholder?: string;
  empty?: (query: string) => ReactNode;
}) {
  useLayer(open, onClose, { escape: false });
  const [query, setQuery] = useState('');
  const items = useMemo(() => {
    const map = (c: Command, group: string, key = c.id): CommandItem => ({
      id: key,
      label: c.label,
      value: c.label,
      keywords: [c.detail, c.keywords].filter((k): k is string => !!k),
      icon: c.glyph ?? (c.Icon && <c.Icon size={17} strokeWidth={1.75} />),
      description: c.detail,
      shortcut: c.shortcut,
      group,
      onSelect: () => { haptic('select'); c.onSelect(); },
    });
    const first = !query.trim() && recent?.length ? recent.map((c) => map(c, 'Recent', `recent:${c.id}`)) : [];
    return [...first, ...groups.flatMap((g) => g.items.map((c) => map(c, g.label)))];
  }, [groups, recent, query]);
  const target = usePortalTarget();
  // Fluid Goo portals to <body> itself; the outer portal only keeps the neural return type.
  return createPortal(
    <GooCommandPalette
      items={items}
      open={open}
      onOpenChange={(v) => { if (!v) onClose(); }}
      hotkey={false}
      query={query}
      onQueryChange={setQuery}
      placeholder={placeholder}
      empty={empty ? (q: string) => empty(q) : (q: string) => `Nothing for “${q}”.`}
    />,
    target,
  );
}
