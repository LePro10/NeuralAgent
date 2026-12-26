// A demo frame: the real NeuralAgent app (desktop layout at >= 900 px, phone layout below) running
// against the fake daemon of a world. Loaded as /demo/?embed=1&view=desk|phone in an iframe (or on
// its own). Exposes `window.__naDemoFrame` (see api.ts).
import { App, DaemonProvider, DesignRoot, useUi, type Platform } from "@neuralagent/app";
import { DaemonClient } from "@neuralagent/protocol";
import { detectPlatform, setAiLight } from "@neuralagent/ui";
import { AI_LIGHT_DEFAULT, AI_LIGHT_OFF } from "@neuralagent/ui/lib/design.ts";
import { createRoot } from "react-dom/client";
import { act } from "./acts.ts";
import { DEMO_VERSION, DESKTOP_PAGE, loadWorld, parseLook, parseScene, parseView, phoneHash, sceneChat, sceneRoute, type DemoFrame, type DemoLook, type DemoRoute, type DemoView, type DemoWorld } from "./api.ts";
// Not part of the app's public exports: the demo steers the router and the theme directly.
import { parseHash, phoneRouter } from "../../../../packages/app/src/lib/phoneRoute";
import { requestSettingsSection } from "../../../../packages/app/src/lib/settingsRoute";
import { useChanges } from "../../../../packages/app/src/lib/store";
import { useTheme } from "../../../../packages/app/src/lib/theme";

/** The shared world of the page that hosts this frame (same origin), if it made one. */
function hostWorld(): DemoWorld | undefined {
  try {
    return window.parent !== window ? window.parent.__naDemo : undefined;
  } catch {
    return undefined; // a cross-origin parent: this frame makes its own world
  }
}

function applyLook(look: DemoLook, world?: DemoWorld) {
  if (look.appearance) world?.setAppearance(look.appearance);
  const t = useTheme.getState();
  if (look.appearance) t.setAppearance(look.appearance);
  if (look.scheme) t.setScheme(look.scheme);
  if (look.accent !== undefined) t.setAccent(look.accent);
  if (look.edge) setAiLight(look.edge === "off" ? AI_LIGHT_OFF : { ...AI_LIGHT_DEFAULT, window: look.edge });
}

/**
 * A frame inside another page never takes the keyboard on its own. The app focuses its composer and
 * terminal as soon as they mount; inside a landing page that would scroll the page to the demo and
 * trap Tab and the arrow keys in it. The first real touch, click or key press lets focus through.
 */
function holdFocus(): void {
  if (window.parent === window) return;
  const protos = [HTMLElement.prototype, SVGElement.prototype];
  const original = protos.map((p) => p.focus);
  protos.forEach((p) => {
    p.focus = function () {};
  });
  const release = (e: Event) => {
    if (!e.isTrusted) return; // a scene's own press (acts.ts) is not the visitor's
    protos.forEach((p, i) => {
      p.focus = original[i]!;
    });
    for (const t of ["pointerdown", "keydown", "touchstart"]) window.removeEventListener(t, release, true);
  };
  for (const t of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(t, release, { capture: true, passive: true });
}

/**
 * The terminals of the app draw with xterm's WebGL renderer: a context and a glyph atlas per pane, which is
 * 30 to 250 ms of main-thread work in one frame whenever a scene brings new panes (and a context budget the
 * browsers cap). Without a WebGL 2 context xterm falls back to its DOM renderer, which looks the same at
 * these sizes and starts for free. Only xterm asks for "webgl2": the Neural orb keeps its own "webgl" one.
 */
function lightTerminals(): void {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    if (type === "webgl2") return null;
    return (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
  } as typeof get;
  // xterm's fallback is expected here, so its one line about it does not belong in a visitor's console.
  const warn = console.warn;
  console.warn = (...a: unknown[]) => {
    if (typeof a[0] === "string" && a[0].startsWith("WebGL renderer unavailable")) return;
    warn.apply(console, a);
  };
}

/**
 * The app makes its alert sounds with Web Audio and opens the device at the first press, which takes the browser 100 to 200 ms.
 * A demo inside a page is silent: without the constructor the app plays nothing (lib/alerts.ts) and the press costs nothing.
 */
function silence(): void {
  if (window.parent !== window) (window as { AudioContext?: unknown }).AudioContext = undefined;
}

/**
 * `ground=clear`: the window of the /demo/ page stands in glass. As in the installed app on a Mac, what lies between its panels is
 * not painted; the page around the frame shows the landscape there (stage.tsx). Every panel keeps its own paper.
 */
function clearGround(): void {
  const s = document.createElement("style");
  s.textContent = `html, body, #root, #root > div, .fg-app, .na-desk, .na-window { background: transparent !important } .na-wallpaper, .fg-app::before, .fg-app::after { display: none !important }
    .fg-shell__sidebar-panel { background: color-mix(in srgb, var(--na-paper) 70%, transparent) !important }`;
  document.head.append(s);
}

export async function bootFrame(q: URLSearchParams): Promise<void> {
  // The page's own place, header and their styles belong to the stage: in the frame there is only the app.
  document.querySelectorAll('#site, #glass, link[rel="stylesheet"][href*="/place"]').forEach((e) => e.remove());
  if (q.get("ground") === "clear") clearGround();
  holdFocus();
  silence();
  lightTerminals();
  const view: DemoView = parseView(q.get("view"));
  const scene = parseScene(q.get("scene")) ?? "grid";
  const seed = q.get("seed");
  const look = parseLook(q);
  const root = document.documentElement;
  root.dataset.demoView = view;
  if (view === "phone") root.dataset.os = "ios";
  else root.dataset.os ??= detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));
  let frameWorld: DemoWorld | undefined;
  let client: DaemonClient | undefined;

  // The control surface exists before the world does, so a parent never races it.
  const resolveId = (kind: "agent" | "project", name: string) => frameWorld?.resolve(`${kind}.${name}`) ?? frameWorld?.resolve(name) ?? name;
  const navigate = (to: DemoRoute) => {
    void ready.then(() => go(to));
  };
  const go = (to: DemoRoute) => {
    if (!frameWorld) return;
    if (view === "phone") {
      const nav = parseHash(phoneHash(to, resolveId));
      if (nav) phoneRouter().go(nav);
      return;
    }
    const ui = useUi.getState();
    useChanges.getState().close();
    if (typeof to === "string") {
      if (to === "projects") ui.setWorkspace(client?.state?.workspaces[0]?.id ?? null);
      else ui.setWorkspace(DESKTOP_PAGE[to] ?? null);
    } else if ("project" in to) {
      ui.setWorkspace(resolveId("project", to.project));
    } else if ("agent" in to) {
      const sid = resolveId("agent", to.agent);
      const ws = client?.state?.sessions[sid]?.workspace_id;
      if (ws) ui.setWorkspace(ws);
      frameWorld.focus(sid);
    } else if ("settings" in to) {
      ui.setWorkspace(DESKTOP_PAGE.settings!);
      requestSettingsSection(to.settings);
    } else {
      // Desktop: the project, with its changes (files, git, diff) open over it.
      const ws = resolveId("project", to.files);
      ui.setWorkspace(ws);
      useChanges.getState().show(ws);
    }
  };

  const api = {
    view,
    ready,
    navigate,
    act: (a) =>
      ready.then(() => {
        if (typeof a === "object" && !document.querySelector('[role="dialog"]')) useChanges.getState().show(resolveId("project", frameWorld?.resolve("project.jetty-house") ? "jetty-house" : "billing-api"));
        return act(a);
      }),
    setLook: (look: DemoLook) => applyLook(look, frameWorld),
    get world() {
      return frameWorld!;
    },
  } satisfies DemoFrame;
  window.__naDemoFrame = api;

  const world = hostWorld() ?? (window.__naDemo ??= await loadWorld({ scene, preview: q.get("preview") ?? `${location.origin}/demo/house/index.html`, appearance: look.appearance, hold: q.get("hold") === "1", split: Number(q.get("split")) / 100 || undefined, ...(seed ? { seed: /^\d+$/.test(seed) ? Number(seed) : seed } : {}) }));
  frameWorld = world;

  // The story's website (public/demo/house) in the browser pane: it turns to night when "Add dark mode" is done.
  const night = () => {
    const s = client?.state?.sessions[world.resolve("codex-house") ?? ""];
    for (const f of document.querySelectorAll<HTMLIFrameElement>(".na-browser iframe")) f.contentWindow?.postMessage({ house: s?.status === "done" ? "night" : "day" }, "*");
  };
  window.addEventListener("message", (e) => (e.data as { house?: string } | null)?.house === "ready" && night());
  world.on((s) => (s.type === "agent-status" || s.type === "scene-ready") && setTimeout(night, 60));

  // Where this scene starts the layout. The phone router reads its first page from the URL hash, which
  // is fine for the tab roots and one agent, but pages like Files read the daemon state while
  // it is still empty and loop; those are opened with the router once the first state is in.
  const start = sceneRoute(scene, view);
  const early = view === "phone" && (typeof start === "string" ? ["agents", "neural", "projects", "settings"].includes(start) : "agent" in start);
  if (early && !location.hash) history.replaceState(null, "", phoneHash(start, resolveId));

  // Desktop: Claude panes as chat where the scene shows a card (`chat=1|0` in the URL decides otherwise).
  const chatParam = q.get("chat");
  const setChat = (sc: typeof scene) => useUi.getState().setClaudeView(chatParam ? chatParam === "1" : sceneChat(sc));
  if (view === "desk") setChat(scene);

  client = new DaemonClient(() => world.connect(view), { kind: view === "desk" ? "desktop" : "web", name: view === "desk" ? "MacBook Air" : "iPhone" });
  const c = client;
  // First state from the daemon: the launch screen lifts, the frame is ready.
  const off = c.subscribe(() => {
    if (!c.state) return;
    off();
    if (view === "desk" || !early) go(start);
    resolveReady();
  });
  if (c.state) resolveReady();

  // `world.play(scene)` moves this frame too: the new snapshot arrives, then the scene's start page opens.
  world.on((sig) => {
    if (sig.type !== "scene-ready") return;
    if (view === "desk") setChat(sig.scene);
    const again = () => go(sceneRoute(sig.scene, view));
    if (c.state) again();
    else void ready.then(again);
  });

  const traffic = view === "desk" && q.get("traffic") !== "0";
  // Settings > Updates / About read the version from the platform. The demo is always "current":
  // there is nothing to install, and it says so instead of printing an empty "Version".
  const notes = async () => [
    {
      version: DEMO_VERSION,
      date: null,
      summary: "The version this demo plays.",
      groups: [{ title: "In this demo", items: ["Everything runs in your browser. Nothing is installed, saved or sent anywhere."] }],
    },
  ];
  const update: Pick<Platform, "updates" | "webUpdate"> =
    view === "desk"
      ? {
          updates: {
            versions: async () => ({ app: DEMO_VERSION, service: DEMO_VERSION }),
            check: () => new Promise((r) => setTimeout(() => r(null), 700)),
            install: async () => {},
            onProgress: () => () => {},
            changelog: notes,
          },
        }
      : { webUpdate: { current: { version: DEMO_VERSION, build: "demo" }, deployed: async () => ({ version: DEMO_VERSION, build: "demo" }), changelog: notes, reload: () => {} } };
  const platform: Platform = {
    ...update,
    kind: view === "desk" ? "desktop" : "web",
    clientName: view === "desk" ? "MacBook Air" : "iPhone",
    connect: () => world.connect(view),
    openExternal: (url) => void window.open(url, "_blank"),
    focused: () => document.hasFocus(),
    trafficLights: traffic,
  };

  // xterm measures its glyphs once, when a terminal opens: the font has to be there.
  await Promise.all(["400", "700"].map((w) => document.fonts.load(`${w} 13px "IBM Plex Mono"`))).catch(() => {});
  createRoot(document.getElementById("root")!).render(
    <DaemonProvider client={c} platform={platform}>
      <DesignRoot>
        <App />
      </DesignRoot>
    </DaemonProvider>,
  );

  // The look is applied after the app has read the (seeded) theme store.
  applyLook(look, world);
  window.addEventListener("pagehide", () => c.close());
}
