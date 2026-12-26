/**
 * One xterm.js view of a daemon session. The daemon holds the real terminal; this view attaches
 * (snapshot + live bytes), sends keystrokes, and reports its size so the PTY matches the pane.
 */
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { Terminal, type ITheme } from "@xterm/xterm";
import { FLUID, cn, haptic, toast, useFluidPrefs } from "@neuralagent/ui";
import { ClipboardIcon, CopyIcon, DocTextIcon, SquareDashedIcon, useContextMenu, type MenuEntry } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { clearCells } from "../lib/clearCells";
import { copyFromProgram, copyWithToast, readClipboardText } from "../lib/clipboard";
import { parseOsc52 } from "../lib/osc52";
import { keysTaken } from "../lib/keyboard";
import { useClient, useDaemon, usePlatform } from "../lib/store";
import { terminalText, type TerminalText } from "../lib/termtext";
import { THEME_EVENT } from "../lib/theme";
import { filesOf, isImage, pastedImages, pathToken, uploadFile } from "./claude/files";
import { onShowTerminalText, TerminalTextSheet } from "./TerminalText";

const FONT = '"IBM Plex Mono", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace';

/** Fluid Goo's terminal palette (`--fg-terminal-*`, ANSI 0–15). The tokens are `light-dark()` /
 * `var()` expressions, so each is resolved to a plain colour through a probe element. */
const FLUID_ANSI = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white", "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite"] as const;
/** A colour at alpha 0: the pane's glass shows through, and inverse text, which xterm writes in the
 * background's colour, still gets the page's. (xterm parses no keywords: "transparent" is black.) */
const clear = (color: string) => `rgba(${(color.match(/^rgba?\(([^)]*)/)?.[1] ?? "").split(/[\s,/]+/).slice(0, 3).join(", ") || "0, 0, 0"}, 0)`; // token-ok (no colour)

function fluidTheme(glass = false): ITheme {
  // The tokens are scoped to Fluid Goo's terminal surface.
  const scope = document.createElement("div");
  scope.className = "fg-terminal";
  scope.style.display = "none";
  const probe = scope.appendChild(document.createElement("span"));
  document.body.appendChild(scope);
  const v = (name: string) => {
    probe.style.color = `var(--fg-terminal-${name})`;
    return getComputedStyle(probe).color;
  };
  // In a pane the terminal draws no background of its own: the pane's glass shows through.
  const out: ITheme = { background: glass ? clear(v("bg")) : v("bg"), foreground: v("fg"), cursor: v("cursor"), cursorAccent: v("bg"), selectionBackground: v("selection"), selectionInactiveBackground: v("selection-inactive") };
  FLUID_ANSI.forEach((key, i) => (out[key] = v(String(i))));
  scope.remove();
  return out;
}

/** Fluid: the terminal's page is Fluid Goo's terminal surface (`fg-terminal`, which also scopes the
 * `--fg-terminal-*` tokens) with its inset. The right and bottom half inset keep xterm's scrollbar
 * off the pane's rim and out of its rounded bottom corner. */
const FLUID_FRAME = {
  paddingTop: "calc(var(--fg-terminal-inset) / 2)",
  // Its first column stands under the symbol in the pane's header.
  paddingLeft: "var(--na-term-start, var(--fg-terminal-inset))",
  paddingRight: "calc(var(--fg-terminal-inset) / 2)",
  paddingBottom: "calc(var(--fg-terminal-inset) / 2)",
} as const;

function theme(glass = false): ITheme {
  if (FLUID) return fluidTheme(glass);
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(`--color-term-${name}`).trim();
  return {
    background: v("bg"),
    foreground: v("fg"),
    cursor: v("cursor"),
    cursorAccent: v("bg"),
    selectionBackground: v("selection"),
    black: v("black"),
    red: v("red"),
    green: v("green"),
    yellow: v("yellow"),
    blue: v("blue"),
    magenta: v("magenta"),
    cyan: v("cyan"),
    white: v("white"),
    brightBlack: v("bright-black"),
    brightRed: v("bright-red"),
    brightGreen: v("bright-green"),
    brightYellow: v("bright-yellow"),
    brightBlue: v("bright-blue"),
    brightMagenta: v("bright-magenta"),
    brightCyan: v("bright-cyan"),
    brightWhite: v("bright-white"),
  };
}

let fontReady: Promise<unknown> | null = null;
const loadFont = () => (fontReady ??= Promise.all([document.fonts.load(`13px "IBM Plex Mono"`), document.fonts.load(`bold 13px "IBM Plex Mono"`)]).catch(() => {}));

const isMac = () => navigator.platform.startsWith("Mac");

/**
 * Copy keys: ⌘C on macOS; elsewhere Ctrl+Shift+C, and Ctrl+C while text is selected (as in
 * Windows Terminal; without a selection Ctrl+C still interrupts the process).
 */
function copyKey(e: KeyboardEvent, selected: boolean): boolean {
  if (e.type !== "keydown" || e.code !== "KeyC" || e.altKey) return false;
  if (isMac()) return e.metaKey && !e.ctrlKey && !e.shiftKey;
  return e.ctrlKey && !e.metaKey && (e.shiftKey || selected);
}

/** Touch hold that opens the text sheet on phones (xterm's own selection needs a mouse). */
const HOLD_MS = 450;

/** App shortcuts that must not reach the terminal. */
export function isAppShortcut(e: KeyboardEvent): boolean {
  const mod = isMac() ? e.metaKey : e.ctrlKey && e.shiftKey;
  if (!mod) return false;
  return /^(Digit[0-9]|KeyT|KeyW|KeyD|KeyN|KeyK|KeyB|KeyJ|Enter|BracketLeft|BracketRight|Comma|Backslash)$/.test(e.code);
}

/** `touch`: phones type through the pane's input line; the terminal only shows output. `glass`: in a
 * desktop pane, without a background of its own (the pane's glass fill shows through). `onReady`:
 * once, when its first screen is painted (font and the computer's snapshot both here). */
export function TerminalView({ sid, focused, startedAt, webgl, touch, glass = false, onFocus, onReady }: { sid: string; focused: boolean; startedAt: number; webgl: boolean; touch?: boolean; glass?: boolean; onFocus: () => void; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const client = useClient();
  const platform = usePlatform();
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  // The shared PTY's size as the daemon reports it (another client may have set it).
  const ptyCols = useDaemon((c) => c.state?.sessions[sid]?.cols ?? 0);
  const ptyRows = useDaemon((c) => c.state?.sessions[sid]?.rows ?? 0);
  const adoptRef = useRef<(cols: number, rows: number) => void>(() => {});
  const [selected, setSelected] = useState(false);
  // What the program last copied itself (OSC 52, e.g. Claude Code's own mouse selection): xterm has
  // no selection then, but ⌘C and the menu's Copy should still work. Cleared by typing or a click.
  const programCopy = useRef("");
  const [hasProgramCopy, setHasProgramCopy] = useState(false);
  const [mouseMode, setMouseMode] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [text, setText] = useState<TerminalText | null>(null);
  // Snapshot of the buffer when the sheet opens (live output would move the selection).
  const openText = () => {
    const t = term.current;
    if (!t) return;
    setText(terminalText(t.buffer.active));
    setTextOpen(true);
  };
  const openTextRef = useRef(openText);
  openTextRef.current = openText;
  // Fluid: the cursor is the accent colour; follow a change of it.
  const fluidAccent = useFluidPrefs().accent;
  useEffect(() => {
    if (FLUID && term.current) term.current.options.theme = theme(glass);
  }, [fluidAccent, glass]);

  useEffect(() => {
    const el = host.current!;
    let disposed = false;
    const t = new Terminal({
      fontFamily: FONT,
      fontSize: 13,
      lineHeight: 1.15,
      cursorBlink: true,
      allowProposedApi: true,
      scrollback: 5000,
      theme: theme(glass),
      allowTransparency: FLUID && glass,
      macOptionIsMeta: false, // Option types @, € … on many keyboard layouts
      macOptionClickForcesSelection: true,
      rightClickSelectsWord: true,
      drawBoldTextInBrightColors: false,
      // A program may put its default words on a colour of its own: still to be read.
      minimumContrastRatio: 3,
    });
    term.current = t;
    // Fluid: `data-fg-theme` follows the appearance one microtask later, and the stylesheet loads
    // after start, so read the palette on the next frame and again once the styles are in.
    const retheme = () => (FLUID ? requestAnimationFrame(() => !disposed && (t.options.theme = theme(glass))) : (t.options.theme = theme()));
    window.addEventListener(THEME_EVENT, retheme);
    const fit = new FitAddon();
    t.loadAddon(fit);
    const uni = new Unicode11Addon();
    t.loadAddon(uni);
    t.unicode.activeVersion = "11";
    t.loadAddon(new WebLinksAddon((_e, uri) => platform.openExternal(uri)));

    const forgetProgramCopy = () => {
      if (!programCopy.current) return;
      programCopy.current = "";
      setHasProgramCopy(false);
    };
    // Escape closes a dialog, the keyboard comes back here within that key's keydown, and WebKit sends its
    // keypress to whoever has it then: the shell got an ESC that ate the next letter. Only a key that went
    // down in the terminal is typed into it.
    let downHere = false;
    t.attachCustomKeyEventHandler((e) => {
      const here = downHere;
      downHere = false;
      if (e.type === "keypress") return here;
      const mine = ownKey(e);
      if (e.type === "keydown") downHere = mine;
      return mine;
    });
    const ownKey = (e: KeyboardEvent): boolean => {
      if (isAppShortcut(e)) return false;
      if (copyKey(e, t.hasSelection())) {
        e.preventDefault();
        const sel = t.getSelection() || programCopy.current;
        if (sel) {
          void copyWithToast(sel, platform);
          // Ctrl+C copied: the next one interrupts again.
          if (!isMac() && !e.shiftKey) t.clearSelection();
        }
        return false;
      }
      if (e.type === "keydown" && !["Meta", "Control", "Shift", "Alt"].includes(e.key)) forgetProgramCopy();
      // Ctrl+V and Ctrl+Shift+V paste from this device's clipboard (text, or a screenshot as an
      // uploaded image path), as in Windows Terminal. xterm would send ^V, and a CLI that reads the
      // clipboard on ^V (Claude Code) reads the host's clipboard, not the one of a remote browser.
      if (!isMac() && e.type === "keydown" && e.code === "KeyV" && e.ctrlKey && !e.metaKey && !e.altKey) return false;
      // Shift+Enter = newline inside the prompt (agents read ESC CR as "insert newline").
      if (e.type === "keydown" && e.key === "Enter" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        client.write(sid, "\x1b\r");
        return false;
      }
      return true;
    };
    t.onData((d) => client.write(sid, d));
    t.onBinary((d) => client.write(sid, d));
    t.onSelectionChange(() => setSelected(t.hasSelection()));
    // Programs that track the mouse select and copy themselves (OSC 52). Only the pane in front of
    // the user copies: other clients attached to the same session (phone, second window) and the
    // snapshot replay on attach stay out of the clipboard.
    let replaying = false;
    const osc52 = t.parser.registerOscHandler(52, (data) => {
      const text = parseOsc52(data);
      if (!text || replaying || !focusedRef.current || !document.hasFocus()) return true;
      programCopy.current = text;
      setHasProgramCopy(true);
      void copyFromProgram(text);
      return true;
    });

    // One PTY, several clients (desktop pane, phone, a second window): the client the user touched
    // last sets the size; the others show the PTY at its real size (clipped or with a margin)
    // instead of reflowing its output into their own width, and claim it back on the next input.
    let size = { cols: 0, rows: 0 };
    // Showing someone else's size (not ours) until this client is used again.
    let adopted = false;
    // xterm reflows wrapped lines on resize, but TUIs like Claude Code redraw by moving the cursor up
    // as many lines as they printed at the old width, so after a resize the view keeps half-erased
    // ghosts of the old frame. The daemon's screen does not reflow and stays clean: once resizing
    // has settled, repaint from its snapshot.
    let resync = 0;
    const repaint = () => {
      clearTimeout(resync);
      resync = window.setTimeout(() => !disposed && client.reattach(sid), 400);
    };
    // `force`: tell the daemon even if our last report is unchanged (another client, or the Claude
    // view, may have resized the shared PTY since; the client in front wins).
    const refit = (force = false) => {
      if (disposed || el.clientWidth < 20 || el.clientHeight < 20) return;
      const dims = fit.proposeDimensions();
      if (!dims || !Number.isFinite(dims.cols)) return;
      const cols = Math.max(20, dims.cols);
      const rows = Math.max(4, dims.rows);
      if (!force && cols === size.cols && rows === size.rows) return;
      const moved = adopted || (size.cols !== 0 && (cols !== size.cols || rows !== size.rows));
      if (cols !== t.cols || rows !== t.rows) t.resize(cols, rows);
      size = { cols, rows };
      adopted = false;
      client.req({ m: "term_resize", p: { sid, cols, rows } }).catch(() => {});
      if (moved) repaint();
    };
    // The daemon reports the PTY's size (own reports echo back too).
    // `fresh`: a snapshot is being drawn anyway, no repaint needed.
    const adopt = (cols: number, rows: number, fresh = false) => {
      if (disposed || !cols || !rows || size.cols === 0) return;
      const own = cols === size.cols && rows === size.rows;
      if (own && !adopted) return;
      adopted = !own;
      if (cols === t.cols && rows === t.rows) return;
      t.resize(cols, rows);
      if (!fresh) repaint();
    };
    adoptRef.current = adopt;
    // Input on this device takes the size back.
    const claim = () => adopted && refit(true);
    const onAnyInput = () => focusedRef.current && document.visibilityState === "visible" && claim();

    let detach = () => {};
    let glCanvas: HTMLCanvasElement | undefined;
    let ready = false;
    el.dataset.loading = ""; // its screen is on its way (workspace/stage.ts)
    void loadFont().then(() => {
      if (disposed) return;
      t.open(el);
      // Android keyboards garble input to xterm's hidden textarea (composition events), and a
      // keyboard popping up over the output on every tap is in the way.
      if (touch) {
        t.options.disableStdin = true;
        t.textarea?.setAttribute("inputmode", "none");
      }
      if (webgl) {
        try {
          const gl = new WebglAddon();
          gl.onContextLoss(() => gl.dispose());
          const before = new Set(el.querySelectorAll("canvas"));
          t.loadAddon(gl);
          if (glass) clearCells(gl);
          glCanvas = [...el.querySelectorAll("canvas")].find((c) => !before.has(c));
        } catch (e) {
          console.warn("WebGL renderer unavailable, using DOM renderer", e);
        }
      }
      refit(true);
      if (focusedRef.current && !keysTaken()) t.focus();
      detach = client.attach(sid, {
        reset(snapshot, cols, rows) {
          t.reset();
          // Draw the snapshot at the size it was taken at.
          adopt(cols, rows, true);
          replaying = true;
          t.write(snapshot, () => {
            replaying = false;
            if (ready) return;
            ready = true;
            delete el.dataset.loading;
            requestAnimationFrame(() => !disposed && onReadyRef.current?.());
          });
          refit();
        },
        data(bytes) {
          t.write(bytes);
        },
      });
    });

    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => refit());
    });
    ro.observe(el);
    // Coming back to the page re-claims the PTY size (another client may have set it meanwhile);
    // layout changes only report when the size really changed.
    const kick = (force = false) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => refit(force));
    };
    const reclaim = () => kick(focusedRef.current);
    const soft = () => kick();
    const onVis = () => document.visibilityState === "visible" && reclaim();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", reclaim);
    window.addEventListener("pageshow", reclaim);
    window.addEventListener("resize", soft);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", soft);
    let dpr = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    const onDpr = () => {
      dpr.removeEventListener("change", onDpr);
      dpr = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
      dpr.addEventListener("change", onDpr);
      t.clearTextureAtlas?.();
      soft();
    };
    dpr.addEventListener("change", onDpr);
    void document.fonts?.ready.then(soft);
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && soft());
    io.observe(el);

    // Images: paste or drop uploads to the host and types the path, like Claude Code's own paste.
    const sendImages = async (files: File[]) => {
      const imgs = files.filter(isImage);
      if (!imgs.length) return false;
      const paths = await Promise.all(imgs.map((f) => uploadFile(client, sid, f).catch(() => "")));
      const text = paths.filter(Boolean).map(pathToken).join(" ");
      if (text) client.write(sid, text + " ");
      return true;
    };
    const onPaste = (e: ClipboardEvent) => {
      const got = pastedImages(e, platform.readClipboardImage);
      if (!got) return;
      e.stopPropagation();
      void got.then(sendImages);
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      const files = filesOf(e.dataTransfer).filter(isImage);
      if (!files.length) return;
      e.preventDefault();
      void sendImages(files);
    };
    el.addEventListener("paste", onPaste, true);
    el.addEventListener("dragover", onDragOver);
    el.addEventListener("drop", onDrop);
    const offDrop = platform.onFileDrop?.((d) => {
      if (!focusedRef.current) return;
      const r = el.getBoundingClientRect();
      if (d.x < r.left || d.x > r.right || d.y < r.top || d.y > r.bottom) return;
      client.write(sid, d.paths.map(pathToken).join(" ") + " ");
    });
    const onFocusIn = () => onFocusRef.current();
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("pointerdown", claim, true);
    document.addEventListener("keydown", onAnyInput, true);
    document.addEventListener("pointerdown", onAnyInput, true);
    // A left click starts a new selection (the program's or xterm's): the old copy is stale.
    const onDown = (e: MouseEvent) => e.button === 0 && forgetProgramCopy();
    el.addEventListener("mousedown", onDown, true);

    // Phones: holding a finger on the output opens it as selectable text (a scroll cancels).
    let hold = 0;
    let start: { x: number; y: number } | null = null;
    const cancelHold = () => {
      window.clearTimeout(hold);
      start = null;
    };
    const onHoldDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      cancelHold();
      start = { x: e.clientX, y: e.clientY };
      hold = window.setTimeout(() => {
        start = null;
        haptic("heavy");
        openTextRef.current();
      }, HOLD_MS);
    };
    const onHoldMove = (e: PointerEvent) => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancelHold();
    };
    const noMenu = (e: Event) => e.preventDefault();
    if (touch) {
      el.addEventListener("pointerdown", onHoldDown, true);
      el.addEventListener("pointermove", onHoldMove, true);
      el.addEventListener("pointerup", cancelHold, true);
      el.addEventListener("pointercancel", cancelHold, true);
      el.addEventListener("contextmenu", noMenu, true);
    }
    const offShow = onShowTerminalText(sid, () => openTextRef.current());

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(resync);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", reclaim);
      window.removeEventListener("resize", soft);
      window.removeEventListener("pageshow", reclaim);
      vv?.removeEventListener("resize", soft);
      dpr.removeEventListener("change", onDpr);
      el.removeEventListener("paste", onPaste, true);
      el.removeEventListener("dragover", onDragOver);
      el.removeEventListener("drop", onDrop);
      offDrop?.();
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("pointerdown", claim, true);
      document.removeEventListener("keydown", onAnyInput, true);
      document.removeEventListener("pointerdown", onAnyInput, true);
      adoptRef.current = () => {};
      el.removeEventListener("mousedown", onDown, true);
      osc52.dispose();
      cancelHold();
      el.removeEventListener("pointerdown", onHoldDown, true);
      el.removeEventListener("pointermove", onHoldMove, true);
      el.removeEventListener("pointerup", cancelHold, true);
      el.removeEventListener("pointercancel", cancelHold, true);
      el.removeEventListener("contextmenu", noMenu, true);
      offShow();
      window.removeEventListener(THEME_EVENT, retheme);
      detach();
      // The WebGL addon never releases its context; browsers cap them (WebKit at a handful), so
      // navigating between workspaces would make the newest terminal lose its renderer.
      (glCanvas?.getContext("webgl2") as WebGL2RenderingContext | null | undefined)?.getExtension("WEBGL_lose_context")?.loseContext();
      t.dispose();
      term.current = null;
    };
    // Restarted process (new started_at) = new stream.
  }, [sid, startedAt, webgl, touch, glass, client, platform]);

  useEffect(() => {
    if (focused && !keysTaken()) term.current?.focus();
  }, [focused]);

  // The text is closed: the keyboard is the terminal's again (after the drawer has given it back to a button).
  const wasText = useRef(false);
  useEffect(() => {
    if (wasText.current && !textOpen && !touch) term.current?.focus();
    wasText.current = textOpen;
  }, [textOpen, touch]);

  useEffect(() => adoptRef.current(ptyCols, ptyRows), [ptyCols, ptyRows]);

  const mac = isMac();
  const canCopy = selected || hasProgramCopy;
  // Nothing selected yet: say how, since programs that use the mouse (Claude Code) take plain drags.
  const howToSelect = mouseMode ? (mac ? "⌥-drag to select" : "Shift-drag to select") : "Drag to select";
  const items: MenuEntry[] = [
    {
      label: "Copy",
      icon: <CopyIcon />,
      shortcut: canCopy ? (mac ? "⌘C" : "Ctrl+Shift+C") : howToSelect,
      disabled: !canCopy,
      onSelect: () => {
        const sel = term.current?.getSelection() || programCopy.current;
        if (sel) void copyWithToast(sel, platform);
      },
    },
    {
      label: "Paste",
      icon: <ClipboardIcon />,
      shortcut: mac ? "⌘V" : "Ctrl+V",
      onSelect: () =>
        void readClipboardText().then((s) => {
          if (s) term.current?.paste(s);
          else if (s === null) toast(`Paste with ${mac ? "⌘V" : "Ctrl+V"}: the browser keeps the clipboard from this menu`);
        }),
    },
    { label: "Select all", icon: <SquareDashedIcon />, onSelect: () => term.current?.selectAll() },
    { separator: true },
    { label: "Show as text", icon: <DocTextIcon />, onSelect: openText },
  ];
  // Right-click (desktop); phones hold to open the text sheet instead. The keyboard is the menu's while it is open.
  const menu = useContextMenu<null>({
    items,
    disabled: touch,
    longPress: false,
    "aria-label": "Terminal",
    onOpenChange: (open) => !open && term.current?.focus(),
  });

  // Padding on a wrapper: FitAddon measures the host's box.
  return (
    <div
      className={cn("h-full w-full overflow-hidden pt-1 pl-2", FLUID && "fg-terminal block rounded-none shadow-none", FLUID && glass && "bg-transparent")}
      style={FLUID ? FLUID_FRAME : undefined}
      onMouseDown={() => onFocusRef.current()}
      onContextMenuCapture={() => setMouseMode((term.current?.modes.mouseTrackingMode ?? "none") !== "none")}
    >
      {/* xterm measures its cells without letter spacing; inherited, it pushes full rows out of view. */}
      <div ref={host} className="h-full w-full" style={{ letterSpacing: 0 }} onContextMenu={menu.getTriggerProps(null).onContextMenu} />
      {menu.menu}
      <TerminalTextSheet open={textOpen} text={text} onClose={() => setTextOpen(false)} />
    </div>
  );
}
