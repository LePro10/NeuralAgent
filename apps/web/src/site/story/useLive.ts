// The live app behind the story. Stills carry the story (they are there at once, on every device); on a computer the real
// app loads behind them when the page is idle and takes over wherever the visitor stops. Whatever is on screen, the still of
// the wanted moment comes first, so nothing here can make the story wait or go wrong: no app, no difference.
import { useEffect, useRef, useState } from "react";
import type { DemoFrame, DemoScene, DemoWorld } from "../../demo/api";
import type { Scheme, ShotName } from "./shots";
import { frameSrc, hostWorld, saveData, whenIdle } from "./world";

const SCENE: Record<ShotName, DemoScene> = { work: "work", menu: "work", ask: "ask", answered: "answered", review: "review" };
const REVIEW_FILE = "src/routes/webhooks.ts";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The scroll has rested for this long before the app is rebuilt for another moment: that work never runs under a scroll. */
const REST = 420;
let lastScroll = -1e9;
if (typeof window !== "undefined") addEventListener("scroll", () => (lastScroll = performance.now()), { passive: true });

export interface Live {
  src: string | null;
  /** The moment the running app shows; its still is taken away then. */
  shown: ShotName | null;
  onReady: (f: DemoFrame) => void;
}

/** `want`: the moment on stage. `hold`: something else is in front (the phone), the still stays. */
export function useLive(want: ShotName, scheme: Scheme, o: { on: boolean; hold: boolean; visible: boolean; onAllow: () => void }): Live {
  const [src, setSrc] = useState<string | null>(null);
  const [shown, setShown] = useState<ShotName | null>(null);
  const app = useRef<{ world: DemoWorld; frame: DemoFrame } | null>(null);
  const [ready, setReady] = useState(false);
  const at = useRef<ShotName | null>(null);
  const allow = useRef(o.onAllow);
  allow.current = o.onAllow;
  const look = useRef(scheme);
  look.current = scheme;

  // Load: after the page, when it is idle, on a computer with a mouse and a connection that can take it.
  useEffect(() => {
    if (!o.on || src || saveData()) return;
    let off = () => {};
    let wait = 0;
    // Starting an app takes the browser a quarter of a second in one piece: never under a scroll.
    const start = () => {
      if (performance.now() - lastScroll < 1500) return void (wait = window.setTimeout(start, 500));
      void hostWorld().then((w) => w && setSrc(frameSrc("desk", "work", look.current)));
    };
    const go = () => (off = whenIdle(start, 4000));
    const t = setTimeout(() => (document.readyState === "complete" ? go() : addEventListener("load", go, { once: true })), 900);
    return () => {
      clearTimeout(t);
      clearTimeout(wait);
      removeEventListener("load", go);
      off();
    };
  }, [o.on, src]);

  const show = (s: ShotName | null) => {
    at.current = s;
    setShown(s);
  };

  useEffect(() => {
    const a = app.current;
    if (!ready || !a) return;
    let live = true;
    const { world, frame } = a;
    if (at.current === want && !o.hold) return;
    void (async () => {
      // The menu opens in the running app itself: the button is right there.
      if (at.current === "work" && want === "menu" && !o.hold && (await frame.act("new-agent"))) return void (live && show("menu"));
      show(null);
      world.clock.pause();
      if (o.hold) return;
      while (performance.now() - lastScroll < REST) {
        await sleep(80);
        if (!live) return;
      }
      await frame.act("close");
      await new Promise<void>((resolve) => {
        const off = world.on((s) => {
          if (s.type !== "scene-ready") return;
          off();
          resolve();
        });
        world.play(SCENE[want], { hold: true });
      });
      await sleep(600);
      if (!live) return;
      if (want === "menu" && !(await frame.act("new-agent"))) return;
      if (want === "ask" && !(await frame.act("ask"))) return; // the still stays, and its own Allow works
      if (want === "review" && !(await frame.act({ diff: REVIEW_FILE }))) return;
      if (want === "menu" || want === "review") await sleep(900);
      if (!live) return;
      show(want);
      world.clock.resume();
    })();
    return () => void (live = false);
  }, [want, o.hold, ready]);

  // Allow, pressed in the running app: the story takes note, the app simply goes on.
  useEffect(() => {
    const a = app.current;
    if (!ready || !a) return;
    return a.world.on((s) => {
      if (s.type !== "prompt-answered" || at.current !== "ask") return;
      at.current = "answered";
      setShown("answered");
      allow.current();
    });
  }, [ready]);

  // Out of sight the simulated computer stands still.
  useEffect(() => {
    const w = app.current?.world;
    if (!w || !at.current) return;
    if (o.visible) w.clock.resume();
    else w.clock.pause();
  }, [o.visible, shown]);

  useEffect(() => app.current?.frame.setLook({ appearance: scheme }), [scheme, ready]);

  return {
    src: o.on ? src : null,
    shown,
    onReady: (frame) => {
      app.current = { frame, world: frame.world };
      setReady(true);
    },
  };
}
