// The signature scene: "one look, you know who needs you". Nine panes like the app's own (glyph, name, status word, what the
// agent is doing), each wearing the AI light while it works (the library's Intelligence colours, as in the app); the scroll lets
// them finish one by one (the light goes out, "Done"), then the wall steps back and the last pane comes forward in orange with
// its question: a clear end state. Like the app above four working panes, the colours stand still: the light here is a static
// conic rim, only its opacity is scrubbed. One timeline (ScrollScene), both ways, compositor only (opacity and transform).
// Resting state = finished: reduced motion and no-script show the last frame.
import type { CSSProperties } from "react";
import { ScrollScene } from "fluid-goo";
import { Glyph } from "./lib";
import "./calm.css";

interface Pane {
  engine: string;
  name: string;
  /** When (0 … 1 of the scene) this one finishes; `null`: it is the one that needs you. */
  at: number | null;
  /** What it is doing, as the app's panes show it. */
  lines: string[];
}

// Grid order; the centre pane is Claude Code, the one that ends up needing you.
const PANES: Pane[] = [
  { engine: "codex", name: "Codex", at: 0.24, lines: ["Editing src/routes/invoices.ts", "+ const key = req.headers[...]", "Ran pnpm test --filter api", "14 passed"] },
  { engine: "gemini", name: "Gemini CLI", at: 0.48, lines: ["Reading README.md", "Reading src/server.ts", "Drafting the endpoints table", "| POST /invoices | create |"] },
  { engine: "opencode", name: "OpenCode", at: 0.12, lines: ["Writing test/refund.test.ts", "it(\"refunds half a cent\")", "3 tests added", "All green"] },
  { engine: "cursor", name: "Cursor Agent", at: 0.36, lines: ["Refactoring src/lib/money.ts", "toMinor() everywhere", "Edited src/routes/refunds.ts", "+12 -9"] },
  { engine: "claude", name: "Claude Code", at: null, lines: ["Wrote src/lib/retry.ts  +31", "Edited src/db/schema.sql  +7", "Wrote test/retry.test.ts  +23", "Running pnpm test"] },
  { engine: "copilot", name: "Copilot CLI", at: 0.54, lines: ["Fixing the lint errors", "src/lib/money.ts", "src/routes/refunds.ts", "12 files changed"] },
  { engine: "aider", name: "Aider", at: 0.18, lines: ["Applying the diff", "src/db/schema.sql", "Added column retries", "Committed"] },
  { engine: "amp", name: "Amp", at: 0.42, lines: ["Searching the codebase", "5 matches in billing-api", "Opened src/lib/retry.ts", "Summarising"] },
  { engine: "droid", name: "Droid", at: 0.3, lines: ["Bumping dependencies", "pnpm update --latest", "fastify 5.1 -> 5.2", "Lockfile updated"] },
];

const NEEDS = 0.62; // when the last pane turns to "needs you"
const range = (from: number, to: number) => ({ "--scrub-from": from, "--scrub-to": to }) as CSSProperties;

export function Calm() {
  return (
    <section id="calm" className="sg-section" aria-labelledby="calm-title">
      <ScrollScene className="sg" length={1.4}>
        <div className="sg__inner">
          <h2 id="calm-title" className="lp-h2 sg__title">
            One look. You know who needs you.
          </h2>
          <p className="lp-lead sg__cap">Working agents are lit. Finished ones go still. The one that needs you turns orange.</p>

          <div className="sg__stage">
            <div className="sg__wall fg-scrub" style={range(NEEDS + 0.06, NEEDS + 0.16)} aria-hidden>
              {PANES.map((p) => {
                const needs = p.at === null;
                const end = needs ? NEEDS : p.at!;
                return (
                  <div key={p.engine} className={`sg-pane${needs ? " sg-pane--needs" : ""}`}>
                    <div className={`sg-pane__body${needs ? "" : " fg-scrub"}`} style={needs ? undefined : range(end, end + 0.08)}>
                      <div className="sg-pane__top">
                        <Glyph engine={p.engine} size={16} />
                        <span className="sg-pane__name">{p.name}</span>
                        <span className="sg-pane__state">
                          <span className="sg-st sg-st--working fg-scrub" style={range(end, end + 0.05)}>
                            Working
                          </span>
                          {needs ? (
                            <span className="sg-st sg-st--needs fg-scrub" style={range(end, end + 0.06)}>
                              Needs you
                            </span>
                          ) : (
                            <span className="sg-st sg-st--done fg-scrub" style={range(end, end + 0.05)}>
                              Done
                            </span>
                          )}
                        </span>
                      </div>
                      <p className="sg-pane__lines">
                        {p.lines.map((l) => (
                          <span key={l}>{l}</span>
                        ))}
                      </p>
                    </div>
                    <span className="sg-light fg-scrub" style={range(Math.max(0, end - 0.02), end + 0.05)} />
                    {needs && <span className="sg-ring fg-scrub" style={range(NEEDS, NEEDS + 0.1)} />}
                  </div>
                );
              })}
            </div>

            <div className="sg__front">
              <div className="sg__ask fg-scrub" style={range(NEEDS + 0.08, NEEDS + 0.18)}>
                <div className="sg__ask-top">
                  <Glyph engine="claude" size={20} />
                  <span className="sg__ask-who">
                    <b>Claude Code</b>
                    <span>billing-api</span>
                  </span>
                  <span className="sg__ask-tag">Needs you</span>
                </div>
                <p className="sg__ask-q">Allow pnpm test?</p>
                <code className="sg__ask-cmd">pnpm test --filter api</code>
                <div className="sg__ask-btns">
                  <span>Deny</span>
                  <span className="sg__ask-go">Allow</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </ScrollScene>
    </section>
  );
}
