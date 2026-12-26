import { Fragment, useMemo } from "react";
import { codeOf, exact, gapWords } from "./exactText";

/** A command, a path or an address in full, with what a screen would hide made visible (`exactText.ts`). */
export function Exact({ text, code }: { text: string; code?: boolean }) {
  const pieces = useMemo(() => exact(text, code), [text, code]);
  if (pieces.length === 1 && pieces[0]!.k === "text") return <>{text}</>;
  return (
    // Left to right whatever is in it: a turned word must not turn the command around it.
    <span className="na-exact" dir="ltr">
      {pieces.map((p, i) =>
        p.k === "text" ? (
          <Fragment key={i}>{p.text}</Fragment>
        ) : p.k === "rtl" ? (
          <bdi key={i}>{p.text}</bdi>
        ) : p.k === "gap" ? (
          <mark key={i}>{gapWords(p.n, p.of)}</mark>
        ) : p.k === "hidden" ? (
          <mark key={i} data-odd title="A character you cannot see">
            {p.code}
            {p.n > 1 ? ` ×${p.n}` : ""}
          </mark>
        ) : (
          <mark key={i} data-odd title={p.script === "sign" ? `Not the usual sign: ${[...new Set(p.text)].map(codeOf).join(" ")}` : p.script === "odd" ? "Not the usual letter" : p.script === "foreign" ? `Not a plain letter: ${[...new Set(p.text)].map(codeOf).join(" ")}` : `${p.script} letter, not Latin`}>
            {p.text}
          </mark>
        ),
      )}
    </span>
  );
}

/** The same as a permission's input: the library's own well line, which takes only a string (library-asks.md A22). */
export function ExactInput({ text, runs }: { text: string; runs?: boolean }) {
  return (
    // `data-runs`: something that runs; its end is seen before a yes (useAskGuard.ts).
    <div className="fg-ask__input" tabIndex={-1} data-runs={runs ? "" : undefined}>
      <code>
        <Exact text={text} code />
      </code>
    </div>
  );
}
