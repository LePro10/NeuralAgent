/**
 * Pictures in the conversation, like Claude Code desktop shows them: a rounded thumbnail under
 * a tool call (`Read` of an image, MCP screenshots) or above a user message, loaded when it
 * scrolls near the screen, with a skeleton while it loads and Retry when it fails. Tapping opens
 * Fluid Goo's Quick Look: zoom, pan, swipe to the next one, swipe down or Esc to close, Copy and Save.
 */
import type { CvImage, CvImageData } from "@neuralagent/protocol";
import { toast, useLayoutMode } from "@neuralagent/ui";
import { ArrowClockwiseIcon, Button, CopyIcon, DownloadIcon, EmptyState, PhotoIcon, QuickLook, Spinner, type QuickLookFile } from "fluid-goo";
import { createContext, memo, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { edgeFor, fitBox, fromData, ImageCache, kb, type Loaded, saveName } from "../../lib/cvImages";
import { useClient, usePlatform } from "../../lib/store";
import { useBackCloses } from "../phone/overlay";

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
  const [state, setState] = useState<State>({ s: "idle" });
  const [attempt, setAttempt] = useState(0);
  const id = img?.id;
  useEffect(() => {
    if (!id || !active || !sid) return;
    let live = true;
    const max = edgeFor(kind);
    setState((st) => (st.s === "ok" ? st : { s: "loading" }));
    cache
      .get(`${sid}|${agent ?? ""}|${id}|${max ?? 0}`, () => client.req<CvImageData>({ m: "cv_image", p: { sid, id, ...(max ? { max } : {}), ...(agent ? { agent } : {}) } }).then(fromData))
      .then(
        (l) => live && setState({ s: "ok", l }),
        (e: unknown) => live && setState({ s: "error", msg: (e as Error)?.message || "Could not load the image." }),
      );
    return () => {
      live = false;
    };
  }, [client, sid, agent, kind, id, active, attempt]);
  return { state, retry: useCallback(() => setAttempt((a) => a + 1), []) };
}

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

/** One picture as a thumbnail; `onOpen` opens the viewer. */
export function Thumb({ pic, size, onOpen }: { pic: Pic; size: Size; onOpen: () => void }) {
  const phone = useLayoutMode() === "phone";
  const [ref, near] = useNear<HTMLDivElement>();
  const { state, retry } = useImage(pic.img, near);
  const { img } = pic;
  const known = !!(img.w && img.h);
  const box = size === "lg" ? fitBox(img, phone ? 1200 : 560, phone ? 420 : 240) : size === "sm" ? fitBox(img, 160, 64) : size === "tile" ? fitBox(img, 160, 96) : fitBox(img, 4000, 4000);
  // full: the column's width (never upscaled past the picture's own size), the height from the
  // aspect ratio, capped (`cc-img--full`); the box is reserved before the bytes arrive.
  const style: CSSProperties =
    size === "full"
      ? { width: known ? `min(100%, ${Math.max(img.w!, 160)}px)` : "100%", aspectRatio: `${box.w} / ${box.h}` }
      : size === "lg"
        ? { width: phone ? `min(100%, ${box.w}px)` : box.w, maxWidth: "100%", aspectRatio: `${box.w} / ${box.h}` }
        : size === "tile"
          ? { width: Math.max(64, box.w), height: 96, maxWidth: "100%" }
          : { width: Math.max(48, box.w), height: 64 };
  const label = fileOf(pic.caption) || "Image";
  return (
    <div ref={ref} style={style} className={`cc-img cc-img--${size}`}>
      {state.s === "ok" ? (
        <button type="button" onClick={onOpen} aria-label={`Open ${label}`} className="cc-img__open">
          <img src={state.l.url} alt={label} draggable={false} className={size === "full" || (!known && size === "lg") ? "cc-img__pic cc-img__pic--contain" : "cc-img__pic"} />
        </button>
      ) : state.s === "error" ? (
        <div className="cc-img__failed">
          {(size === "lg" || size === "full") && <span>{state.msg}</span>}
          <Button variant="plain" size="sm" leadingIcon={<ArrowClockwiseIcon size={13} />} onClick={retry} aria-label="Retry loading the image">
            {size !== "sm" && "Retry"}
          </Button>
        </div>
      ) : (
        <div className="cc-img__loading" aria-label="Loading image" role="img" />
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
      {!gallery && <Viewer pics={pics} start={local} onClose={() => setLocal(null)} />}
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

/** Fluid Goo's Quick Look over the pictures; `start` null: closed. The neighbours load ahead, so a swipe shows them. */
export function Viewer({ pics, start, onClose }: { pics: Pic[]; start: number | null; onClose: () => void }) {
  const kind = usePlatform().kind;
  const open = start !== null;
  const [i, setI] = useState(start ?? 0);
  useLayoutEffect(() => {
    if (start !== null) setI(start);
  }, [start]);
  useBackCloses(open, onClose);
  const prev = useImage(pics[i - 1]?.img, open);
  const here = useImage(pics[i]?.img, open);
  const next = useImage(pics[i + 1]?.img, open);
  const loaded = (n: number) => {
    const st = (n === i ? here : n === i - 1 ? prev : n === i + 1 ? next : undefined)?.state;
    return st?.s === "ok" ? st.l : undefined;
  };
  const files: QuickLookFile[] = pics.map((p, n) => ({ id: p.img.id, name: fileOf(p.caption) || "Image", type: loaded(n)?.type ?? "image/png", url: loaded(n)?.url, size: p.img.bytes }));

  const copy = (l: Loaded) =>
    // Safari wants the item created inside the click, with the bytes as a promise.
    void navigator.clipboard.write([new ClipboardItem({ "image/png": toPng(l) })]).then(
      () => toast("Image copied", { tone: "success" }),
      () => toast("Could not copy the image", { tone: "danger" }),
    );
  const save = (l: Loaded) => {
    const a = document.createElement("a");
    a.href = l.url;
    a.download = saveName(pics[i]?.caption, l.type);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const l = loaded(i);

  return (
    <QuickLook
      open={open}
      onOpenChange={(o) => !o && onClose()}
      files={files}
      index={i}
      onIndexChange={setI}
      previousLabel="Previous image"
      nextLabel="Next image"
      // Undefined once the picture is there: Quick Look shows it itself (zoom, pan).
      renderPreview={() =>
        l ? undefined : here.state.s === "error" ? (
          <EmptyState icon={<PhotoIcon />} title={here.state.msg} actions={<Button variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={here.retry}>Retry</Button>} />
        ) : (
          <Spinner label="Loading image" />
        )
      }
      actions={
        <>
          {canCopy() && <Button size="sm" variant="ghost" leadingIcon={<CopyIcon />} aria-label="Copy image" title="Copy image" disabled={!l} onClick={() => l && copy(l)} />}
          {kind !== "android" && <Button size="sm" variant="ghost" leadingIcon={<DownloadIcon />} aria-label="Save image" title="Save image" disabled={!l} onClick={() => l && save(l)} />}
        </>
      }
    />
  );
}
