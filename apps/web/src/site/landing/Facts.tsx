// A few real facts, as tiles (not identical cards): the big one counts the agents, the solid one is the colour.
// The only motion here is the number counting with the scroll.
import { ArrowTriangleBranchIcon, ArrowClockwiseIcon, CheckmarkShieldIcon, LockFillIcon, ScrollNumber, TerminalIcon } from "fluid-goo";
import { AGENTS } from "../content";
import { Glyph } from "./lib";
import "./facts.css";

export function Facts() {
  return (
    <section className="lp-block lp-facts" aria-labelledby="facts-title">
      <h2 id="facts-title" className="lp-h2">
        Built to stay out of your way.
      </h2>
      <div className="lp-facts__grid">
        <article className="lp-tile lp-tile--agents">
          <TerminalIcon className="lp-tile__sym" aria-hidden />
          <p className="lp-tile__big">
            <ScrollNumber from={1} to={13} format={(v) => String(Math.round(v))} />
          </p>
          <p className="lp-tile__line">
            <b>agents in one window.</b> Claude Code, Codex, Gemini CLI, Cursor Agent and nine more, each in a real terminal pane.
          </p>
          <ul className="lp-tile__glyphs" aria-label="The agents">
            {AGENTS.map((a) => (
              <li key={a.id} title={a.name}>
                <Glyph engine={a.id} size={20} />
              </li>
            ))}
          </ul>
        </article>
        <article className="lp-tile">
          <ArrowClockwiseIcon className="lp-tile__sym" aria-hidden />
          <p className="lp-tile__word">Keeps going</p>
          <p className="lp-tile__line">A background service holds your agents when you close the window or the app updates.</p>
        </article>
        <article className="lp-tile lp-tile--accent">
          <CheckmarkShieldIcon className="lp-tile__sym" aria-hidden />
          <p className="lp-tile__word">Free</p>
          <p className="lp-tile__line">Open source under the AGPL-3.0. The desktop app needs no account.</p>
        </article>
        <article className="lp-tile">
          <LockFillIcon className="lp-tile__sym" aria-hidden />
          <p className="lp-tile__word">Sealed</p>
          <p className="lp-tile__line">Messages to your phone are end-to-end encrypted. The relay sees only an address.</p>
        </article>
        <article className="lp-tile">
          <ArrowTriangleBranchIcon className="lp-tile__sym" aria-hidden />
          <p className="lp-tile__word">Real diffs</p>
          <p className="lp-tile__line">Files, changes and a worktree for every project. Merge or discard in a click.</p>
        </article>
      </div>
    </section>
  );
}
