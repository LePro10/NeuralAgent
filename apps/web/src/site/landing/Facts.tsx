// A few real facts, as tiles of different shapes (not identical cards): the big one counts the agents, each of the others
// carries the thing it is about (the service holding agents, the AGPL, a sealed envelope, a real diff). The only motion is the
// number counting with the scroll.
import { ScrollNumber } from "fluid-goo";
import { AGENTS } from "../content";
import { CIPHER_HEX, group4 } from "../content/security";
import { Glyph } from "./lib";
import "./facts.css";

export function Facts() {
  return (
    <section className="lp-block lp-facts" aria-labelledby="facts-title">
      <div className="lp-head lp-head--center">
        <h2 id="facts-title" className="lp-h2">
          Built to stay out of your way.
        </h2>
      </div>
      <div className="lp-facts__grid">
        <article className="lp-tile lp-tile--agents">
          <ul className="lp-tile__glyphs" aria-label="The agents">
            {AGENTS.map((a) => (
              <li key={a.id} title={a.name}>
                <Glyph engine={a.id} size={22} />
              </li>
            ))}
          </ul>
          <p className="lp-tile__big">
            <ScrollNumber from={1} to={13} format={(v) => String(Math.round(v))} />
          </p>
          <p className="lp-tile__line">
            <b>agents in one window.</b> Claude Code, Codex, Gemini CLI, Cursor Agent and nine more, each in a real terminal pane.
          </p>
        </article>
        <article className="lp-tile lp-tile--keeps">
          <p className="lp-tile__word">Keeps going</p>
          <p className="lp-tile__line">A background service holds your agents when you close the window or the app updates.</p>
          <p className="lp-tile__chips" aria-hidden>
            <span>Window closed</span>
            <span className="lp-tile__chip--on">4 agents still working</span>
          </p>
        </article>
        <article className="lp-tile lp-tile--accent">
          <p className="lp-tile__word">Free</p>
          <p className="lp-tile__line">Open source under the AGPL-3.0. The desktop app needs no account.</p>
        </article>
        <article className="lp-tile lp-tile--seal">
          <p className="lp-tile__word">Sealed</p>
          <p className="lp-tile__line">Messages to your phone are end-to-end encrypted. The relay sees only an address.</p>
          <p className="lp-tile__hex" aria-hidden>{group4(CIPHER_HEX).slice(0, 59)}</p>
        </article>
        <article className="lp-tile lp-tile--diff">
          <div className="lp-tile__text">
            <p className="lp-tile__word">Real diffs</p>
            <p className="lp-tile__line">Files, changes and a worktree for every project. Merge or discard in a click.</p>
          </div>
          <pre className="lp-diff" aria-hidden>
            <span className="lp-diff__ctx">{"  app.post(\"/\", async (req, reply) => {"}</span>
            <span className="lp-diff__add">{"+   const key = req.headers[\"idempotency-key\"];"}</span>
            <span className="lp-diff__add">{"+   if (seen.rows[0]) return reply.code(200);"}</span>
            <span className="lp-diff__del">{"-   const minor = body.amount * 100;"}</span>
            <span className="lp-diff__add">{"+   const minor = toMinor(body.amount);"}</span>
          </pre>
        </article>
      </div>
    </section>
  );
}
