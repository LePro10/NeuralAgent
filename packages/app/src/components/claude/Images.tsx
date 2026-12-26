/**
 * Pictures in the conversation, like Claude Code desktop shows them: a rounded thumbnail under
 * a tool call (`Read` of an image, MCP screenshots) or above a user message, loaded when it
 * scrolls near the screen, with a skeleton while it loads and Retry when it fails. Tapping opens
 * a full-screen viewer: it grows out of its thumbnail and goes back there; pinch / wheel zoom, drag to
 * pan, swipe down (phone) or Esc to close, Copy and Save. The viewer is a deliberate custom overlay: its zoom, pan and swipe logic has no
 * library part; its controls and colours are the library's.
 */
import type { CvImage, CvImageData } from "@neuralagent/protocol";
import { useLayer, useLayoutMode } from "@neuralagent/ui";
import { ArrowClockwiseIcon, Button, CheckmarkIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, cx, DownloadIcon, PhotoIcon, prefersReducedMotion, XmarkIcon } from "fluid-goo";
import { createContext, forwardRef, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ImgHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { edgeFor, fitBox, fromData, ImageCache, kb, type Loaded, NO_PICTURE, saveName } from "../../lib/cvImages";
import { useCover } from "../../lib/cover";
import { useClient, usePlatform } from "../../lib/store";
import { clamp, kept, MAX_ZOOM, WHOLE, zoomed, type Place } from "./viewerPlace";

/** The session the pictures belong to (they are fetched from its transcript). */
export const ImageSidContext = createContext("");
/** Set inside a subagent's transcript: its pictures come from the subagent's file. */
export const ImageAgentContext = createContext<string | undefined>(undefined);

export interface Pic {
  img: CvImage;
  /** A path or name shown under the picture and used to save it. */
  caption?: string;
}

/**
 * Every picture of the conversation, so the viewer swipes on from one screenshot to the next.
 * Without a provider, a set of pictures opens a viewer over just itself.
 */
export const GalleryContext = createContext<{ open: (id: string) => void } | null>(null);

const cache = new ImageCache();

type State = { s: "idle" | "loading" } | { s: "ok"; l: Loaded } | { s: "error"; msg: string };

function useImage(img: CvImage | undefined, active: boolean) {
  const client = useClient();
  const sid = useContext(ImageSidContext);
  const agent = useContext(ImageAgentContext);
  const kind = usePlatform().kind;
  const id = img?.id;
  const max = edgeFor(kind);
  const key = `${sid}|${agent ?? ""}|${id}|${max ?? 0}`;
  const [state, setState] = useState<State & { of?: string }>({ s: "idle" });
  const [attempt, setAttempt] = useState(0);
  // Here already (a row drawn again, the viewer): there from the first frame.
  const have = state.of === key ? undefined : cache.peek(key);
  const now: State = have ? { s: "ok", l: have } : state.of === key ? state : { s: "idle" };
  useEffect(() => {
    if (!id || !active || !sid) return;
    let live = true;
    const here = cache.peek(key);
    setState(here ? { s: "ok", l: here, of: key } : { s: "loading", of: key });
    cache
      .get(key, () => client.req<CvImageData>({ m: "cv_image", p: { sid, id, ...(max ? { max } : {}), ...(agent ? { agent } : {}) } }).then(fromData))
      .then(
        (l) => live && setState({ s: "ok", l, of: key }),
        (e: unknown) => live && setState({ s: "error", msg: (e as Error)?.message || "Could not load the picture.", of: key }),
      );
    return () => {
      live = false;
    };
  }, [client, sid, agent, max, id, key, active, attempt]);
  return {
    state: now,
    retry: useCallback(() => setAttempt((a) => a + 1), []),
    /** The bytes came and are no picture. */
    broken: useCallback(() => {
      cache.drop(key);
      setState({ s: "error", msg: NO_PICTURE, of: key });
    }, [key]),
  };
}

/** Whether a picture can be seen through anywhere, from a small copy of it. */
function seeThrough(img: HTMLImageElement): boolean {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const x = c.getContext("2d", { willReadFrequently: true });
  if (!x) return false;
  try {
    x.drawImage(img, 0, 0, 32, 32);
    const d = x.getImageData(0, 0, 32, 32).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]! < 200) return true;
  } catch {
    /* not readable: as it is */
  }
  return false;
}

/** The picture itself. One with holes lies on a ground that a black drawing and a white one both show on. */
const Shot = forwardRef<HTMLImageElement, { l: Loaded; broken: () => void } & ImgHTMLAttributes<HTMLImageElement>>(function Shot({ l, broken, className, ...rest }, ref) {
  const [clear, setClear] = useState(l.clear);
  return (
    <img
      ref={ref}
      {...rest}
      src={l.url}
      draggable={false}
      className={cx(className, (l.clear ?? clear) && "cc-img__pic--clear")}
      onError={broken}
      onLoad={(e) => {
        l.clear ??= /png|webp|gif|svg/.test(l.type) && seeThrough(e.currentTarget);
        setClear(l.clear);
      }}
    />
  );
});

/** True once the element came near the screen (and stays true). */
function useNear<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === "undefined") return setNear(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return [ref, near] as const;
}

const fileOf = (p?: string) => p?.split(/[\\/]/).pop() || "";

type Size = "full" | "lg" | "sm" | "tile";

/**
 * What is in a picture's box lies over it instead of in it. In the flow, `height: 100%` of a box that
 * has its height from its aspect ratio makes WebKit lay out every flex box around it twice, each of
 * them again for the next one in it: one screenshot in a pane cost 200 ms per layout, and a switch of
 * tabs up to 13 seconds.
 */
const OVER: CSSProperties = { position: "absolute", inset: 0 };

/** One picture as a thumbnail; `onOpen` opens the viewer. */
export function Thumb({ pic, size, onOpen }: { pic: Pic; size: Size; onOpen: () => void }) {
  const phone = useLayoutMode() === "phone";
  const [ref, near] = useNear<HTMLDivElement>();
  const { state, retry, broken } = useImage(pic.img, near);
  const { img } = pic;
  const known = !!(img.w && img.h);
  const box = size === "lg" ? fitBox(img, phone ? 1200 : 560, phone ? 420 : 240) : size === "sm" ? fitBox(img, 160, 64) : size === "tile" ? fitBox(img, 160, 96) : fitBox(img, 4000, 4000);
  // full: the column's width, the height from the aspect ratio, capped (`cc-img--full`); the box is
  // reserved before the bytes arrive. A small picture stands in it at its own size, a tall one takes
  // no more width than it needs under that cap.
  const wide = known ? `max(160px, min(${img.w}px, ${(box.w / box.h).toFixed(4)} * min(480px, 70svh)))` : "360px";
  const style: CSSProperties =
    size === "full"
      ? { width: `min(100%, ${wide})`, aspectRatio: `${box.w} / ${box.h}` }
      : size === "lg"
        ? { width: phone ? `min(100%, ${box.w}px)` : box.w, maxWidth: "100%", aspectRatio: `${box.w} / ${box.h}` }
        : size === "tile"
          ? { width: Math.max(64, box.w), height: 96, maxWidth: "100%" }
          : { width: Math.max(48, box.w), height: 64 };
  const label = fileOf(pic.caption) || "Image";
  return (
    <div ref={ref} data-pic={pic.img.id} style={style} className={`cc-img cc-img--${size}`}>
      {state.s === "ok" ? (
        <button type="button" onClick={onOpen} aria-label={`Open ${label}`} className="cc-img__open" style={OVER}>
          <Shot l={state.l} broken={broken} alt={label} style={OVER} className={size === "full" || (!known && size === "lg") ? "cc-img__pic cc-img__pic--contain" : "cc-img__pic"} />
        </button>
      ) : state.s === "error" ? (
        <div className="cc-img__failed" style={OVER}>
          {(size === "lg" || size === "full") && <span>{state.msg}</span>}
          <Button variant="plain" size="sm" leadingIcon={<ArrowClockwiseIcon size={13} />} onClick={retry} aria-label="Retry loading the image">
            {size !== "sm" && "Retry"}
          </Button>
        </div>
      ) : (
        <div className="cc-img__loading" style={OVER} aria-label="Loading image" role="img" />
      )}
    </div>
  );
}

/** A picture whose bytes the client cannot get (an older service, or not in the transcript). */
export function NoImage({ className }: { className?: string }) {
  return (
    <div className={className ? `cc-img cc-img--none ${className}` : "cc-img cc-img--none"} title="Image">
      <PhotoIcon size={20} />
    </div>
  );
}

const metaLine = (p: Pic) => [p.img.w && p.img.h ? `${p.img.w}×${p.img.h}` : "", kb(p.img.bytes)].filter(Boolean).join(" · ");

function Caption({ pic, extra }: { pic: Pic; extra?: string }) {
  return (
    <figcaption className="cc-img-caption">
      {pic.caption && <span className="cc-img-caption__name">{fileOf(pic.caption)}</span>}
      <span className="cc-img-caption__meta">{[metaLine(pic), extra].filter(Boolean).join(" · ")}</span>
    </figcaption>
  );
}

/** Several full-width pictures from one call: a snapping carousel on phones, two columns on desktop. */
function Carousel({ pics, open }: { pics: Pic[]; open: (i: number) => void }) {
  const phone = useLayoutMode() === "phone";
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  if (!phone) {
    return (
      <div className="cc-img-grid">
        {pics.map((p, i) => (
          <figure key={p.img.id} className="cc-img-figure">
            <Thumb pic={p} size="full" onOpen={() => open(i)} />
            <Caption pic={p} />
          </figure>
        ))}
      </div>
    );
  }
  return (
    <div>
      <div
        ref={strip}
        onScroll={() => {
          const el = strip.current;
          if (el) setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
        className="cc-img-strip"
      >
        {pics.map((p, i) => (
          <figure key={p.img.id} className="cc-img-strip__item">
            <Thumb pic={p} size="full" onOpen={() => open(i)} />
          </figure>
        ))}
      </div>
      <Caption pic={pics[Math.min(at, pics.length - 1)]!} extra={`${Math.min(at, pics.length - 1) + 1}/${pics.length}`} />
    </div>
  );
}

/**
 * Pictures with their viewer. `full`: column-wide (a carousel for several); `lg`: large
 * thumbnails with name and size; `sm` / `tile`: small ones in a row.
 */
export const Pictures = memo(function Pictures({ pics, size, className }: { pics: Pic[]; size: Size; className?: string }) {
  const gallery = useContext(GalleryContext);
  const [local, setLocal] = useState<number | null>(null);
  if (!pics.length) return null;
  const open = (i: number) => (gallery ? gallery.open(pics[i]!.img.id) : setLocal(i));
  return (
    <>
      {size === "full" ? (
        <div className={className}>
          {pics.length > 1 ? (
            <Carousel pics={pics} open={open} />
          ) : (
            <figure className="cc-img-figure">
              <Thumb pic={pics[0]!} size="full" onOpen={() => open(0)} />
              <Caption pic={pics[0]!} />
            </figure>
          )}
        </div>
      ) : (
        <div className={[size === "tile" ? "cc-img-row cc-img-row--scroll" : "cc-img-row", className].filter(Boolean).join(" ")}>
          {pics.map((p, i) =>
            size === "lg" ? (
              <figure key={p.img.id} className="cc-img-figure">
                <Thumb pic={p} size="lg" onOpen={() => open(i)} />
                <Caption pic={p} />
              </figure>
            ) : (
              <Thumb key={p.img.id} pic={p} size={size} onOpen={() => open(i)} />
            ),
          )}
        </div>
      )}
      {local !== null && <Viewer pics={pics} start={local} onClose={() => setLocal(null)} />}
    </>
  );
});

// ───────────── the viewer ─────────────

async function toPng(l: Loaded): Promise<Blob> {
  if (l.type === "image/png") return l.blob;
  const bmp = await createImageBitmap(l.blob);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close?.();
  const b = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!b) throw new Error("png");
  return b;
}

const canCopy = () => typeof ClipboardItem !== "undefined" && !!navigator.clipboard?.write;

/** The thumbnail of a picture, when it is on screen. */
function thumbOf(id: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-pic="${CSS.escape(id)}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width && r.bottom > 0 && r.top < innerHeight && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

const EASE = "cubic-bezier(0.3, 0.7, 0.1, 1)";

/** The picture comes out of its thumbnail, or goes back into it, while the ground behind it comes and goes. */
async function travel(layer: HTMLElement | null, id: string, way: "in" | "out") {
  if (!layer || prefersReducedMotion()) return;
  const out = way === "out";
  const pic = layer.querySelector<HTMLElement>(".cc-viewer__pic");
  const fade: KeyframeAnimationOptions = out ? { duration: 200, easing: "ease-out", fill: "forwards" } : { duration: 160, easing: "ease-out" };
  const shown = [{ opacity: 1 }, { opacity: 0 }];
  if (out) layer.style.pointerEvents = "none";
  const runs = [...layer.querySelectorAll<HTMLElement>(".cc-viewer__back, .cc-viewer__bar, .cc-viewer__btn--prev, .cc-viewer__btn--next, .cc-viewer__nav")].map((el) => el.animate(out ? shown : [...shown].reverse(), fade));
  const thumb = pic && thumbOf(id);
  if (pic && thumb) {
    // From what the thumbnail shows of it: the whole picture, or the part a tile cuts out.
    const [p, b] = [pic.getBoundingClientRect(), thumb.getBoundingClientRect()];
    const [w, h] = [pic.offsetWidth, pic.offsetHeight];
    const whole = !!thumb.querySelector(".cc-img__pic--contain");
    const k = Math.min(1, Math[whole ? "min" : "max"](b.width / w, b.height / h));
    const now = getComputedStyle(pic).transform;
    const m = new DOMMatrixReadOnly(now);
    const dx = b.x + b.width / 2 - (p.x + p.width / 2) + m.m41;
    const dy = b.y + b.height / 2 - (p.y + p.height / 2) + m.m42;
    const cut = `${Math.max(0, (h - b.height / k) / 2)}px ${Math.max(0, (w - b.width / k) / 2)}px`;
    const small = { transform: `translate(${dx}px, ${dy}px) scale(${k})`, clipPath: `inset(${cut} round ${(parseFloat(getComputedStyle(thumb).borderTopLeftRadius) || 0) / k}px)` };
    const large = { transform: now === "none" ? "translate(0px, 0px) scale(1)" : now, clipPath: "inset(0px 0px round 0px)" };
    thumb.style.visibility = "hidden";
    const run = pic.animate(out ? [large, small] : [small, large], { duration: out ? 240 : 280, easing: EASE, fill: out ? "forwards" : "none" });
    runs.push(run);
    const back = () => (thumb.style.visibility = "");
    run.finished.then(back, back);
  } else if (pic) runs.push(pic.animate(out ? shown : [...shown].reverse(), fade));
  await Promise.allSettled(runs.map((r) => r.finished));
  if (!out) for (const r of runs) r.effect = null; // (WebKit keeps the keyframes of a finished one.)
}

export function Viewer({ pics: all, start, onClose }: { pics: Pic[]; start: number; onClose: () => void }) {
  // (The pictures as they were when it opened: a long chat lets go of its oldest messages, and `i` would count past them.)
  const [pics] = useState(all);
  const phone = useLayoutMode() === "phone";
  const kind = usePlatform().kind;
  const lights = usePlatform().trafficLights;
  const [i, setI] = useState(start);
  const pic = pics[i]!;
  const { state, retry, broken } = useImage(pic.img, true);
  // The neighbours load ahead: a swipe shows them at once.
  useImage(pics[i - 1]?.img, true);
  useImage(pics[i + 1]?.img, true);
  const [t, put] = useState<Place>(WHOLE);
  /** Moves the picture, never past its own edge. */
  const setT = useCallback((f: (cur: Place) => Place) => {
    put((cur) => {
      const [p, s] = [picEl.current, stage.current];
      const to = f(cur);
      return p && s ? kept(to, { w: p.offsetWidth, h: p.offsetHeight }, { w: s.clientWidth, h: s.clientHeight }) : to;
    });
  }, []);
  const [drop, setDrop] = useState(0);
  /** Horizontal drag between pictures (touch, not zoomed). */
  const [slide, setSlide] = useState(0);
  const layer = useRef<HTMLDivElement>(null);
  const at = useRef(i);
  at.current = i;
  const leaving = useRef(false);
  const close = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    void travel(layer.current, pics[at.current]!.img.id, "out").then(onClose);
  }, [onClose, pics]);
  // Android back / browser back / Escape close the viewer first.
  useLayer(true, close);
  const [live, setLive] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const picEl = useRef<HTMLImageElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef<{ d0: number; z0: number; m0x: number; m0y: number; x0: number; y0: number; sx: number; sy: number; moved: boolean; pinch: boolean; touch: boolean; axis?: "x" | "y" } | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const tRef = useRef(t);
  tRef.current = t;
  useCover(layer, { under: () => document.body.children, first: () => closeBtn.current });
  useLayoutEffect(() => void travel(layer.current, pics[start]!.img.id, "in"), []); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback(
    (d: number) => {
      setI((n) => clamp(n + d, 0, pics.length - 1));
      put(WHOLE);
    },
    [pics.length],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [go]);

  // Centre-relative position of a pointer on the stage.
  const rel = (cx: number, cy: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: cx - r.left - r.width / 2, y: cy - r.top - r.height / 2 };
  };

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = rel(e.clientX, e.clientY);
      setT((cur) => zoomed(cur, cur.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0012)), p));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [setT]);

  const down = (e: React.PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setLive(true);
    const ps = [...pts.current.values()];
    const cur = tRef.current;
    if (ps.length >= 2) {
      const [a, b] = ps as [{ x: number; y: number }, { x: number; y: number }];
      const m = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
      g.current = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: cur.z, m0x: m.x, m0y: m.y, x0: cur.x, y0: cur.y, sx: 0, sy: 0, moved: true, pinch: true, touch: true };
      setDrop(0);
      setSlide(0);
    } else {
      g.current = { d0: 1, z0: cur.z, m0x: 0, m0y: 0, x0: cur.x, y0: cur.y, sx: e.clientX, sy: e.clientY, moved: false, pinch: false, touch: e.pointerType !== "mouse" };
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !g.current) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current;
    const ps = [...pts.current.values()];
    if (s.pinch && ps.length >= 2) {
      const [a, b] = ps as [{ x: number; y: number }, { x: number; y: number }];
      const m = rel((a.x + b.x) / 2, (a.y + b.y) / 2);
      const z = clamp((s.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / s.d0, 1, MAX_ZOOM);
      const ux = (s.m0x - s.x0) / s.z0;
      const uy = (s.m0y - s.y0) / s.z0;
      setT(() => ({ z, x: m.x - z * ux, y: m.y - z * uy }));
      return;
    }
    const dx = e.clientX - s.sx;
    const dy = e.clientY - s.sy;
    if (Math.hypot(dx, dy) > 6) s.moved = true;
    if (!s.moved) return;
    if (!s.axis) s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (tRef.current.z > 1) setT((cur) => ({ ...cur, x: s.x0 + dx, y: s.y0 + dy }));
    else if (s.touch && !s.pinch && s.axis === "x" && pics.length > 1) setSlide(dx);
    else if (s.touch && !s.pinch && s.axis === "y") setDrop(Math.max(0, dy));
  };
  const up = (e: React.PointerEvent) => {
    if (!pts.current.delete(e.pointerId)) return;
    const s = g.current;
    if (pts.current.size > 0) {
      // One finger left after a pinch: go on panning from here.
      const [p] = [...pts.current.values()] as [{ x: number; y: number }];
      const cur = tRef.current;
      g.current = { d0: 1, z0: cur.z, m0x: 0, m0y: 0, x0: cur.x, y0: cur.y, sx: p.x, sy: p.y, moved: true, pinch: false, touch: true };
      return;
    }
    g.current = null;
    setLive(false);
    if (drop > 110) return close();
    setDrop(0);
    if (slide) {
      const d = slide < -60 ? 1 : slide > 60 ? -1 : 0;
      setSlide(0);
      if (d) go(d);
      return;
    }
    if (!s || s.moved || s.pinch) return;
    // A tap: double tap / double click zooms; a single click beside the picture closes (desktop).
    const now = Date.now();
    const last = lastTap.current;
    if (last && now - last.at < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
      lastTap.current = null;
      setT((cur) => (cur.z > 1 ? WHOLE : zoomed(cur, 2.5, rel(e.clientX, e.clientY))));
      return;
    }
    lastTap.current = { at: now, x: e.clientX, y: e.clientY };
    const r = picEl.current?.getBoundingClientRect();
    const onPic = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!s.touch && !onPic) close();
  };

  const flash = (what: string) => {
    setDone(what);
    setTimeout(() => setDone(null), 1400);
  };
  const copy = () => {
    if (state.s !== "ok") return;
    // Safari wants the item created inside the click, with the bytes as a promise.
    void navigator.clipboard
      .write([new ClipboardItem({ "image/png": toPng(state.l) })])
      .then(() => flash("Copied"), () => flash("Could not copy"));
  };
  const save = () => {
    if (state.s !== "ok") return;
    const a = document.createElement("a");
    a.href = state.l.url;
    a.download = saveName(pic.caption, state.l.type);
    document.body.appendChild(a);
    a.click();
    a.remove();
    flash("Saved");
  };

  const btn = "cc-viewer__btn";
  const fade = clamp(1 - drop / 500, 0.3, 1);
  const tool = (label: string, icon: ReactNode, on: () => void) => (
    <button type="button" className={btn} onClick={on} aria-label={label} title={label} disabled={state.s !== "ok"}>
      {icon}
    </button>
  );

  return createPortal(
    <div ref={layer} role="dialog" aria-modal="true" aria-label={fileOf(pic.caption) || "Image"} className="cc-viewer" data-lights={lights || undefined} style={{ zIndex: "var(--z-popover)" }}>
      <div className="cc-viewer__back" style={{ opacity: fade }} />
      <div className="cc-viewer__bar" style={{ opacity: drop ? fade : 1 }}>
        <div className="cc-viewer__title">
          <div className="cc-viewer__name">{fileOf(pic.caption) || "Image"}</div>
          <div className="cc-viewer__meta">
            {[pics.length > 1 ? `${i + 1} of ${pics.length}` : "", pic.img.w && pic.img.h ? `${pic.img.w}×${pic.img.h}` : "", kb(pic.img.bytes), done ?? ""].filter(Boolean).join(" · ")}
          </div>
        </div>
        {canCopy() && tool("Copy image", done === "Copied" ? <CheckmarkIcon size={18} /> : <CopyIcon size={18} />, copy)}
        {kind !== "android" && tool("Save image", <DownloadIcon size={18} />, save)}
        <button ref={closeBtn} type="button" className={btn} onClick={close} aria-label="Close" title="Close (Esc)">
          <XmarkIcon size={18} />
        </button>
      </div>
      <div
        ref={stage}
        className="cc-viewer__stage"
        data-many={(pics.length > 1 && !phone) || undefined}
        style={{ cursor: t.z > 1 ? (live ? "grabbing" : "grab") : undefined, padding: phone ? 0 : undefined }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {state.s === "ok" ? (
          <Shot
            key={pic.img.id}
            ref={picEl}
            l={state.l}
            broken={broken}
            alt={fileOf(pic.caption) || "Image"}
            className="cc-viewer__pic"
            style={{ transform: `translate(${t.x + slide}px, ${t.y + drop}px) scale(${t.z})`, transition: live ? "none" : "transform var(--fg-duration-soft) var(--fg-ease-out)" }}
          />
        ) : state.s === "error" ? (
          <div className="cc-viewer__failed" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
            <span>{state.msg}</span>
            <Button variant="soft" leadingIcon={<ArrowClockwiseIcon size={15} />} onClick={retry}>
              Retry
            </Button>
          </div>
        ) : (
          <div className="cc-img__loading cc-viewer__loading" style={{ width: fitBox(pic.img, 640, 480).w, height: fitBox(pic.img, 640, 480).h, maxWidth: "90%" }} />
        )}
        {pics.length > 1 && !phone && (
          <>
            <button type="button" className="cc-viewer__btn cc-viewer__btn--prev" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={() => go(-1)} disabled={i === 0} aria-label="Previous image">
              <ChevronLeftIcon size={18} weight="semibold" />
            </button>
            <button type="button" className="cc-viewer__btn cc-viewer__btn--next" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={() => go(1)} disabled={i === pics.length - 1} aria-label="Next image">
              <ChevronRightIcon size={18} weight="semibold" />
            </button>
          </>
        )}
      </div>
      {pics.length > 1 && phone && (
        <div className="cc-viewer__nav" style={{ paddingBottom: "max(10px, var(--safe-bottom, 0px))" }}>
          <button type="button" className={btn} onClick={() => go(-1)} disabled={i === 0} aria-label="Previous image"><ChevronLeftIcon size={20} weight="semibold" /></button>
          <button type="button" className={btn} onClick={() => go(1)} disabled={i === pics.length - 1} aria-label="Next image"><ChevronRightIcon size={20} weight="semibold" /></button>
        </div>
      )}
    </div>,
    document.body,
  );
}
