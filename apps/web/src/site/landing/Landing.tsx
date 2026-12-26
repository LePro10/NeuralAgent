// The start page: one place, four hours. Each screen says one thing and names the hour it is read in (PLACE.pages["/"], ../place.ts);
// the landscape stands still behind the page and its light goes over from screen to screen (../hours.ts). The app stands on it as
// glass: it is itself, rendered by scripts/site-pictures.mjs without a ground (`glass-*`).
import type { ReactNode } from "react";
import { AGENTS } from "../content";
import { Picture } from "../frame/Device";
import { Glass } from "../frame/Place";
import { Actions, SiteFrame } from "../frame/SiteFrame";
import { AgentMark } from "../ui/AgentMark";

/** One screen. Its place in the page is its hour in PLACE.pages["/"]. */
const Screen = ({ children, className, id }: { children: ReactNode; className?: string; id?: string }) => (
  <section className={`screen edge${className ? ` ${className}` : ""}`} data-screen aria-labelledby={id}>{children}</section>
);

export function Landing() {
  return (
    <SiteFrame current="/" className="home">
      <Screen className="screen--first">
        <h1>All your coding agents. <br />One window.</h1>
        <p className="lead">Claude Code, Codex and eleven more work side by side, on your own computer.</p>
        <Actions />
        <Glass className="window">
          <Picture name="glass-window" w={1160} h={690} eager at={[{ max: 700, name: "glass-agents", w: 360, h: 283 }, { max: 1100, name: "glass-narrow", w: 908, h: 690 }]} alt="NeuralAgent with four agents at work: Claude Code, Codex, OpenCode and Gemini CLI, each on its own task in the same project." />
          <span className="win__lights" aria-hidden="true"><i /><i /><i /></span>
        </Glass>
      </Screen>

      <Screen id="ask-h">
        <h2 id="ask-h">They ask. <br />You decide.</h2>
        <p className="lead">You see what an agent wants to run before it runs.</p>
        <Glass className="card">
          <Picture name="glass-ask" w={357} h={252} alt="A question in NeuralAgent: Claude wants to run a command, npm test, to check that signing in works. Deny or Allow." />
        </Glass>
      </Screen>

      <Screen id="any-h">
        <h2 id="any-h">Bring the agents you know.</h2>
        <p className="lead">The real programs, with the accounts you already have.</p>
        <Glass className="dock">
          <ul>{AGENTS.map((a) => <li key={a.id}><AgentMark id={a.id} /><span>{a.name}</span></li>)}</ul>
        </Glass>
      </Screen>

      <Screen id="rest-h">
        <h2 id="rest-h">Good night. <br />They go on.</h2>
        <p className="lead">Close the window, the work continues. NeuralAgent is free, and its <a href="https://github.com/LePro10/NeuralAgent">source is open</a>.</p>
        <Actions />
        <Glass className="done">
          <Picture name="glass-done-dark" one w={360} h={257} alt="Three agents in the evening: Fix the login and Add dark mode are done, Make it work on phones is still being worked on." />
        </Glass>
      </Screen>
    </SiteFrame>
  );
}
