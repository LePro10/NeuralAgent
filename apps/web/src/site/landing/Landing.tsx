// The start page: one afternoon, from noon to the blue hour. You hand out three jobs and go outside. You think of a fourth and
// pick who does it; your phone asks; one question has a letter in it that is not what it seems; and in the evening you come
// back to a website with a night look. Everything shown is the app itself, rendered by scripts/site-pictures.mjs from the
// demo's own small world. Scrolling only scrolls: the film (film.ts) and the light (light.ts) play in time, once.
import type { CSSProperties } from "react";
import { AGENTS } from "../content";
import { Phone, Picture, Window } from "../frame/Device";
import { Actions, SiteFrame } from "../frame/SiteFrame";
import letterNarrow from "../media/letter-narrow.json";
import letter from "../media/letter.json";
import next from "../media/next.json";
import { AgentMark } from "../ui/AgentMark";

/** The widths of the page's pictures: below 700 the phone is the object, below 1420 the window is a narrower one (its text
    keeps its size). The same steps: landing.css and film.ts. */
const SMALL = 700;
const MEDIUM = 1420;

/** Who gets the fourth job: the row of the list that is lit. */
const NEXT = AGENTS.findIndex((a) => a.id === "cursor");

const names = AGENTS.map((a) => a.name);

/** Where the parts of a picture are, in points of the app (site-pictures.mjs writes them beside it): `--<of>-<part>`. */
const at = (of: string, parts: Record<string, number | string>) => Object.fromEntries(Object.entries(parts).map(([k, v]) => [`--${of}-${k}`, v])) as CSSProperties;

/** The real mark of an agent, as a letter of the text; it never parts from the word behind it. */
function Agent({ id, children }: { id: string; children: string }) {
  const [first, ...rest] = children.split(" ");
  return <><span className="agent"><AgentMark id={id} />{first}</span>{rest.length > 0 && ` ${rest.join(" ")}`}</>;
}

export function Landing() {
  return (
    <SiteFrame current="/" className="home">
      <section className="hero edge">
        <h1>Give them the work. <br />Go outside.</h1>
        <div className="hero__say">
          <p className="lead">NeuralAgent runs AI coding agents like <Agent id="claude">Claude Code</Agent> and <Agent id="codex">Codex</Agent> on your computer. When one needs you, your phone asks.</p>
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

      <section className="next edge" aria-labelledby="next-h">
        <div className="next__say">
          <h2 id="next-h">Another idea? <br />Another agent.</h2>
          <p className="lead">Pick who does it. It starts next to the others, with the account you already have. <span>The real Claude Code, the real Codex: <span className="one">not a copy.</span></span></p>
          <p className="note">Not on your computer yet? One click installs it.</p>
        </div>
        <div className="next__list" style={at("l", next)} data-light="list">
          <Picture name="next" w={391} h={620} alt={`The list of agents in NeuralAgent, each with its own mark: ${names.slice(0, -1).join(", ")} and ${names.at(-1)}.`} />
          {AGENTS.map((a, i) => <i key={a.id} aria-hidden="true" style={{ "--row": i } as CSSProperties} data-on={i === NEXT ? "" : undefined} />)}
        </div>
      </section>

      <section id="phone" className="away edge" aria-labelledby="away-h">
        <div className="away__say">
          <h2 id="away-h">One tap, <span>from anywhere.</span></h2>
          <p className="lead">You see what an agent wants before it happens. Allow it, say no, or tell it what to do instead.</p>
          <p className="note">Using your phone is by invitation for now. Everything between your phone and your computer is <span className="one">end-to-end</span> encrypted. <a href="/security/">How it works</a></p>
        </div>
        <div className="away__phone" data-light="phone">
          <Phone>
            <Picture name="chat-ask" w={360} h={780} alt="On the phone: Claude wants to run a command, npm test, to check that signing in works. Deny or Allow." />
          </Phone>
        </div>
      </section>

      <section className="letter edge" aria-labelledby="letter-h">
        <h2 id="letter-h">One of these letters <span>is fake.</span></h2>
        <p className="lead">It only looks like GitHub. One letter is from another alphabet, so the address leads somewhere else. NeuralAgent marks it before you say yes.</p>
        <div className="letter__card" style={{ ...at("l", letter), ...at("n", letterNarrow) }} data-light="letter">
          <Picture name="letter" w={412} h={210} at={[{ max: SMALL, name: "letter-narrow", w: 341, h: 210 }]} alt="Claude wants to run a command: curl, and an address that reads github.com. The first i in it is marked in orange. Below: Deny and Allow." />
          {/* The beginning (light.ts): the ground of the line, what stands right of the mark, the mark, a plain i, the light. */}
          <div className="letter__before" aria-hidden="true"><i /><i /><i /><i /><b><i /></b></div>
        </div>
      </section>

      <section className="back edge" aria-labelledby="back-h">
        <h2 id="back-h">Come back to this.</h2>
        <ul className="did lead">
          <li><Agent id="codex">Dark mode.</Agent></li>
          <li><Agent id="claude">A login that works.</Agent></li>
          <li><Agent id="gemini">Pages that fit a phone.</Agent></li>
        </ul>
        <div className="result" data-light="evening">
          <Window className="result__site" lights={false}>
            <Picture one name="house-split" w={1280} h={760} at={[{ max: SMALL, name: "house-split-narrow", w: 560, h: 700 }, { max: 1100, name: "house-split-medium", w: 860, h: 600 }]} alt="The lake house website the agents worked on, half by day and half by night: Wake up on the water, over a wooden jetty." />
            {/* The right half once more by day (from 40 %): evening comes over it (light.ts). */}
            <Picture one className="result__noon" name="house-noon" w={768} h={760} at={[{ max: SMALL, name: "house-noon-narrow", w: 336, h: 700 }, { max: 1100, name: "house-noon-medium", w: 516, h: 600 }]} />
          </Window>
        </div>
      </section>

      <section className="end edge" aria-labelledby="end-h">
        <h2 id="end-h" data-light="words">Have the afternoon back.</h2>
        <p className="lead">NeuralAgent keeps your code on your own computer. It is free, and its <a href="https://github.com/LePro10/NeuralAgent">source is open</a>.</p>
        <Actions />
        <p className="note">For Mac, Windows and Linux.</p>
      </section>
    </SiteFrame>
  );
}
