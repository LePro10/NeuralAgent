/** A computer's key to compare by eye: groups of four, four to a line, the same on both screens. */
export function KeyText({ children }: { children: string }) {
  return (
    <span className="na-key">
      {(children.match(/.{1,16}/g) ?? []).map((line) => (
        <span key={line}>{line.match(/.{1,4}/g)!.join(" ")}</span>
      ))}
    </span>
  );
}
