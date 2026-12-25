// One screen of the story: the still that is on, and the one before it while the new one opens over it. A new still never
// fades in (two terminals would print over each other): it opens from the thing that changed, with a soft edge (.is-opening).
import { useLayoutEffect, useRef, useState } from "react";
import { origin, shotSrc, type Scheme, type ShotName, type View } from "./shots";

const ORDER: ShotName[] = ["work", "menu", "ask", "answered", "review"];
const pct = (n: number) => `${(Math.max(0, n) * 100).toFixed(2)}%`;

export function Screen({ view, name, scheme, alt, eager, hidden }: { view: View; name: ShotName; scheme: Scheme; alt: string; eager?: boolean; hidden?: boolean }) {
  const [under, setUnder] = useState<ShotName | null>(null);
  const last = useRef(name);
  const top = useRef<HTMLImageElement>(null);

  useLayoutEffect(() => {
    const was = last.current;
    if (was === name) return;
    last.current = name;
    const img = top.current;
    if (!img || hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return setUnder(null);
    setUnder(was);
    // Going back, the picture closes on the thing that had changed.
    const r = origin(view, ORDER.indexOf(name) > ORDER.indexOf(was) ? name : was) ?? [0.4, 0.4, 0.2, 0.2];
    const from = { "--l": pct(r[0]), "--r": pct(r[0] + r[2]), "--t": pct(r[1]), "--b": pct(r[1] + r[3]) } as Keyframe;
    let live = true;
    let run: Animation | undefined;
    img.style.visibility = "hidden";
    // Decoded first: an edge that opens onto nothing would flash.
    void img.decode().catch(() => {}).then(() => {
      if (!live) return;
      img.style.visibility = "";
      img.classList.add("is-opening");
      run = img.animate([from, { "--l": "0%", "--r": "100%", "--t": "0%", "--b": "100%" } as Keyframe], { duration: 460, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
      const done = run;
      // WebKit keeps the keyframes of a finished animation for the life of the page unless its effect is let go.
      void done.finished.then(() => ((done.effect = null), live && (img.classList.remove("is-opening"), setUnder(null))), () => {});
    });
    return () => {
      live = false;
      run?.cancel();
      img.classList.remove("is-opening");
      img.style.visibility = "";
    };
  }, [name, view, hidden]);

  return (
    <div className="shots" data-hidden={hidden ? "" : undefined}>
      {under && under !== name && <img src={shotSrc(view, under, scheme)} alt="" aria-hidden draggable={false} />}
      <img ref={top} key="top" src={shotSrc(view, name, scheme)} alt={hidden ? "" : alt} fetchPriority={eager ? "high" : "auto"} decoding={eager ? "sync" : "async"} draggable={false} />
    </div>
  );
}
