// The full-screen /demo/ page: the same place and header as every page of the site (in the HTML already, #site, site/render.tsx), and
// under them one quiet row (what this is, which device, which scene) and one frame (window or phone) of the live demo. The world lives
// here (window.__naDemo) and the frame iframe uses it. Light on purpose: the app itself loads inside the iframe.
//
// Layouts: a room of at least 900 px shows the window in glass (or an iPhone); anything smaller, a phone held either way and a touch
// tablet below 1100 px get the app itself over the rest of the screen, in its phone layout.
import { createRoot } from "react-dom/client";
import "fluid-goo/styles/site.css";
import { Button, CheckmarkIcon, EllipsisIcon, FluidApp, Menu, SegmentedControl, Select } from "fluid-goo";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "../site/place.css";
import "../site/frame/device.css";
import { Phone, Window } from "../site/frame/Device";
import { loadWorld, parseLook, parseScene, parseView, type DemoLook, type DemoScene, type DemoSummary, type DemoView, type DemoWorld } from "./api.ts";

/** What the visitor can pick; the other scenes of the world stay reachable by URL. */
const PICK: { value: DemoScene; label: string }[] = [
  { value: "work", label: "Three at work" },
  { value: "ask", label: "One asks" },
  { value: "done", label: "All done" },
  { value: "review", label: "The changes" },
  { value: "agents", label: "All agents" },
  { value: "grid", label: "Four in terminals" },
  { value: "idle", label: "Quiet" },
];
/** The window as the start page shows it, and an iPhone: its screen, inside a body of 432.2 x 891.2 (site/frame/Device.tsx). */
const DESK = { w: 1160, h: 690 };
/** The polished edge of the glass around the window, both sides (demo.css .stage-slab). */
const RIM = 16;
const PHONE = { w: 393, h: 852, body: { w: 432.2, h: 891.2 }, top: 59, bottom: 34 };
/** The picture of the first scene, shown while the app starts: the start page's own first picture. */
const FIRST = import.meta.glob("../site/media/window-start-*.webp", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const NOTE = "The real app on a simulated computer. Nothing you do here leaves this page.";
const HINT = "Keyboard: press Shift+Escape, or Escape twice, to leave the demo and get back to the toolbar.";

function useViewport() {
  const [v, set] = useState({ w: window.innerWidth, h: window.innerHeight });
  useLayoutEffect(() => {
    const on = () => set({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return v;
}

/** The room the device may use: the content box of `el`. */
function useRoom(el: React.RefObject<HTMLElement | null>) {
  const [room, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const read = () => set({ w: Math.floor(node.clientWidth - parseFloat(getComputedStyle(node).paddingLeft) - parseFloat(getComputedStyle(node).paddingRight)), h: Math.floor(node.clientHeight - parseFloat(getComputedStyle(node).paddingTop) - parseFloat(getComputedStyle(node).paddingBottom)) });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, [el]);
  return room;
}

/**
 * iOS keeps the layout viewport when the keyboard opens and shrinks only the visual one: while it is
 * open the stage follows the visual viewport, so the composer stays above the keys. Elsewhere 0.
 */
function useKeyboard(on: boolean) {
  const [kb, set] = useState({ h: 0, top: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) {
      set({ h: 0, top: 0 });
      return;
    }
    const read = () => {
      const open = vv.scale <= 1.01 && window.innerHeight - vv.height > 120;
      set((p) => (open ? (p.h === Math.round(vv.height) && p.top === Math.round(vv.offsetTop) ? p : { h: Math.round(vv.height), top: Math.round(vv.offsetTop) }) : p.h || p.top ? { h: 0, top: 0 } : p));
    };
    read();
    vv.addEventListener("resize", read);
    vv.addEventListener("scroll", read);
    return () => {
      vv.removeEventListener("resize", read);
      vv.removeEventListener("scroll", read);
    };
  }, [on]);
  return kb;
}

/** The computer behind the phone: what it is doing, and a word when the visitor's answer reaches it. */
function HostStrip({ world }: { world: DemoWorld }) {
  const [sum, setSum] = useState<DemoSummary>(() => world.summary());
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    const names = new Map<string, string>();
    let timer = 0;
    const off = world.on((s) => {
      setSum(world.summary());
      if (s.type === "agent-status" || s.type === "prompt-opened") names.set(s.agent, s.name);
      if (s.type === "prompt-answered") {
        const who = s.by === "phone" ? "the phone" : "the computer";
        const agent = names.get(s.agent) ?? "The agent";
        setFlash(s.allow ? `Allowed on ${who}. ${agent} carries on at ${world.summary().host}.` : `Declined on ${who}. ${agent} stops.`);
        window.clearTimeout(timer);
        timer = window.setTimeout(() => setFlash(null), 4200);
      }
    });
    const tick = window.setInterval(() => setSum(world.summary()), 1500);
    return () => {
      off();
      window.clearInterval(tick);
      window.clearTimeout(timer);
    };
  }, [world]);
  const parts = [`${sum.working} working`, sum.waiting ? `${sum.waiting} ${sum.waiting === 1 ? "needs" : "need"} you` : ""].filter(Boolean);
  return (
    <p className="stage-host" role="status" data-tone={flash ? "flash" : sum.waiting ? "wait" : "calm"}>
      <i aria-hidden="true" />
      <span>{flash ?? (sum.working || sum.waiting ? `${sum.host}: ${parts.join(", ")}` : `${sum.host}: all calm`)}</span>
    </p>
  );
}

/** The glass the window stands in, as prepared in the HTML (its pictures have their final addresses there). */
const GLASS = (document.getElementById("glass") as HTMLTemplateElement | null)?.innerHTML ?? "";

/** The place follows the look of the app: its hour is chosen by the system's scheme (`<source media>`) until the visitor picks another. */
function lightPlace(appearance: "dark" | "light") {
  document.documentElement.dataset.appearance = appearance;
  const own = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  for (const el of document.querySelectorAll<HTMLSourceElement>(".sky source")) {
    const media = (el.dataset.media ??= el.media);
    const next = appearance === own || !media.includes("prefers-color-scheme") ? media : appearance === "light" ? "not all" : media.replace("(prefers-color-scheme: dark)", "all");
    if (el.media !== next) el.media = next;
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function Stage({ q }: { q: URLSearchParams }) {
  const { w: vw, h: vh } = useViewport();
  const coarse = useMemo(() => matchMedia("(pointer: coarse)").matches, []);
  // A phone (held either way) or a small touch tablet: the app fills the screen, no bezel.
  const compact = vw < 900 || vh < 500 || (coarse && vw < 1100);
  const [view, setView] = useState<DemoView>(parseView(q.get("view")));
  const [scene, setScene] = useState<DemoScene>(parseScene(q.get("scene")) ?? "work");
  const [look, setLook] = useState<DemoLook>(() => ({ appearance: document.documentElement.dataset.appearance === "dark" ? "dark" : "light", ...parseLook(q) }));
  const [world, setWorld] = useState<DemoWorld | null>(null);
  const [live, setLive] = useState(false);
  const [copied, setCopied] = useState(false);
  const [bottomInset, setBottomInset] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const wellRef = useRef<HTMLElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const shown: DemoView = compact ? "phone" : view;
  const kb = useKeyboard(compact);
  const room = useRoom(wellRef);

  // The world is made here once; the frame (a same-origin iframe) joins it.
  useEffect(() => {
    let alive = true;
    void (window.__naDemo ? Promise.resolve(window.__naDemo) : loadWorld({ scene, split: 0.44, preview: `${location.origin}/demo/house/index.html` })).then((w) => {
      window.__naDemo = w;
      if (alive) setWorld(w);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const push = useCallback((next: DemoLook) => {
    setLook(next);
    try {
      frame.current?.contentWindow?.__naDemoFrame?.setLook(next);
    } catch {
      /* the frame is still loading: it reads the look from its URL */
    }
  }, []);

  // The home indicator of a real phone: WebKit reports 0 for env() inside iframes, so the stage reads it.
  useLayoutEffect(() => {
    const read = () => setBottomInset(probe.current?.offsetHeight ?? 0);
    read();
    window.addEventListener("resize", read);
    window.addEventListener("orientationchange", read);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("orientationchange", read);
    };
  }, []);

  // Size: the window or the phone at its real size, up to a third larger where there is room, smaller where there is not;
  // on a phone the app takes the whole screen.
  const size = useMemo(() => {
    const { w: rw, h: rh } = room;
    if (!rw || !rh) return { w: 0, h: 0, s: 1, full: compact };
    if (compact) return { w: rw, h: rh, s: 1, full: true };
    if (shown === "phone") return { w: PHONE.w, h: PHONE.h, s: Math.min(1.1, rw / PHONE.body.w, rh / PHONE.body.h), full: false };
    return { ...DESK, s: Math.min(1.4, (rw - RIM) / DESK.w, (rh - RIM) / DESK.h), full: false };
  }, [compact, shown, room]);

  const src = useMemo(() => {
    const p = new URLSearchParams({ embed: "1", view: shown, scene, edge: "off", ...(shown === "desk" ? { ground: "clear" } : {}) });
    if (q.get("seed")) p.set("seed", q.get("seed")!);
    if (look.appearance) p.set("appearance", look.appearance);
    return `${location.pathname}?${p}`;
    // The frame is reloaded by the view only; scene and look reach a running frame through the world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, world]);

  // What a real phone would tell the app about its screen (safe areas, tokens.css honours these).
  const drawn = !compact && shown === "phone";
  const insets = { top: drawn ? PHONE.top : 0, bottom: drawn ? PHONE.bottom : compact && !kb.h ? bottomInset : 0 };
  const applyInsets = useCallback(() => {
    try {
      const root = frame.current?.contentDocument?.documentElement;
      if (!root) return;
      root.style.setProperty("--safe-area-inset-top", `${insets.top}px`);
      root.style.setProperty("--safe-area-inset-bottom", `${insets.bottom}px`);
    } catch {
      /* not ready */
    }
  }, [insets.top, insets.bottom]);
  useEffect(applyInsets, [applyInsets]);

  // The poster stays until the app has its first state and its own launch layer has gone.
  const sized = size.w > 0;
  useEffect(() => {
    setLive(false);
  }, [shown, world]);
  const onLoad = () => {
    const el = frame.current;
    const win = el?.contentWindow;
    if (!el || !win) return;
    applyInsets();
    // Escape twice, or Shift+Escape, gives the keyboard back to the page (the terminal keeps a single Escape).
    let last = 0;
    win.document.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Escape") return;
        const now = performance.now();
        const twice = now - last < 600;
        last = now;
        if (!e.shiftKey && !twice) return;
        e.preventDefault();
        (win.document.activeElement as HTMLElement | null)?.blur?.();
        el.blur();
        document.querySelector<HTMLElement>(".bar__home")?.focus();
      },
      true,
    );
    const t0 = performance.now();
    const tick = () => {
      const ready = win.__naDemoFrame?.ready;
      const gone = (() => {
        const l = win.document.getElementById("na-launch");
        return !l || l.dataset.phase === "gone";
      })();
      if (ready && gone) return void setLive(true);
      if (performance.now() - t0 > 9000) return void setLive(true);
      window.setTimeout(tick, 80);
    };
    // `ready` resolves with the first state; wait for it, then for the launch layer.
    const wait = win.__naDemoFrame?.ready;
    if (wait) void wait.then(tick, tick);
    else tick();
  };

  const play = (s: DemoScene) => {
    setScene(s);
    // The frames navigate themselves on `scene-ready`.
    window.__naDemo?.play(s);
  };

  const share = async () => {
    const p = new URLSearchParams({ scene, view: shown });
    for (const k of ["seed"]) if (q.get(k)) p.set(k, q.get(k)!);
    const ok = await copyText(`${location.origin}${location.pathname}?${p}`);
    setCopied(ok);
    if (ok) window.setTimeout(() => setCopied(false), 1800);
  };

  const appearance = look.appearance ?? "light";
  useLayoutEffect(() => lightPlace(appearance), [appearance, shown, world]);
  const check = <CheckmarkIcon />;
  const menu = (
    <Menu
      aria-label="Options"
      trigger={<Button variant="glass" size="sm" leadingIcon={<EllipsisIcon />} aria-label="Options" />}
      items={[
        { heading: "Appearance" },
        ...(["light", "dark"] as const).map((a) => ({ label: a === "light" ? "Light" : "Dark", icon: appearance === a ? check : undefined, onSelect: () => push({ ...look, appearance: a }) })),
        { separator: true as const },
        { label: "Start the scene again", onSelect: () => play(scene) },
        { label: copied ? "Link copied" : "Copy a link to this scene", onSelect: () => void share() },
      ]}
    />
  );
  // A scene that came by URL is in the list as well, so the menu always says what is on.
  const scenes = PICK.some((x) => x.value === scene) ? PICK : [...PICK, { value: scene, label: "From the link" }];

  // While a phone's keyboard is open, header and row make room.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-kb", !!kb.h);
  }, [kb.h]);
  const style = { "--stage-h": kb.h ? `${kb.h}px` : undefined, "--stage-top": kb.h ? `${kb.top}px` : undefined } as React.CSSProperties;
  const first = shown === "desk" && scene === "work" && !compact ? FIRST[`../site/media/window-start-${appearance}.webp`] : undefined;
  const screen = (
    <div className="stage-screen" data-live={live} aria-busy={!live}>
      <div className="stage-poster" aria-hidden="true" style={first ? { backgroundImage: `url(${first})` } : undefined} />
      {!live && (
        <p className="stage-starting" role="status">
          Starting the app…
        </p>
      )}
      {world && sized && (
        <iframe ref={frame} key={shown} onLoad={onLoad} title={shown === "desk" ? "NeuralAgent desktop demo" : "NeuralAgent phone demo"} aria-describedby="stage-hint" src={src} style={{ colorScheme: appearance }} allow="clipboard-write" />
      )}
    </div>
  );
  const device = { "--w": size.w, "--h": size.h, "--s": size.s } as React.CSSProperties;

  // The row lies on the sky, which is dark at every hour: its controls are the library's dark ones in both looks.
  return (
    <FluidApp accent="var(--fg-system-blue)" theme="dark" toaster={false}>
      <div className="stage" data-full={size.full} style={style}>
        <div ref={probe} className="stage-probe" aria-hidden="true" />
        <div className="stage-row">
          <p className="stage-note">{NOTE}</p>
          {world && shown === "phone" && !compact && <HostStrip world={world} />}
          <div className="stage-tools">
            {!compact && (
              <SegmentedControl
                size="sm"
                aria-label="Device"
                options={[
                  { value: "desk", label: "Computer" },
                  { value: "phone", label: "Phone" },
                ]}
                value={shown}
                onValueChange={(v: string) => setView(v as DemoView)}
              />
            )}
            <Select className="stage-scene" size="sm" aria-label="Scene" options={scenes} value={scene} onValueChange={(v) => play(v)} />
            {menu}
          </div>
        </div>
        <main className="stage-well" ref={wellRef}>
          <div className="stage-device" data-view={shown} style={device}>
            {size.full ? (
              screen
            ) : shown === "phone" ? (
              <Phone ink={appearance === "dark" ? "white" : "black"}>{screen}</Phone>
            ) : (
              <div className="slab stage-slab">
                <div className="stage-back" dangerouslySetInnerHTML={{ __html: GLASS }} />
                <Window>{screen}</Window>
              </div>
            )}
          </div>
          <p id="stage-hint" className="stage-sr">
            {HINT}
          </p>
        </main>
      </div>
    </FluidApp>
  );
}

export function bootStage(q: URLSearchParams): void {
  // The launch screen belongs to the app inside the frame; the stage is ready at once.
  document.getElementById("na-launch")?.remove();
  createRoot(document.getElementById("root")!).render(<Stage q={q} />);
}
