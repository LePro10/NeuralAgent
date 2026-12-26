// What stands in the window of the site: a part of the real app on the view, the same on every page. Pictures: `glass-*`, the app without a
// ground (scripts/site-pictures.mjs); the glass under it is prepared (`Frost`). Styles and sizes: things.css.
//   <ThingPane name="ask" />   a pane with it, on this page's hour (`hour`: another one)
//   <Thing name="ask" />       only what stands in the pane
import { Frost, Pane, type ViewProps } from "./Place";
import { PhoneStatus, Picture } from "./Device";
import type { Hour } from "../place";

export type ThingName = "window" | "half" | "ask" | "agents" | "chat" | "question" | "phone";

/** Where the app's papers lie on its window of 1160 x 690 (printed by `RECTS=1 pnpm site:pictures glass-window`): the glass is frosted there. */
const PAPERS = [[8, 8, 240, 674], [256, 62, 444, 306], [708, 62, 444, 306], [256, 376, 444, 306], [708, 376, 444, 306]] as const;
type Paper = (typeof PAPERS)[number];
const inset = ([x, y, w, h]: Paper, left: number, width: number) =>
  `inset(${(100 * y) / 690}% ${(100 * (left + width - x - w)) / width}% ${(100 * (690 - y - h)) / 690}% ${(100 * (x - left)) / width}% round calc(var(--u) * 20))`;

/** The window of the app: all of it, or `half` (its sidebar and two agents); narrower than its words can be read, without its sidebar; on a phone the list. */
function AppWindow({ half, hours }: { half?: boolean; hours?: Hour[] }) {
  const all = half ? [PAPERS[0], PAPERS[1], PAPERS[3]] : PAPERS;
  return (
    <>
      <div className="scrim" aria-hidden="true" />
      {all.map((p, i) => <div className="only-wide" key={i} style={{ "--i": i } as React.CSSProperties}><Frost hours={hours} at={inset(p, 0, half ? 708 : 1160)} /></div>)}
      {!half && PAPERS.slice(1).map((p, i) => <div className="only-medium" key={i}><Frost hours={hours} at={inset(p, 252, 908)} /></div>)}
      <div className="card">
        <Frost hours={hours} />
        <Picture name={half ? "glass-half" : "glass-window"} w={half ? 708 : 1160} h={690} eager at={half ? [{ max: 900, name: "glass-agents", w: 360, h: 283 }] : [{ max: 700, name: "glass-agents", w: 360, h: 283 }, { max: 1000, name: "glass-narrow", w: 908, h: 690 }]}
          alt={half ? "NeuralAgent with its list of agents, and Claude Code and OpenCode at work beside it." : "NeuralAgent with four agents at work: Claude Code, Codex, OpenCode and Gemini CLI, each on its own task in the same project."} />
      </div>
      <span className="lights" aria-hidden="true"><i /><i /><i /></span>
    </>
  );
}

export function Thing({ name, hours, eager }: { name: ThingName; hours?: Hour[]; eager?: boolean }) {
  switch (name) {
    case "window": case "half": return <AppWindow half={name === "half"} hours={hours} />;
    case "ask": return <div className="card"><Frost hours={hours} /><Picture eager={eager} name="glass-ask" w={357} h={252} alt="A question in NeuralAgent: Claude wants to run a command, npm test, to check that signing in works. Deny or Allow." /></div>;
    // From the blue hour on the app is dark in both looks.
    case "agents": return <div className="card"><Frost hours={hours} /><Picture eager={eager} name="glass-next-dark" one w={391} h={620} alt="Starting a new agent in NeuralAgent. The list: Claude Code, Codex, Gemini CLI, Antigravity CLI, Cursor Agent, Copilot CLI, OpenCode, Grok Build, Amp, Droid, Kimi Code, Qwen Code, Aider and a plain terminal." /></div>;
    case "chat": return <div className="card"><Frost hours={hours} /><Picture eager={eager} name="glass-chat" w={391} h={620} alt="The chat with Claude Code: it changed login.js, ran npm test and says that signing in works again." /></div>;
    case "phone": case "question":
      return (
        <>
          <Picture eager={eager} name={name === "phone" ? "glass-phone-dark" : "glass-question-dark"} one w={393} h={852} alt={name === "phone" ? "NeuralAgent on a phone in the evening: Add dark mode and Fix the login are finished, Make it work on phones is still being worked on." : "The same question on the phone: Claude wants to run npm test. Deny or Allow."} />
          <PhoneStatus time={name === "phone" ? "22:40" : undefined} />
          <i className="phone__home" />
        </>
      );
  }
}

export const ThingPane = ({ name, hour, className = "", ...view }: { name: ThingName; hour?: Hour; className?: string } & ViewProps) => {
  const hours = hour ? [hour] : undefined;
  return <Pane className={`part part--${name} ${className}`} hours={hours} tall={name === "phone" || name === "question"} {...view}><Thing name={name} hours={hours} eager={view.first} /></Pane>;
};
