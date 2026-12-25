// The page's one object: the app's window, at its real size, on stage from the first screen to the last chapter. Scrolling
// moves one job forward in it: agents at work, one more started, one asks, the answer from a phone, the changes.
//
//   0  hero     the text of the page's top scrolls away over the stage, the window comes up into its place
//   1  start    the New agent menu
//   2  asks     one pane turns orange; Allow is a real button (in the live app, or on the still)
//   3  phone    the phone comes out of the pane that asks, with the same question; one answer reaches both
//   4  changes  the diff
//
// Native scrolling only: the stage is `position: sticky`, a chapter lasts about 70 % of a screen, and wherever one stops, a
// chapter is complete. One thing follows the scroll itself: on a narrow page the look along the window (a 900 px window on a
// 360 px screen). It only writes `transform`, and only while the page scrolls.
import { SegmentedControl } from "fluid-goo";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useMedia, useScheme } from "./hooks";
import { LiveApp } from "./LiveApp";
import { rect, type Rect, type ShotName, type View } from "./shots";
import { Screen } from "./Screen";
import { useLive } from "./useLive";
import "./story.css";

interface Chapter {
  id: string;
  label: string;
  title: string;
  text: string;
  /** What the picture shows, for a screen reader. */
  alt: string;
}

const CHAPTERS: Chapter[] = [
  {
    id: "start",
    label: "Start",
    title: "Start an agent. Then another.",
    text: "Each works in its own pane of the same project.",
    alt: "The New agent menu is open over three working agents: Terminal, Claude Code, Codex, Gemini CLI, OpenCode, and a switch for an own worktree per agent.",
  },
  {
    id: "asks",
    label: "Asks",
    title: "One asks. You see it at once.",
    text: "It waits for you, in orange. Press Allow.",
    alt: "Two agents are done. The pane of Claude Code is orange and asks to run the command pnpm test, with the buttons Deny and Allow.",
  },
  {
    id: "phone",
    label: "Phone",
    title: "Answer from your phone.",
    text: "The same question, end-to-end encrypted. By invitation for now.",
    alt: "The phone app in front of the window shows the same agent with the same question.",
  },
  {
    id: "changes",
    label: "Changes",
    title: "Read every change.",
    text: "Each file and each line your agents touched, before you commit.",
    alt: "The changes of the project: eight files, and the open diff of src/routes/webhooks.ts.",
  },
];
/** What the caption says once the question is answered, at the window and on the phone. */
const ALLOWED: Record<number, { title: string; text: string }> = {
  2: { title: "One press. It goes on.", text: "Claude Code runs the tests, in the session it was in." },
  3: { title: "Answered there. It goes on here.", text: "One agent, two screens. By invitation for now." },
};

/** The whole window fits: a wide page, or a phone held sideways (caption beside it, story.css). */
const WIDE = "(min-width: 720px), (min-width: 600px) and (max-height: 520px)";

/** Where the chapters start, in chapter lengths from the moment the stage stands. The phone's is a little longer. */
const START = [0.1, 1, 2, 3.25] as const;
const LENGTH = 4.25;
/** In the phone's chapter the answer is given at this point, unless the visitor gave it before. */
const ANSWER = 2.82;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
/** Progress of `p` from `a` over `d`, eased at both ends. */
const part = (p: number, a: number, d: number) => {
  const t = clamp((p - a) / d);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function Story({ hero }: { hero: ReactNode }) {
  const wide = useMedia(WIDE);
  const scheme = useScheme();
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const mouse = useMedia("(hover: hover) and (pointer: fine)");
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(0);
  /** The question was answered: by the visitor's press, or by going on (see ANSWER). */
  const [pressed, setPressed] = useState(false);
  const [passed, setPassed] = useState(false);
  const [visible, setVisible] = useState(true);
  /** The page has loaded: now the stills of the chapters to come. */
  const [near, setNear] = useState(false);
  const allowed = pressed || passed;

  const view: View = wide ? "desk" : "slim";
  const hand: View = wide ? "phone" : "short";
  const asked: ShotName = allowed ? "answered" : "ask";
  const shot: ShotName = beat === 0 ? "work" : beat === 1 ? "menu" : beat < 4 || !wide ? asked : "review";
  const onPhone: ShotName = beat === 4 && !wide ? "review" : asked;

  const live = useLive(shot, scheme, { on: wide && mouse && !still, hold: beat === 3, visible, onAllow: () => setPressed(true) });

  // ── the scroll ──
  useLayoutEffect(() => {
    const el = track.current;
    const pin = stage.current;
    if (!el || !pin) return;
    let raf = 0;
    const run = () => {
      raf = 0;
      const room = el.offsetHeight - pin.offsetHeight;
      const p = (-el.getBoundingClientRect().top / room) * LENGTH;
      // A narrow page first moves along the window to the menu, which needs its way: the first chapter waits for it.
      const p0 = (-(el.getBoundingClientRect().top + scrollY) / room) * LENGTH;
      const first = wide ? START[0] : Math.max(0.18, p0 + 0.45);
      const n = [first, ...START.slice(1)].filter((s) => p >= s).length;
      setBeat(n);
      setPassed(p >= ANSWER);
      if (n < 2) setPressed(false);

      const w = win.current;
      const ph = phone.current;
      if (!w || !ph) return;
      if (wide) {
        w.style.transform = "";
        // The phone comes out of the pane that asks and goes back into it (story.css moves it: a stop never leaves it half way).
        const v = Number(n === 3);
        const [ax, ay, aw, ah] = rect("desk", "ask", "allow") ?? ([0.4, 0.7, 0.1, 0.1] as Rect);
        const dx = (ax + aw / 2) * w.offsetWidth - (ph.offsetLeft + ph.offsetWidth / 2);
        const dy = (ay + ah / 2) * w.offsetHeight - (ph.offsetTop + ph.offsetHeight / 2);
        ph.style.transform = `translate3d(${dx * (1 - v)}px, ${dy * (1 - v)}px, 0) scale(${mix(0.16, 1, v)})`;
        ph.style.opacity = String(v);
        ph.toggleAttribute("data-on", v > 0);
      } else {
        const view = w.parentElement!.clientWidth;
        const look = (r: Rect | null) => {
          if (!r) return 0;
          const x = r[0] * w.offsetWidth - (view - r[2] * w.offsetWidth) / 2; // the target in the middle of the page
          return -Math.min(Math.max(0, x), w.offsetWidth - view);
        };
        const pane = look(rect("slim", "ask", "claude"));
        const menu = look(rect("slim", "menu", "menu"));
        const t = still ? Number(n === 1) : part(p, p0 + 0.05, first - p0 - 0.05) - part(p, 0.78, 0.26);
        w.style.transform = `translate3d(${mix(pane, menu, t)}px, 0, 0)`;
        const v = Number(n >= 3);
        ph.style.opacity = "";
        ph.style.transform = `translate3d(0, ${(1 - v) * innerHeight}px, 0)`;
        ph.toggleAttribute("data-on", v > 0);
      }
    };
    const ask = () => void (raf ||= requestAnimationFrame(run));
    run();
    addEventListener("scroll", ask, { passive: true });
    const ro = new ResizeObserver(ask);
    ro.observe(el);
    ro.observe(pin);
    return () => {
      removeEventListener("scroll", ask);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [wide, still]);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => setVisible(e.some((x) => x.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setNear(true), 1200);
    return () => clearTimeout(t);
  }, []);

  const go = (n: number) => {
    const el = track.current;
    const pin = stage.current;
    if (!el || !pin) return;
    const room = el.offsetHeight - pin.offsetHeight;
    const at = START[n - 1]! + (n === 3 ? 0.5 : 0.35);
    scrollTo({ top: scrollY + el.getBoundingClientRect().top + (at / LENGTH) * room, behavior: still ? "auto" : "smooth" });
  };

  const c = CHAPTERS[Math.max(0, beat - 1)]!;
  const said = (allowed && ALLOWED[beat]) || c;
  const lit = live.shown === shot;
  /** The button is gone once pressed: a keyboard goes on from the chapter it is in. */
  const press = (e: MouseEvent) => {
    if (e.detail === 0) stage.current?.querySelector<HTMLElement>(".story-steps [aria-checked=true]")?.focus({ preventScroll: true });
    setPressed(true);
  };
  /** Allow, where the picture shows it. `app`: the running app is on, its own button takes the mouse. */
  const hot = (v: View, on: boolean, app = false) => {
    const r = rect(v, "ask", "allow");
    return on && r ? <button type="button" className="story-allow" data-app={app ? "" : undefined} aria-label="Allow pnpm test" style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` }} onClick={press} /> : null;
  };

  return (
    <div className="story" data-wide={wide ? "" : undefined} data-beat={beat}>
      <div className="story-sky na-lake" aria-hidden />
      <div className="story-hero">{hero}</div>
      <section className="story-track" ref={track} aria-label="The app, in four steps">
        <ol className="story-text">
          {CHAPTERS.map((x) => (
            <li key={x.id}>
              <h2>{x.title}</h2>
              <p>{x.text}</p>
              <p>{x.alt}</p>
            </li>
          ))}
        </ol>
        <div className="story-stage" ref={stage}>
          <div className="story-in">
            <div className="story-cap" data-on={beat > 0 ? "" : undefined}>
              <div className="story-said" aria-hidden key={said.title}>
                <p className="story-title">
                  <span>{said.title}</span>
                </p>
                <p className="story-line">
                  <span>{said.text}</span>
                </p>
              </div>
              {wide && (
                <div className="story-steps" onFocus={(e) => beat === 0 && e.target.matches(":focus-visible") && go(1)}>
                <SegmentedControl
                  aria-label="Steps"
                  size="sm"
                  options={CHAPTERS.map((x) => ({ value: x.id, label: x.label }))}
                  value={c.id}
                  onValueChange={(id: string) => go(CHAPTERS.findIndex((x) => x.id === id) + 1)}
                />
                </div>
              )}
            </div>
            <div className="story-room">
              <div className="story-win" ref={win}>
                {live.src && <LiveApp src={live.src} title="NeuralAgent, running in your browser on a simulated computer" shown={lit} onReady={live.onReady} />}
                <Screen view={view} name={shot} scheme={scheme} alt={beat === 0 ? "The NeuralAgent window: Claude Code as a chat, Codex and OpenCode in terminals, all three at work in one project." : c.alt} eager hidden={lit} />
                {hot(view, beat === 2 && !allowed, lit)}
              </div>
              <div className="story-phone" ref={phone}>
                {near && <Screen key={hand} view={hand} name={onPhone} scheme={scheme} alt="" />}
                {hot(hand, beat === 3 && !allowed)}
              </div>
            </div>
          </div>
        </div>
      </section>
      {near && <Ahead view={view} scheme={scheme} />}
    </div>
  );
}

/** Fetches the stills of the chapters to come. */
function Ahead({ view, scheme }: { view: View; scheme: "light" | "dark" }) {
  useEffect(() => {
    const names: [View, ShotName][] = [[view, "menu"], [view, "ask"], [view, "answered"], ...(view === "desk" ? [["desk", "review"] as [View, ShotName], ["phone", "answered"] as [View, ShotName]] : [["short", "review"] as [View, ShotName], ["short", "answered"] as [View, ShotName]])];
    const keep = names.map(([v, n]) => {
      const i = new Image();
      i.src = `/demo/${v}-${n}-${scheme}.webp`;
      void i.decode().catch(() => {});
      return i;
    });
    return () => void (keep.length = 0);
  }, [view, scheme]);
  return null;
}
