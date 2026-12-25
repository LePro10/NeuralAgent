// A still of the real app on a page (public/demo, rendered by scripts/site-posters.mjs), in the page's colour scheme.
// `target` shows a part of it: a thing the script measured by name (targets.gen.json), so a change of the app's layout moves
// the crop with the next run of the script and no position lives in the site's code.
import type { CSSProperties } from "react";
import { useMedia, useScheme } from "../story/hooks";
import { rect, shotSrc, SIZE, type StillName, type View } from "../story/shots";

const PAD = 14; // left and right
const TOP = 8; // above, and below

export interface StillProps {
  view: View;
  name: StillName;
  alt: string;
  target?: string;
  className?: string;
  /** What a phone's page shows instead: a window 360 px wide is a stamp, a part of it at its real size is not. */
  narrow?: Pick<StillProps, "view" | "name" | "target">;
  /** In the first screen: fetched at once. */
  eager?: boolean;
}

export function Still({ narrow, ...all }: StillProps) {
  const small = useMedia("(max-width: 599px)");
  const { view, name, alt, target, className = "", eager } = small && narrow ? { ...all, target: undefined, ...narrow } : all;
  const scheme = useScheme();
  const { w, h } = SIZE[view];
  const img = <img src={shotSrc(view, name, scheme)} alt={alt} width={w} height={h} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" draggable={false} />;
  const t = target ? rect(view, name, target) : null;
  // With a little of what is around it: a part cut at its last letter looks torn.
  const r = t && ([t[0] - PAD / w, t[1] - TOP / h, t[2] + (2 * PAD) / w, t[3] + (2 * TOP) / h] as const);
  if (!r) return <span className={`na-still ${view === "phone" || view === "short" ? "na-phone" : "na-window"} ${className}`}>{img}</span>;
  const style = { aspectRatio: `${r[2] * w} / ${r[3] * h}`, "--x": r[0] / r[2], "--y": r[1] / r[3], "--s": 1 / r[2], maxWidth: Math.round(r[2] * w * 1.15) } as CSSProperties;
  return (
    <span className={`na-still na-still--part ${className}`} style={style}>
      {img}
    </span>
  );
}
