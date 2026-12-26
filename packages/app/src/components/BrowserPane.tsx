// A page next to the agents, usually the dev server of the app an agent is building: the address row
// of Fluid Goo's BrowserFrame, and the page in a sandboxed frame of our own under it. The page can
// run scripts and use its own origin, but cannot navigate the NeuralAgent window.
//
// The frame stays one and the same element as long as the pane lives: another size, a split, a
// divider never load the page again. What happens in it the app hears from the page's own side
// (lib/previewBridge.ts): where it is, a press in it (the pane takes the focus), and the app's
// shortcuts, which work wherever the last click was. A server of this computer is asked whether it
// runs before the page is loaded: if not, the pane says so and loads the page once it does.
//
// In a pane the address row is the pane's header (workspace/paneChrome.ts): one row, Safari's,
// with the pane's controls at its end; drag the pane by its empty space, double-click to zoom.
import { ArrowClockwiseIcon, ArrowUpForwardSquareIcon, BrowserFrame, Button, CopyIcon, MacwindowIcon, RotateRightIcon, devicePresets, type DeviceId, type MenuEntry } from "fluid-goo";
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { copyWithToast } from "../lib/clipboard";
import { keysTaken } from "../lib/keyboard";
import { answers, hostOf, isLocal, pageSays, wayFrom, went, type Way } from "../lib/previewBridge";
import { usePlatform } from "../lib/store";
import { useOnScreen } from "./workspace/onScreen";
import type { PaneChrome } from "./workspace/paneChrome";

const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads";
const onToolbar = (e: { target: EventTarget }) => !!(e.target as Element).closest?.(".fg-browser__toolbar");
/** The frames in this window speak (the desktop app: src-tauri/src/preview.js). */
const speaks = () => (window as { __NA_PREVIEW__?: boolean }).__NA_PREVIEW__ === true;

/** How often a server that is not there is asked again, and how long a page of somewhere else may take. */
const ASK_MS = 1200;
const PATIENCE_MS = 20_000;
/** A frame that has loaded has said so by then; one that has not shows a page that may not stand in a frame. */
const SAID_MS = 600;

type State = "loading" | "ready" | "error" | "offline";
type Trouble = "none" | "silent" | "refused" | "address";
type Size = "fill" | Exclude<DeviceId, "responsive">;
const SIZES: Size[] = ["fill", "iphone", "ipad", "laptop", "desktop"];

export function BrowserPane({ url, onNavigate, onFocus, keys = false, chrome }: {
  url: string;
  onNavigate: (url: string) => void;
  onFocus: () => void;
  /** This pane has the keyboard. */
  keys?: boolean;
  chrome?: PaneChrome;
}) {
  const platform = usePlatform();
  const elsewhere = platform.kind !== "desktop" && isLocal(url);
  const onScreen = useOnScreen();
  /** What the frame was told to load, and which telling it was. */
  const [told, setTold] = useState({ url, n: 0 });
  /** Where the page is: a click in it leads on without anybody being told. */
  const [way, setWay] = useState<Way>(() => wayFrom(url));
  const at = way.list[way.at]!;
  const [state, setState] = useState<State>("loading");
  const [trouble, setTrouble] = useState<Trouble>("none");
  /** The frame is in the page (a server of this computer has answered). */
  const [there, setThere] = useState(false);
  const [size, setSize] = useState<Size>("fill");
  const [turned, setTurned] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const said = useRef(false);
  const now = useRef({ at, onNavigate, onFocus });
  now.current = { at, onNavigate, onFocus };

  const load = (next: string) => {
    said.current = false;
    setTrouble("none");
    setState("loading");
    setTold((t) => ({ url: next, n: t.n + 1 }));
  };
  const go = (next: string) => {
    setWay((w) => went(w, next, "push"));
    if (/^https?:\/\//.test(next)) load(next);
    else {
      setTrouble("address");
      setState("error");
    }
  };

  // Another page from outside (an agent's "Open localhost:5173"); the page's own way comes back here as well.
  const known = useRef(url);
  useEffect(() => {
    if (url === known.current) return;
    known.current = url;
    if (url !== now.current.at) go(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  useEffect(() => {
    if (at === known.current || !/^https?:\/\//.test(at)) return;
    known.current = at;
    now.current.onNavigate(at);
  }, [at]);

  // Is anybody there? Asked before each load, and again and again while nobody is.
  const asking = !elsewhere && isLocal(told.url) && (state === "offline" ? onScreen : true);
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    if (elsewhere) return;
    if (!asking) return void (isLocal(told.url) || setThere(true));
    if (state === "ready" || state === "error") return;
    const stop = new AbortController();
    const timer = setTimeout(
      () =>
        void answers(told.url, stop.signal).then((yes) => {
          if (stop.signal.aborted) return;
          setThere(yes);
          setState(yes ? "loading" : "offline");
          if (!yes) setAsk((n) => n + 1);
        }),
      state === "offline" ? ASK_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
    // `state` only says how long to wait; a change of it alone is not a reason to ask.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [told, ask, asking, elsewhere]);

  // A page of somewhere else that never comes.
  useEffect(() => {
    if (state !== "loading" || !there) return;
    const t = setTimeout(() => {
      setTrouble("silent");
      setState("error");
    }, PATIENCE_MS);
    return () => clearTimeout(t);
  }, [state, there, told]);

  const loaded = () => {
    setState((s) => (s === "loading" ? "ready" : s));
    if (!speaks() || said.current) return;
    // Loaded, and not a word from it: the browser shows its own empty page in place of this one.
    const mine = frame.current;
    setTimeout(() => {
      if (said.current || !mine || frame.current !== mine) return;
      setTrouble("refused");
      setState("error");
    }, SAID_MS);
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const m = pageSays(e.data);
      if (!m) return;
      said.current = true;
      if ("url" in m) setWay((w) => went(w, m.url, m.how));
      else if ("loaded" in m) {
        // In place of a page that refuses to stand in a frame WebKit shows an empty one: nobody's, with that address.
        if (m.empty && e.origin === "null") {
          setTrouble("refused");
          setState("error");
        } else setState((s) => (s === "loading" ? "ready" : s));
      }
      else if ("press" in m) now.current.onFocus();
      // Only while the keyboard is in it: a page cannot press keys on its own.
      else if (document.activeElement === frame.current) frame.current.dispatchEvent(new KeyboardEvent("keydown", { ...m.key, bubbles: true, cancelable: true }));
    };
    // Without the script in the page, a click into it still shows: the window lets go of the keyboard.
    const onBlur = () => requestAnimationFrame(() => frame.current && document.activeElement === frame.current && now.current.onFocus());
    window.addEventListener("message", onMessage);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // The pane was chosen from the keyboard: the page gets the keys, not the field that had them before.
  useEffect(() => {
    if (!keys || keysTaken() || box.current?.contains(document.activeElement)) return;
    (frame.current ?? box.current)?.focus({ preventScroll: true });
  }, [keys, there]);

  const tell = (what: "back" | "forward" | "reload") => {
    if (!said.current) return false;
    frame.current?.contentWindow?.postMessage({ naPreview: 1, go: what }, "*");
    return true;
  };
  const step = (by: 1 | -1) => {
    // In the page itself, so what it had is there again; one that does not speak is loaded there.
    if (state === "ready" && tell(by < 0 ? "back" : "forward")) return;
    const next = way.list[way.at + by];
    if (!next) return;
    setWay((w) => ({ ...w, at: w.at + by }));
    load(next);
  };
  const reload = () => {
    if (state === "ready" && !isLocal(at) && tell("reload")) return setState("loading");
    // (Of this computer: it may have been stopped since, so it is asked again.)
    load(at);
  };

  const more: MenuEntry[] = [
    { label: "Reload", icon: <ArrowClockwiseIcon />, onSelect: reload },
    { label: "Copy address", icon: <CopyIcon />, onSelect: () => void copyWithToast(at, platform) },
    {
      label: "Size",
      icon: <MacwindowIcon />,
      children: SIZES.map((s) => {
        const Icon = s === "fill" ? MacwindowIcon : devicePresets[s].icon;
        return { label: s === "fill" ? "Fill the pane" : devicePresets[s].label, icon: <Icon />, checked: s === size, radio: true, onSelect: () => setSize(s) };
      }),
    },
    ...(size === "iphone" || size === "ipad" ? [{ label: "Turn", icon: <RotateRightIcon />, onSelect: () => setTurned(!turned) }] : []),
  ];

  const shown: State = elsewhere ? "offline" : state;
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="na-browser"
      data-in-pane={chrome ? "" : undefined}
      onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
        onFocus();
        if (chrome && onToolbar(e)) chrome.onMouseDown(e);
      }}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => chrome && onToolbar(e) && chrome.onPointerDown(e)}
      onDoubleClick={(e: MouseEvent<HTMLDivElement>) => chrome && onToolbar(e) && chrome.onDoubleClick(e)}
      onClickCapture={(e) => {
        // fluid-goo gap: BrowserFrame's "open" button has no callback; it would open a tab inside
        // the app's window, so its click goes to the platform (the system browser) instead.
        const open = (e.target as Element).closest?.(".fg-browser__open");
        if (!open) return;
        e.preventDefault();
        e.stopPropagation();
        platform.openExternal(at);
      }}
    >
      <BrowserFrame
        url={at}
        title="Preview"
        // (There always is one; its host stands there already.)
        addressPlaceholder=""
        state={shown}
        onNavigate={go}
        onReload={reload}
        onRetry={reload}
        onStop={() => {
          setTrouble("silent");
          setState(said.current ? "ready" : "error");
        }}
        canGoBack={way.at > 0}
        canGoForward={way.at < way.list.length - 1}
        onBack={() => step(-1)}
        onForward={() => step(1)}
        openLabel="Open in browser"
        offlineTitle={elsewhere ? "Preview runs on the computer" : `Nothing runs at ${hostOf(at)}`}
        offlineMessage={elsewhere ? "Open it there; showing it on this device comes with remote previews." : "Start the dev server, or ask an agent to. The page comes up here by itself."}
        errorTitle={trouble === "refused" ? `${hostOf(at)} cannot be shown here` : trouble === "address" ? "That is not an address" : `${hostOf(at)} does not answer`}
        error={
          trouble === "refused" ? (
            <>
              It does not let itself be shown inside another window.{" "}
              <Button variant="plain" size="sm" leadingIcon={<ArrowUpForwardSquareIcon />} onClick={() => platform.openExternal(at)}>
                Open in browser
              </Button>
            </>
          ) : undefined
        }
        // fluid-goo gap: choosing a device there moves the iframe to another parent, and the page loads
        // anew. The sizes are ours (the "…" menu), on a frame that stays where it is.
        devicePicker={false}
        moreItems={more}
        toolbarExtra={chrome?.tools}
        className="na-browser__frame"
      >
        <Stage size={size} turned={turned}>
          {there && !elsewhere && (
            <iframe key={told.n} ref={frame} className="na-browser__page" src={told.url} title={hostOf(told.url)} sandbox={SANDBOX} onLoad={loaded} />
          )}
        </Stage>
      </BrowserFrame>
    </div>
  );
}

/** The page's screen: the pane itself, or one of a device's size, made smaller where it does not fit. */
function Stage({ size, turned, children }: { size: Size; turned: boolean; children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stage.current!;
    const ro = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  let style: CSSProperties | undefined;
  if (size !== "fill") {
    const d = devicePresets[size];
    const flip = turned && (size === "iphone" || size === "ipad");
    const [w, h] = flip ? [d.height, d.width] : [d.width, d.height];
    const scale = Math.min(1, (room.w - 32) / w, (room.h - 32) / h);
    style = { width: w, height: h, borderRadius: d.radius, transform: `translate(-50%, -50%) scale(${Math.max(0.1, scale)})` };
  }
  return (
    <div ref={stage} className="na-browser__stage" data-size={size}>
      <div className="na-browser__screen" style={style}>
        {children}
      </div>
    </div>
  );
}
