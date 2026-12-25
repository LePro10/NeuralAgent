/** The NeuralAgent mark as in the app's icon and the favicon (neuralmarke, `agent`, the small drawing), without its tile: lines
 * and nodes in ink, the one point in the accent. */
export function FrameMark() {
  return (
    <svg className="na-frame-mark" viewBox="5 3 40 40" aria-hidden="true">
      <path d="M10 14L19 23L10 32M18 32L33 32" />
      {[[10, 14], [19, 23], [10, 32], [18, 32], [23, 32], [28, 32], [33, 32]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" />
      ))}
      <circle className="na-frame-mark__accent" cx="39.6" cy="32" r="3.5" />
    </svg>
  );
}
