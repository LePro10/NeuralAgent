// The real app, told in four chapters (kit LiveDemo). Desktop: one live frame joins the shared demo world and each chapter
// plays a scene in it; it loads when the section is near, never before first paint, never on a metered connection.
// Phone and before load: the poster of the chapter (a still of the real app) and a link to the full demo.
import { useEffect, useRef, useState } from "react";
import { ButtonLink, LiveDemo } from "fluid-goo";
import type { DemoScene } from "../../demo/api";
import { LiveFrame } from "../stage/LiveFrame";
import { demoHref, frameSrc, hostWorld, pageScheme, posterSrc, saveData, whenIdle } from "../stage/world";
import { useNarrow, useScheme } from "./lib";
import "./live.css";

interface Chapter {
  label: string;
  title: string;
  description: string;
  hint: string;
  scene: DemoScene;
  poster: string;
  alt: string;
}

const CHAPTERS: Chapter[] = [
  {
    label: "Panes",
    title: "Four agents. One project.",
    description: "Claude Code, Codex, OpenCode and Gemini CLI work in the same folder, each in its own terminal. Your layout comes back when you reopen the app.",
    hint: "Type into any pane.",
    scene: "grid",
    poster: "grid",
    alt: "Four coding agents working side by side in a grid of terminal panes.",
  },
  {
    label: "Chat",
    title: "Claude Code opens as a chat.",
    description: "A readable conversation over the real CLI, with diffs you can read. The terminal is one click away.",
    hint: "Open the diff, or ask for something.",
    scene: "permission",
    poster: "permission",
    alt: "Claude Code as a chat with a diff and a question waiting for an answer.",
  },
  {
    label: "Waits",
    title: "It waits for you.",
    description: "An agent that needs a decision stops and says so, in one place. A capsule in the toolbar jumps to it. Finished agents stay still.",
    hint: "Find the agent that needs you.",
    scene: "agents",
    poster: "agents",
    alt: "The list of every agent: one needs you, some are working, some are done.",
  },
  {
    label: "Diffs",
    title: "Every change in view.",
    description: "Files, git status and the real diff of what an agent changed, for every project. Merge a worktree or throw it away.",
    hint: "Open a changed file.",
    scene: "files",
    poster: "files",
    alt: "The changed files of a project and the diff an agent made.",
  },
];

/** The live frame of the desktop; a new chapter plays its scene in the shared world (the frame follows by itself). */
function App({ i, src, shown }: { i: number; src: string | null; shown: { current: number } }) {
  const c = CHAPTERS[i]!;
  const scheme = useScheme();
  const played = useRef<DemoScene>(CHAPTERS[shown.current]!.scene);
  useEffect(() => {
    shown.current = i;
    if (!src || c.scene === "files" || played.current === c.scene) return;
    played.current = c.scene;
    void hostWorld().then((w) => w?.play(c.scene));
  }, [i, src, c.scene, shown]);
  return <LiveFrame view="desk" iw={1280} ih={800} src={c.scene === "files" ? null : src} poster={posterSrc("desk", c.poster, scheme)} posterAlt={c.alt} title="NeuralAgent, live demo" />;
}

export function Live() {
  const narrow = useNarrow();
  const scheme = useScheme();
  const root = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const shown = useRef(0);

  // Load the app when the section is about a screen and a half away (and the browser is idle): the work of booting the simulated
  // computer then happens before it is on screen, never while a scene is scrubbing. Never on a phone or a metered connection;
  // until it has signalled ready (and always on a phone) the posters stand in.
  useEffect(() => {
    const el = root.current;
    if (narrow || saveData() || !el || typeof IntersectionObserver === "undefined") return;
    let cancel = () => {};
    const io = new IntersectionObserver(
      (e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        io.disconnect();
        cancel = whenIdle(() => void hostWorld().then((w) => w && setSrc(frameSrc("desk", CHAPTERS[shown.current]!.scene, pageScheme()))), 3000);
      },
      { rootMargin: "150% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancel();
    };
  }, [narrow]);

  // The simulated computer only runs while the section is on screen: elsewhere it would keep painting under the scroll.
  useEffect(() => {
    const el = root.current;
    if (!el || !src || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (e) => {
        const on = e.some((x) => x.isIntersecting);
        void hostWorld().then((w) => (on ? w?.clock.resume() : w?.clock.pause()));
      },
      { rootMargin: "50px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      void hostWorld().then((w) => w?.clock.resume());
    };
  }, [src]);

  return (
    <section id="live" className="lp-live" aria-label="The app, live" ref={root}>
      <div className="lp-block lp-live__head">
        <div className="lp-head lp-head--center">
          <h2 className="lp-h2">The real app. Right here.</h2>
          <p className="lp-lead">It runs in your browser against a simulated computer. Nothing is installed and nothing is sent.</p>
        </div>
      </div>
      <LiveDemo
        label="NeuralAgent, live"
        device={narrow ? "phone" : "window"}
        chapters={CHAPTERS.map((c) => ({ label: c.label, title: c.title, description: c.description, hint: narrow ? undefined : c.hint }))}
      >
        {(i) => {
          if (narrow) return <img className="lp-live__poster" src={posterSrc("phone", CHAPTERS[i]!.poster, scheme)} width={390} height={844} alt={CHAPTERS[i]!.alt} loading="lazy" decoding="async" />;
          return <App i={i} src={src} shown={shown} />;
        }}
      </LiveDemo>
      <div className="lp-live__more">
        <ButtonLink variant="glass" href={demoHref(CHAPTERS[0]!.scene, narrow ? "phone" : "desk")}>
          {narrow ? "Open the live demo" : "Open the full demo"}
        </ButtonLink>
      </div>
    </section>
  );
}
