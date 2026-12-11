// The signature scene: "one look, you know who needs you". Nine agents at work, each pane's edge wearing the AI light (the
// library's Intelligence colours, as in the app); the scroll lets them finish one by one (the light goes out, the lines fill up,
// "Working" gives way to "Done", the pane steps back); then the last one's edge turns orange and says what it needs. Like the
// app above four working panes, the colours stand still: the light here is a static conic rim, only its opacity is scrubbed.
// One timeline (ScrollScene), both ways, compositor only. Resting state = finished: reduced motion and no-script show the last frame.
import type { CSSProperties } from "react";
import { ScrollScene } from "fluid-goo";
import { Glyph } from "./lib";
import "./calm.css";

interface Pane {
  engine: string;
  name: string;
  /** When (0 … 1 of the scene) this one finishes; `null`: it is the one that needs you. */
  at: number | null;
  /** Widths of the lines it writes. */
  lines: number[];
}

// Grid order; the centre pane is Claude Code, the one that ends up needing you.
const PANES: Pane[] = [
  { engine: "codex", name: "Codex", at: 0.25, lines: [82, 64, 74, 38] },
  { engine: "gemini", name: "Gemini CLI", at: 0.51, lines: [70, 86, 52, 66] },
  { engine: "opencode", name: "OpenCode", at: 0.12, lines: [58, 78, 70, 44] },
  { engine: "cursor", name: "Cursor Agent", at: 0.38, lines: [76, 54, 84, 40] },
  { engine: "claude", name: "Claude Code", at: null, lines: [80, 62, 72, 50] },
  { engine: "copilot", name: "Copilot CLI", at: 0.58, lines: [66, 80, 48, 72] },
  { engine: "aider", name: "Aider", at: 0.19, lines: [84, 60, 76, 36] },
  { engine: "amp", name: "Amp", at: 0.45, lines: [60, 72, 80, 46] },
  { engine: "droid", name: "Droid", at: 0.32, lines: [74, 88, 56, 62] },
];

const NEEDS = 0.72; // when the last pane turns to "needs you"
const range = (from: number, to: number) => ({ "--scrub-from": from, "--scrub-to": to }) as CSSProperties;

export function Calm() {
  return (
    <section id="calm" className="sg-section" aria-labelledby="calm-title">
      <ScrollScene className="sg" length={2.2}>
        <div className="sg__inner">
          <h2 id="calm-title" className="lp-h2 sg__title">
            One look. You know who needs you.
          </h2>
          <div className="sg__captions">
            <p className="lp-lead sg__cap sg__cap--a fg-scrub" style={range(0.62, 0.68)}>
              Nine agents at work, each lit while it runs.
            </p>
            <p className="lp-lead sg__cap sg__cap--b fg-scrub" style={range(0.7, 0.78)}>
              When they finish the light goes out. The one that needs you turns orange.
            </p>
          </div>

          <div className="sg__wall" aria-hidden>
            {PANES.map((p) => {
              const needs = p.at === null;
              const end = needs ? NEEDS : p.at!;
              return (
                <div key={p.engine} className={`sg-pane${needs ? " sg-pane--needs" : ""}`}>
                  <div className={`sg-pane__body${needs ? "" : " fg-scrub"}`} style={needs ? undefined : range(end, end + 0.08)}>
                    <div className="sg-pane__top">
                      <Glyph engine={p.engine} size={14} />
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
                    <div className="sg-pane__lines">
                      {p.lines.map((w, j) => (
                        <i key={j} className="fg-scrub" style={{ width: `${w}%`, ...range(0.02 * j, Math.max(0.1, end - 0.02)) }} />
                      ))}
                    </div>
                  </div>
                  <span className="sg-light fg-scrub" style={range(Math.max(0, end - 0.02), end + 0.05)} />
                  {needs && <span className="sg-ring fg-scrub" style={range(NEEDS, 1)} />}
                </div>
              );
            })}
          </div>

          <div className="sg__bottom">
          <div className="sg__ask fg-scrub" style={range(0.76, 0.84)}>
            <span className="sg__ask-dot" />
            <span className="sg__ask-text">
              <b>Claude Code needs you</b>
              <span>Allow npm test?</span>
            </span>
            <span className="sg__ask-btn">Deny</span>
            <span className="sg__ask-btn sg__ask-btn--go">Allow</span>
          </div>
          <p className="sg__quiet">Prefer it quieter? Light only for alerts.</p>
          </div>
        </div>
      </ScrollScene>
    </section>
  );
}
