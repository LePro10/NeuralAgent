// The start page: a calm room and one window in it. The window is the app; then it becomes what the words beside it are about: the
// question, the thirteen agents, the phone. It is always the same pane with the same view (../place.ts), and the day passes behind it,
// one hour a screen (PLACE.pages["/"]). Which screen is read: ../hours.ts. Where there is no room beside the words, or no script,
// every screen has a pane of its own (landing.css). The app is itself, rendered by scripts/site-pictures.mjs without a ground (`glass-*`).
import type { ReactNode } from "react";
import { PhoneStatus, Picture } from "../frame/Device";
import { Frost, View } from "../frame/Place";
import { Actions, SiteFrame } from "../frame/SiteFrame";
import { PLACE } from "../place";

const HOURS = PLACE.pages["/"]!;

/** What one screen says. Its place in the page is its hour. */
const Words = ({ children, id }: { children: ReactNode; id: string }) => (
  <section className="words edge" data-screen aria-labelledby={id}><div>{children}</div></section>
);

/** What the window is on one screen: a part of the app on the view. By itself it is a whole pane. */
const Part = ({ n, name, children }: { n: number; name: string; children: ReactNode }) => (
  <div className={`part pane part--${name}`} data-n={n}>
    <div className="pane__in">
      <View hours={[HOURS[n]!]} tall={name === "phone"} first={!n} />
      {children}
    </div>
  </div>
);

/** Where the app's papers lie on its window of 1160 x 690 (printed by `RECTS=1 pnpm site:pictures glass-window`): the glass is frosted there. */
const PAPERS = [[8, 8, 240, 674], [256, 62, 444, 306], [708, 62, 444, 306], [256, 376, 444, 306], [708, 376, 444, 306]] as const;
const papers = ([x, y, w, h]: readonly [number, number, number, number], left: number, width: number) =>
  `inset(${(100 * y) / 690}% ${(100 * (left + width - x - w)) / width}% ${(100 * (690 - y - h)) / 690}% ${(100 * (x - left)) / width}% round calc(var(--w) * ${20 / width}))`;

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
            <div className="pane__in one-view"><View near first sizes="max(100vw, 160vh)" /></div>
            <Part n={0} name="window">
              <div className="scrim" aria-hidden="true" />
              {PAPERS.map((p, i) => <div className="only-wide" key={i} style={{ "--i": i } as React.CSSProperties}><Frost hours={[HOURS[0]!]} at={papers(p, 0, 1160)} /></div>)}
              {PAPERS.slice(1).map((p, i) => <div className="only-medium" key={i}><Frost hours={[HOURS[0]!]} at={papers(p, 252, 908)} /></div>)}
              <div className="card card--list">
                <Frost hours={[HOURS[0]!]} />
                <Picture name="glass-window" w={1160} h={690} eager at={[{ max: 700, name: "glass-agents", w: 360, h: 283 }, { max: 1000, name: "glass-narrow", w: 908, h: 690 }]} alt="NeuralAgent with four agents at work: Claude Code, Codex, OpenCode and Gemini CLI, each on its own task in the same project." />
              </div>
              <span className="lights" aria-hidden="true"><i /><i /><i /></span>
            </Part>
            <Part n={1} name="ask">
              <div className="card">
                <Frost hours={[HOURS[1]!]} />
                <Picture name="glass-ask" w={357} h={252} alt="A question in NeuralAgent: Claude wants to run a command, npm test, to check that signing in works. Deny or Allow." />
              </div>
            </Part>
            <Part n={2} name="agents">
              <div className="card">
                <Frost hours={[HOURS[2]!]} />
                <Picture name="glass-next-dark" one w={391} h={620} alt="Starting a new agent in NeuralAgent. The list: Claude Code, Codex, Gemini CLI, Antigravity CLI, Cursor Agent, Copilot CLI, OpenCode, Grok Build, Amp, Droid, Kimi Code, Qwen Code, Aider and a plain terminal." />
              </div>
            </Part>
            <Part n={3} name="phone">
              <Picture name="glass-phone-dark" one w={393} h={852} alt="NeuralAgent on a phone in the evening: Add dark mode and Fix the login are finished, Make it work on phones is still being worked on." />
              <PhoneStatus />
              <i className="phone__home" />
            </Part>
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
        <Words id="rest-h">
          <h2 id="rest-h">Good night. <br />They go on.</h2>
          <p className="lead">Close the window, the work continues, and your phone shows how it goes. NeuralAgent is free, and its <a href="https://github.com/LePro10/NeuralAgent">source is open</a>.</p>
          <Actions />
        </Words>
      </div>
    </SiteFrame>
  );
}
