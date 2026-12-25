// /features/: everything the app does, in groups. A group starts with the app itself where there is something to see, then
// its facts as short lines. Data: site/content/spec.ts and agents.ts.
import "./features.css";
import { Fragment, type ReactNode } from "react";
import { AgentLogo, agentLogoId } from "../../../../../../packages/app/src/components/AgentLogo";
import { Still } from "../../frame/Still";
import { SiteFrame } from "../../frame/SiteFrame";
import { AGENT_INFO, BYO } from "../../content/agents";
import { SPEC } from "../../content/spec";
import { Column, PageHead } from "../shared/PageHead";

/** `code` spans inside a plain line. */
function Line({ text }: { text: string }) {
  return (
    <>
      {text.split(/`([^`]+)`/g).map((p, i) => (i % 2 ? <code key={i} className="pg-code">{p}</code> : <Fragment key={i}>{p}</Fragment>))}
    </>
  );
}

/** The app at the head of a group. */
const PICTURE: Record<string, ReactNode> = {
  claude: <Still view="desk" name="ask" narrow={{ view: "slim", name: "ask", target: "claude" }} alt="Claude Code as a chat: its edits as lines with the count of changes, and a question that waits for Allow or Deny. Codex and OpenCode are done next to it." />,
  files: <Still view="desk" name="files" narrow={{ view: "short", name: "review" }} alt="The changes of a project: the branch, eight files with their lines added and removed, next to the agents" />,
};

function Groups() {
  return (
    <>
      {SPEC.map((g) => (
        <section key={g.id} id={g.id} className={`ft-group${g.id === "phone" ? " ft-group--phone" : ""}`} aria-labelledby={`ft-${g.id}`}>
          {g.id === "phone" ? (
            <div className="ft-lake na-lake">
              <div className="pg-col">
                <h2 id={`ft-${g.id}`} className="pg-h2">{g.label}</h2>
                <div className="ft-phones">
                  <Still view="phone" name="list" alt="The phone app: every agent, the one that needs you on top with Allow and Deny" />
                  <Still view="phone" name="ask" alt="The same agent opened on the phone, with its question" />
                  <Still view="phone" name="review" alt="The changes of the project on the phone, with an open diff" />
                </div>
              </div>
            </div>
          ) : (
            <div className="pg-col">
              <h2 id={`ft-${g.id}`} className="pg-h2">{g.label}</h2>
              {PICTURE[g.id] && <div className="ft-shot">{PICTURE[g.id]}</div>}
            </div>
          )}
          <dl className="ft-list pg-col">
            {g.items.map((it) => (
              <div key={it.term}>
                <dt>{it.term}</dt>
                <dd><Line text={it.line} /></dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}

function Roster() {
  return (
    <Column id="cli" className="ft-roster" aria-labelledby="ft-agents-h">
      <h2 id="ft-agents-h" className="pg-h2">Thirteen agents, side by side.</h2>
      <p className="pg-lead">
        The command-line agents you already use, each in its own pane. Claude Code and Codex report exact status through hooks; the
        rest is read from their output.
      </p>
      <ul className="ft-agents">
        {AGENT_INFO.map((a) => (
          <li key={a.id}>
            <span className="ft-an">
              {agentLogoId({ engine: a.id }) && <span className="ft-mark" aria-hidden><AgentLogo engine={a.id} size={20} /></span>}
              {a.name}
            </span>
            <span className="ft-av">{a.vendor}</span>
          </li>
        ))}
      </ul>
      <dl className="ft-list">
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
    <SiteFrame current="/features/">
      <main id="main" className="ft">
        <PageHead
          title="Everything it does."
          lead="Run many coding agents on your own computer, and answer them from your phone."
          picture={<Still view="desk" name="agents" narrow={{ view: "slim", name: "work", target: "claude" }} eager alt="The Agents page: one agent needs you and shows Allow and Deny, three are working, four have finished." />}
        />
        <Groups />
        <Roster />
      </main>
    </SiteFrame>
  );
}
