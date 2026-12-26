// "project › src › components": each part goes back up to that folder. Always one line: what has no room
// folds into "…", which opens as a menu, nearest folder first (model.ts `foldCrumbs`).
import { Breadcrumbs, Button, EllipsisIcon, FolderIcon, Menu, cx, useElementWidth } from "fluid-goo";
import type { FileListing } from "@neuralagent/protocol";
import { useMemo, useRef } from "react";
import { type Crumb, crumbsOf, foldCrumbs } from "./model";

export function crumbsFor(listing: FileListing | null, path: string, fallbackRoot: string, fallbackName: string): Crumb[] {
  return crumbsOf(listing?.path ?? path, listing?.root ?? fallbackRoot, listing?.root_name ?? fallbackName);
}

let pen: CanvasRenderingContext2D | null = null;
/** How wide each name stands (the last one is semibold), with its padding and the chevron after it. */
function widthsOf(names: string[], at: Element | null): number[] {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen || !at) return names.map(() => 0);
  const s = getComputedStyle(at);
  return names.map((n, i) => {
    pen!.font = `${i === names.length - 1 ? 600 : 400} ${s.fontSize} ${s.fontFamily}`;
    return Math.ceil(pen!.measureText(n).width) + (i === names.length - 1 ? 18 : 34);
  });
}
const MORE = 48;

export function Crumbs({ crumbs, onGo, className }: { crumbs: Crumb[]; onGo: (path: string) => void; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const room = useElementWidth(box);
  const [from, to] = useMemo(() => (room ? foldCrumbs(widthsOf(crumbs.map((c) => c.name), box.current), room, MORE) : [0, 0]), [crumbs, room]);
  const item = (c: Crumb) => ({ label: c.name, onClick: c === crumbs.at(-1) ? undefined : () => onGo(c.path) });
  const folded = crumbs.slice(from, to);
  const more = folded.length > 0 && {
    label: (
      <Menu
        aria-label="Folders above"
        items={[...folded].reverse().map((c) => ({ label: c.name, icon: <FolderIcon />, onSelect: () => onGo(c.path) }))}
        trigger={<Button size="sm" variant="ghost" className="na-files__folded" leadingIcon={<EllipsisIcon />} aria-label={`Show ${folded.length} more`} title={folded.map((c) => c.name).join(" › ")} />}
      />
    ),
  };
  return (
    <div ref={box} className={cx("na-files__crumbs", className)}>
      <Breadcrumbs aria-label="Folder path" items={[...crumbs.slice(0, from).map(item), ...(more ? [more] : []), ...crumbs.slice(to).map(item)]} />
    </div>
  );
}
