// The running app in the story's window: an iframe of /demo/ at the app's real size, scaled to its box. It lies under the
// still of the same moment (Screen.tsx); the story takes the still away when the app shows the same thing.
//
// Until the visitor arms it (a mouse rests on it, a tap) the frame is out of the way of the keyboard and of screen readers:
// `tabIndex=-1` keeps Tab out of its document, `aria-hidden` its text, and the app may not focus itself (hook). Otherwise Tab
// and Space would stop reaching the page (WCAG 2.1.2). Not `inert`: nothing in an inert document can be hit, so the app's
// question would count as covered and take no answer until a moment after the mouse came (components/ask/look.ts).
//
// Scroll guard. The demo page sets `overscroll-behavior: none`, so a wheel turned over a live frame would trap the
// page. Rules: the iframe ignores the pointer until a mouse rests on it (touch always scrolls the page); a wheel over a
// frame the visitor has not clicked into goes to the PAGE; after a click the app owns the wheel where it can scroll
// something, and the page gets the rest. Escape or leaving the frame hands the page back.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { DemoFrame } from "../../demo/api";
import { SIZE } from "./shots";
import { waitForFrame } from "./world";

const { w: IW, h: IH } = SIZE.desk;

interface Props {
  src: string;
  title: string;
  /** The app is what one sees (no still over it): only then it can be used. */
  shown: boolean;
  /** Called once the app has its first state and has painted. */
  onReady: (frame: DemoFrame) => void;
}

/** Resolves when the app's own launch layer has left the frame (or after `timeout`): only then the poster may fade out. */
function launchGone(doc: Document | null | undefined, timeout = 3200): Promise<void> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      let gone = true;
      try {
        const el = doc?.getElementById("na-launch");
        gone = !el || el.dataset.phase === "gone";
      } catch {
        gone = true;
      }
      if (gone || performance.now() - t0 > timeout) return resolve();
      setTimeout(tick, 60);
    };
    tick();
  });
}

/** Can `el` (or an ancestor up to the document) scroll in the direction of the wheel? */
function canScroll(el: Element | null, dx: number, dy: number): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = n.ownerDocument.defaultView?.getComputedStyle(n);
    if (!cs) return false;
    if (dy && /(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 1) {
      if ((dy > 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 1) || (dy < 0 && n.scrollTop > 0)) return true;
    }
    if (dx && /(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 1) {
      if ((dx > 0 && n.scrollLeft + n.clientWidth < n.scrollWidth - 1) || (dx < 0 && n.scrollLeft > 0)) return true;
    }
  }
  return false;
}

export function LiveApp({ src, title, shown, onReady }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLIFrameElement>(null);
  const [armed, setArmed] = useState(false);
  const engaged = useRef(false);
  const lastWheel = useRef(0);
  const ready = useRef(onReady);
  ready.current = onReady;

  const release = () => {
    engaged.current = false;
    setArmed(false);
  };
  useEffect(() => {
    if (!shown) release();
  }, [shown]);

  // Scale the fixed-size iframe to its box: one custom property, no React state.
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const apply = () => b.style.setProperty("--k", String(b.clientWidth / IW));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);

  const hook = () => {
    const doc = el.current?.contentDocument;
    if (!doc) return;
    doc.addEventListener(
      "pointerdown",
      (e) => void (e.isTrusted && (engaged.current = true)), // not the story's own presses (demo/acts.ts)
      true,
    );
    // The app focuses its question and its fields by itself. Here it may do so only after the visitor has pressed into it,
    // or it would take the keyboard away from the page (nothing else stops a script).
    const proto = (doc.defaultView as (Window & typeof globalThis) | null)?.HTMLElement.prototype;
    if (proto) {
      const focus = proto.focus;
      proto.focus = function (this: HTMLElement, o?: FocusOptions) {
        if (engaged.current) focus.call(this, o);
      };
    }
    doc.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape") {
          release();
          const f = el.current;
          if (f) f.tabIndex = -1;
          try {
            (doc.activeElement as HTMLElement | null)?.blur?.();
          } catch {
            /* ignore */
          }
          return;
        }
      },
      true,
    );
    doc.addEventListener(
      "wheel",
      (e) => {
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
        const dx = e.deltaX * unit;
        const dy = e.deltaY * unit;
        if (e.ctrlKey) return; // pinch zoom
        if (engaged.current && canScroll(e.target as Element, dx, dy)) return; // the app scrolls something under the pointer
        e.preventDefault();
        lastWheel.current = performance.now();
        window.scrollBy({ left: dx, top: dy, behavior: "instant" });
        if (!engaged.current) setArmed(false); // the rest of this gesture scrolls the page natively
      },
      { passive: false, capture: true },
    );
    doc.addEventListener("mouseout", (e) => {
      if (e.relatedTarget === null) release();
    });
  };

  const onLoad = () => {
    const f = el.current;
    if (!f) return;
    void waitForFrame(f).then((frame) => {
      if (!frame || el.current !== f) return;
      hook();
      void frame.ready.then(() => launchGone(f.contentDocument)).then(() => {
        // One painted frame of the app itself.
        requestAnimationFrame(() => requestAnimationFrame(() => el.current === f && ready.current(frame)));
      });
    });
  };

  return (
    <div
      ref={box}
      className="live"
      style={{ "--iw": `${IW}px`, "--ih": `${IH}px` } as CSSProperties}
      onPointerMove={(e) => {
        if (shown && !armed && e.pointerType === "mouse" && performance.now() - lastWheel.current > 450) setArmed(true);
      }}
      onPointerDown={(e) => {
        if (shown && e.pointerType !== "mouse" && !armed) setArmed(true); // touch laptops: the first tap arms, the next ones use the app
      }}
      onPointerLeave={release}
    >
      <iframe ref={el} title={title} src={src} onLoad={onLoad} allow="clipboard-write" tabIndex={-1} aria-hidden={!armed} data-armed={armed ? "" : undefined} />
    </div>
  );
}
