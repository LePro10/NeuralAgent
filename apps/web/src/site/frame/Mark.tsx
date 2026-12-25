// One source for the shape: the drawer of the logo system, the same the app and its icon use.
import { AGENT, geometrie, STUFEN } from "@neuralagent/ui/lib/neuralmarke.ts";

const S = STUFEN.klein;
const NODES = geometrie(AGENT).knoten;

/** The NeuralAgent mark without its tile: lines and nodes in ink, the one point in the accent (frame.css). */
export function FrameMark() {
  const [x, y] = AGENT.punkt;
  return (
    <svg className="na-frame-mark" viewBox="5 3 40 40" aria-hidden="true">
      <path d={AGENT.pfade.map((p) => `M${p.map((q) => q.join(" ")).join("L")}`).join("")} strokeWidth={S.linie} />
      {NODES.map((n) => (
        <circle key={`${n.x}-${n.y}`} cx={n.x} cy={n.y} r={S.knoten} />
      ))}
      <circle className="na-frame-mark__accent" cx={x} cy={y} r={S.punkt} />
    </svg>
  );
}

/** The sign for the menu on a narrow page. */
export function MenuMark() {
  return (
    <svg className="na-frame-menu" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M1.5 6.5h17M1.5 13.5h17" fill="none" />
    </svg>
  );
}
