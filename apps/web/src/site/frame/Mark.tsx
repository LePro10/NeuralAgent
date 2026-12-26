// One source for the shape: the drawer of the logo system, the same the app and its icon use.
import { AGENT, geometrie, STUFEN } from "@neuralagent/ui/lib/neuralmarke.ts";

const S = STUFEN.klein;
const NODES = geometrie(AGENT).knoten;

/** The NeuralAgent mark without its tile: lines and nodes in ink, the one point in the accent (site.css). */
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
