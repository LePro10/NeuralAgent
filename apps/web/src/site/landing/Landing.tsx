// The start page: a calm room and one window in it. The window is the app; then it becomes what the words beside it are about: the
// question, the thirteen agents, the phone. It is always the same pane with the same view (../place.ts), and the day passes behind it,
// one hour a screen (PLACE.pages["/"]). Which screen is read: ../hours.ts. Where there is no room beside the words, or no script,
// every screen has a pane of its own (landing.css). What stands in the window: ../frame/Things.tsx.
import type { ReactNode } from "react";
import { View } from "../frame/Place";
import { ThingPane, type ThingName } from "../frame/Things";
import { Actions, SiteFrame } from "../frame/SiteFrame";
import { PLACE } from "../place";

const HOURS = PLACE.pages["/"]!;

/** What one screen says. Its place in the page is its hour. */
const Words = ({ children, id, dim }: { children: ReactNode; id: string; dim?: boolean }) => (
  <section className={`words edge${dim ? " dim" : ""}`} data-screen aria-labelledby={id}><div className="words__in"><div>{children}</div></div></section>
);

/** What the window is on each screen. */
const PARTS: ThingName[] = ["window", "ask", "agents", "phone"];

export function Landing() {
  return (
    <SiteFrame current="/" className="home">
      <div className="run">
        <Words id="top-h">
          <h1 id="top-h">All your coding agents. <br />One window.</h1>
          <p className="lead">Claude Code, Codex and eleven more work side by side, on your own computer.</p>
          <Actions />
        </Words>

        <div className="stage">
          <div className="pane pane--one pane--first">
            <div className="pane__in one-view"><View near first sizes="max(104vw, 165vh)" /></div>
            {PARTS.map((name, n) => <div className="spot" data-n={n} key={name}><ThingPane name={name} hour={HOURS[n]!} first={!n} /></div>)}
          </div>
        </div>

        <Words id="ask-h">
          <h2 id="ask-h">They ask. <br />You decide.</h2>
          <p className="lead">You see what an agent wants to run before it runs.</p>
        </Words>
        <Words id="any-h">
          <h2 id="any-h">Bring the agents <br />you know.</h2>
          <p className="lead">The real programs, with the accounts you already have.</p>
        </Words>
        <Words id="rest-h" dim>
          <h2 id="rest-h">Good night. <br />They go on.</h2>
          <p className="lead">Close the window, the work continues, and your phone shows how it goes. NeuralAgent is free, and its <a href="https://github.com/LePro10/NeuralAgent">source is open</a>.</p>
          <Actions />
        </Words>
      </div>
    </SiteFrame>
  );
}
