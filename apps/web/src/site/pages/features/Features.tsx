// /features/: the spec sheet. A calm head, then everything the product does in groups on hairlines, then the 13 agent CLIs
// as a roster. Data: site/content/spec.ts and agents.ts. Nothing here moves except a group easing in as it arrives.
import "./features.css";
import { Fragment } from "react";
import { SiteFrame } from "../../frame/SiteFrame";
import { AGENT_INFO, BYO } from "../../content/agents";
import { SPEC } from "../../content/spec";
import { useClose } from "../shared/close";
import { Column, PageHead } from "../shared/PageHead";
import { AgentGlyph } from "./AgentGlyph";

/** `code` spans inside a plain line. */
function Line({ text }: { text: string }) {
  return (
    <>
      {text.split(/`([^`]+)`/g).map((p, i) => (i % 2 ? <code key={i} className="pg-code">{p}</code> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

function Groups() {
  return (
    <Column className="ft-groups" aria-label="Everything NeuralAgent does">
      {SPEC.map((g) => (
        <section key={g.id} id={g.id} className="ft-group" aria-labelledby={`ft-${g.id}`}>
          <h2 id={`ft-${g.id}`} className="ft-gt">{g.label}</h2>
          <dl className="ft-list">
            {g.items.map((it) => (
              <div key={it.term} className="ft-row">
                <dt>{it.term}</dt>
                <dd><Line text={it.line} /></dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </Column>
  );
}

function Roster() {
  return (
    <Column id="agents" className="ft-roster" aria-labelledby="ft-agents-h">
      <h2 id="ft-agents-h" className="pg-h2">Thirteen agents, side by side.</h2>
      <p className="pg-lead ft-rlead">
        NeuralAgent runs the command-line agents you already use, each in its own terminal pane. Claude Code and Codex report exact status
        through hooks; the rest is read from their output.
      </p>
      <ul className="ft-agents">
        {AGENT_INFO.map((a) => (
          <li key={a.id}>
            <AgentGlyph engine={a.id} size={22} className="ft-glyph" />
            <span className="ft-an">{a.name}</span>
            <span className="ft-av">{a.vendor}</span>
          </li>
        ))}
        <li>
          <AgentGlyph engine="shell" size={22} className="ft-glyph" />
          <span className="ft-an">Anything else</span>
          <span className="ft-av">A plain shell pane</span>
        </li>
      </ul>
      <dl className="ft-byo">
        {BYO.map((b) => (
          <div key={b.title}>
            <dt>{b.title}</dt>
            <dd>{b.line}</dd>
          </div>
        ))}
      </dl>
    </Column>
  );
}

export function Features() {
  return (
    <SiteFrame current="/features/" cta={useClose("Let them work.")}>
      <main id="main" className="ft">
        <PageHead
          title="Everything it does."
          lead="A calm place to run many coding agents on your own computer, and answer them from your phone. All of it, in plain lines."
        />
        <Groups />
        <Roster />
      </main>
    </SiteFrame>
  );
}
