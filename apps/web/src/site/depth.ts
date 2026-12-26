// Depth: what is far, near and on the glass moves a few pixels against each other as the pointer moves, as behind a real window. Only with
// a mouse, never with the scroll; when the pointer rests, nothing runs. place.css reads --mx and --my (-1 to 1).
export function depth() {
  const panes = [...document.querySelectorAll<HTMLElement>(".pane")].filter((p) => p.querySelector(".view"));
  if (!panes.length || !matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return;
  let [x, y, toX, toY, runs] = [0, 0, 0, 0, false];
  const step = () => {
    x += (toX - x) * 0.07;
    y += (toY - y) * 0.07;
    runs = Math.abs(toX - x) + Math.abs(toY - y) > 0.002;
    for (const p of panes) {
      p.style.setProperty("--mx", x.toFixed(4));
      p.style.setProperty("--my", y.toFixed(4));
    }
    if (runs) requestAnimationFrame(step);
  };
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    toX = (e.clientX / innerWidth) * 2 - 1;
    toY = (e.clientY / innerHeight) * 2 - 1;
    if (!runs) requestAnimationFrame(step);
    runs = true;
  }, { passive: true });
}
