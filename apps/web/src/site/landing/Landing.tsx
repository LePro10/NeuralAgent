// The start page: one place, four hours. A lake is photographed from the same spot at noon, at sunset, in the blue hour and at
// night, and the app stands on it as glass. Each screen says one thing. The photographs are Poly Haven's (docs/notes/website.md),
// the app is itself, rendered by scripts/site-pictures.mjs without a background, so its glass is made here, of the light behind it.
// The place stands still behind the page and every screen brings its own light over it: only CSS, no script.
import { AGENTS } from "../content";
import { Picture } from "../frame/Device";
import { Actions, SiteFrame } from "../frame/SiteFrame";
import { AgentMark } from "../ui/AgentMark";

const photo = (name: string) => `/src/site/media/hour-${name}.webp`;

/** The place at one hour, and the hour it is on a dark system, where the page begins at dusk and ends at first light. */
function Hour({ of, dark, first }: { of: string; dark: string; first?: boolean }) {
  const night = "(prefers-color-scheme: dark) and ";
  const upright = "(max-width: 699.98px) and (orientation: portrait)";
  const wide = (name: string) => `${photo(`${name}-small`)} 1600w, ${photo(name)} 2880w`;
  return (
    <div className="sky" aria-hidden="true">
      <picture>
        <source media={night + upright} srcSet={photo(`${dark}-tall`)} />
        <source media={upright} srcSet={photo(`${of}-tall`)} />
        <source media="(prefers-color-scheme: dark)" srcSet={wide(dark)} sizes="100vw" />
        <img src={photo(`${of}-small`)} srcSet={wide(of)} sizes="100vw" alt="" width={2880} height={1800} decoding="async" fetchPriority={first ? "high" : "low"} draggable={false} />
      </picture>
    </div>
  );
}

export function Landing() {
  return (
    <SiteFrame current="/" className="home">
      <section className="screen screen--noon">
        <Hour of="noon" dark="golden" first />
        <div className="screen__in edge">
          <h1>All your coding agents. <br />One window.</h1>
          <p className="lead">Claude Code, Codex and eleven more work side by side, on your own computer.</p>
          <Actions />
          <div className="glass window">
            <Picture name="glass-window" w={1160} h={690} eager at={[{ max: 700, name: "glass-pane", w: 444, h: 306 }, { max: 1100, name: "glass-narrow", w: 908, h: 690 }]} alt="The NeuralAgent window. Four agents work next to each other, each in its own terminal: Claude Code, Codex, OpenCode and Gemini CLI." />
            <span className="win__lights" aria-hidden="true"><i /><i /><i /></span>
          </div>
        </div>
      </section>

      <section className="screen screen--golden" aria-labelledby="ask-h">
        <Hour of="golden" dark="blue" />
        <div className="screen__in edge">
          <h2 id="ask-h">They ask. <br />You decide.</h2>
          <p className="lead">You see what an agent wants to run before it runs.</p>
          <div className="glass card">
            <Picture name="glass-ask" w={357} h={252} alt="A question in NeuralAgent: Claude wants to run a command, npm test, to check that signing in works. Deny or Allow." />
          </div>
        </div>
      </section>

      <section className="screen screen--blue" aria-labelledby="any-h">
        <Hour of="blue" dark="night" />
        <div className="screen__in edge">
          <h2 id="any-h">Bring the agents you know.</h2>
          <p className="lead">The real programs, with the accounts you already have.</p>
          <ul className="glass dock">
            {AGENTS.map((a) => <li key={a.id}><AgentMark id={a.id} /><span>{a.name}</span></li>)}
          </ul>
        </div>
      </section>

      <section className="screen screen--night" aria-labelledby="rest-h">
        <Hour of="night" dark="dawn" />
        <div className="screen__in edge">
          <h2 id="rest-h">Good night. <br />They go on.</h2>
          <p className="lead">Close the window, the work continues. NeuralAgent is free, and its <a href="https://github.com/LePro10/NeuralAgent">source is open</a>.</p>
          <Actions />
          <div className="glass done">
            <Picture name="glass-done-dark" one w={360} h={257} alt="Three agents in the evening: Fix the login and Add dark mode are done, Make it work on phones is still being worked on." />
          </div>
        </div>
      </section>
    </SiteFrame>
  );
}
