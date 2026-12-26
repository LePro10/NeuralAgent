// The start page: one afternoon. You hand out three jobs, go away, answer one question on your phone and come back to a
// website with a night look, a login that works and pages that fit a phone. Everything shown is the app itself, rendered by
// scripts/site-pictures.mjs from the demo's own small world. Scrolling only scrolls: the one film (film.ts) plays in time.
import { AGENTS } from "../content";
import { Phone, Picture, Window } from "../frame/Device";
import { Actions, SiteFrame } from "../frame/SiteFrame";

/** The widths of the page's pictures: below 700 the phone is the object, below 1420 the window is a narrower one (its text
    keeps its size). The same steps: landing.css and film.ts. */
const SMALL = 700;
const MEDIUM = 1420;

const names = AGENTS.map((a) => a.name);

export function Landing() {
  return (
    <SiteFrame current="/" className="home">
      <section className="hero edge">
        <h1>Give them the work. <br />Go outside.</h1>
        <div className="hero__say">
          <p className="lead">NeuralAgent runs AI coding agents like Claude Code and Codex on your computer. When one needs you, your phone asks.</p>
          <Actions />
        </div>
        <div className="stage" data-film>
          <Window className="stage__window">
            <Picture
              name="window-start" w={1160} h={690} eager
              at={[{ max: SMALL, name: null }, { max: MEDIUM, name: "narrow-start", w: 900, h: 660 }]}
              still={{ name: "window-end", at: [{ max: SMALL, name: null }, { max: MEDIUM, name: "narrow-end" }] }}
              alt="The NeuralAgent window. Three agents work on the website of a lake house: Fix the login, Add dark mode, Make it work on phones. Claude wants to run a test and asks first; the website stands beside the chat."
            />
          </Window>
          <Phone className="stage__phone">
            <Picture name="phone-start" w={320} h={694} eager still={{ name: "phone-end" }} alt="The same three agents on an iPhone. Fix the login needs you: Allow or Deny. One tap, and all three finish." />
          </Phone>
        </div>
        <button className="replay" type="button" hidden>Replay</button>
      </section>

      <section className="back edge" aria-labelledby="back-h">
        <h2 id="back-h">Come back to this.</h2>
        <p className="lead">Dark mode. A login that works. Pages that fit a phone.</p>
        <div className="result">
          <Window className="result__site" lights={false}>
            <Picture one name="house-split" w={1280} h={760} at={[{ max: SMALL, name: "house-split-narrow", w: 560, h: 700 }, { max: 1100, name: "house-split-medium", w: 860, h: 600 }]} alt="The lake house website the agents worked on, half by day and half by night: Wake up on the water, over a wooden jetty." />
          </Window>
          <Phone className="result__phone">
            <Picture name="house-stay" w={320} h={694} alt="The same website on an iPhone, signed in: Welcome back, Anna. The house is yours from Friday." />
          </Phone>
        </div>
      </section>

      <section id="phone" className="away edge" aria-labelledby="away-h">
        <div className="away__say">
          <h2 id="away-h">One tap, <span>from anywhere.</span></h2>
          <p className="lead">You see what an agent wants before it happens. Allow it, say no, or tell it what to do instead.</p>
          <p className="note">What your phone and computer say to each other is end-to-end encrypted. Remote access is by invitation for now. <a href="/security/">How it works</a></p>
        </div>
        <Phone className="away__phone">
          <Picture name="chat-ask" w={360} h={780} alt="On the phone: Claude wants to run a command, npm test, to check that signing in works. Deny or Allow." />
        </Phone>
      </section>

      <section className="yours edge" aria-labelledby="yours-h">
        <h2 id="yours-h">Runs {names.slice(0, -1).join(", ")} and {names.at(-1)}.</h2>
        <p className="lead">With the accounts you already have. Your code stays on your own computer. NeuralAgent is free, and its <a href="https://github.com/LePro10/NeuralAgent">source is open</a>.</p>
      </section>

      <section className="end edge" aria-labelledby="end-h">
        <h2 id="end-h">Have the afternoon back.</h2>
        <Actions />
        <p className="note">For Mac, Windows and Linux.</p>
      </section>
    </SiteFrame>
  );
}
