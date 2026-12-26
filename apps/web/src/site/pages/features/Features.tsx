// /features/: everything the app does, in plain lines, and the questions people ask (content/faq.ts; the same six are the
// FAQPage data in this page's head, written by content/sync-static.ts).
import { Fragment, type ReactNode } from "react";
import { AGENTS } from "../../content";
import { FAQ } from "../../content/faq";
import { SPEC } from "../../content/spec";
import { Phone, Picture, Window } from "../../frame/Device";
import { Actions, SiteFrame } from "../../frame/SiteFrame";
import { AgentMark } from "../../ui/AgentMark";
import { Column, PageHead } from "../shared/PageHead";

/** `code` and [text](href) in an answer. */
function Rich({ text }: { text: string }) {
  const parts: ReactNode[] = text.split(/(\[[^\]]+\]\([^)]+\)|`[^`]+`)/g).map((p) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(p);
    if (link) return <a href={link[2]}>{link[1]}</a>;
    return p.startsWith("`") ? <code>{p.slice(1, -1)}</code> : p;
  });
  return <>{parts.map((p, i) => <Fragment key={i}>{p}</Fragment>)}</>;
}

export function Features() {
  return (
    <SiteFrame current="/features/">
      <PageHead title="Everything it does." lead={`One app for ${AGENTS.length} coding agents. This is the whole list.`}>
        <Actions />
      </PageHead>
      <div className="ft-shot edge">
        <Window>
          <Picture name="grid" w={1160} h={690} alt="Four agents side by side in one NeuralAgent window, each in its terminal: Claude Code, Codex, OpenCode and Gemini CLI." />
        </Window>
        <Phone>
          <Picture name="phone-files" w={320} h={694} alt="The files of a project on the phone. Three of them are marked: Modified." />
        </Phone>
      </div>
      {SPEC.map((g) => (
        <Column key={g.id} id={g.id} className="ft-group" aria-labelledby={`ft-${g.id}`}>
          <h2 id={`ft-${g.id}`} className="pg-h2">{g.label}</h2>
          <ul>{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
        </Column>
      ))}
      <Column id="which" className="ft-group" aria-labelledby="ft-which">
        <h2 id="ft-which" className="pg-h2">The agents</h2>
        <ul className="ft-agents">{AGENTS.map((a) => <li key={a.id}><AgentMark id={a.id} size={22} />{a.name}</li>)}</ul>
      </Column>
      <Column id="faq" className="ft-group ft-faq" aria-labelledby="ft-faq">
        <h2 id="ft-faq" className="pg-h2">Questions</h2>
        <div>
          {FAQ.map((f) => (
            <details key={f.q} className="ft-q">
              <summary>{f.q}</summary>
              <p><Rich text={f.a} /></p>
            </details>
          ))}
        </div>
      </Column>
    </SiteFrame>
  );
}
