// What is inside a pane while the pane's frame moves (wallMotion.ts, desktop/slide.ts).
//
// It is laid out once, for the size it will have; then only frames travel, and their contents hold still in them:
//  - a chat or the launcher has its final width at once. A chat hangs on the frame's lower edge and its column stands
//    where a frame of that moment would put it, the launcher in the middle (workspace.css `[data-held]`): words never
//    jump sideways, however far the frame has to go. While a chat's frame gets lower it stays as tall as it was: the frame cuts.
//    Its prompt bar is cheap: it goes with the frame's edges, unless it has another form at the end (`goesAlong`).
//  - what has a first line and no column (a terminal, files, a preview) keeps the larger of its two sizes, so a pane that
//    gets smaller is never half empty; it is fitted once, at the end.
//
// Several movements can run at the same time (the sidebar goes while a pane is split). Each of them can be asked how
// everything will stand at its end, so the size held is always the last one.

export interface Size {
  w: number;
  h: number;
}
export interface Mover {
  /** The panes that move, and how large each is seen now. */
  tiles: ReadonlyMap<HTMLElement, Size>;
  /** Shows the page as it will be when this movement is over; returns the way back to where it was. Nothing is painted in between. */
  atEnd: () => () => void;
}

const movers = new Set<Mover>();
let held = new Set<HTMLElement>();

const bodyOf = (tile: HTMLElement) => tile.querySelector<HTMLElement>(".na-pane__body");
export const sizeOf = (el: HTMLElement): Size => {
  const { width, height } = getComputedStyle(el);
  return { w: parseFloat(width) || 0, h: parseFloat(height) || 0 };
};

/** Where the prompt bar or the chat change their form (composer.css, claude.css); under the first one the bar's form is the keyboard's, too. */
const FORMS = [460, 540 + 2 * 16, 560];
const formOf = (w: number) => FORMS.filter((f) => w > f).length;
/** The prompt bar can be laid out for every width on the way: it is the same bar there, of one line, and asks nothing. */
function goesAlong(tile: HTMLElement, from: number, to: number) {
  if (formOf(from) !== formOf(to) || !formOf(to) || tile.querySelector(".cc-layer, .xterm, [data-gate]")) return false;
  const draft = tile.querySelector<HTMLTextAreaElement>(".fg-composer__input")?.value;
  return draft !== undefined && !draft.includes("\n") && draft.length * 9 < Math.min(from, to) - 80;
}

function free(body: HTMLElement) {
  delete body.dataset.held;
  for (const p of ["width", "height", "--held-w", "--held-h"]) body.style.removeProperty(p);
}

/**
 * Every body in motion at the size it holds, after a movement has begun or ended. `fresh` has not begun to move: the
 * page stands as it will be at its end, so with nothing else on the way all this reads one layout, the only one there is.
 */
function fit(fresh?: Mover) {
  const others = [...movers].filter((m) => m !== fresh);
  const seen = new Map<HTMLElement, Size>();
  for (const m of others) for (const t of m.tiles.keys()) seen.set(t, sizeOf(t));
  for (const [t, size] of fresh?.tiles ?? []) seen.set(t, size);
  // (A pane that was closed has no size to come: it keeps what it holds.)
  const stay = new Set([...seen.keys()].filter((t) => "leaving" in t.dataset && held.has(bodyOf(t)!)).map((t) => bodyOf(t)!));
  // (A bar that has been cut off by its frame stays so until all is over: it does not spring back on the way.)
  const cut = new Set([...held].filter((b) => b.dataset.held !== "along"));
  for (const b of held) if (!stay.has(b)) free(b);
  held = stay;
  const back = others.map((m) => m.atEnd());
  const sizes = [...seen].flatMap(([tile, now]) => {
    const body = bodyOf(tile);
    if (!body || stay.has(body)) return [];
    const [frame, end] = [sizeOf(tile), sizeOf(body)];
    const pane = tile.querySelector(".na-pane")!;
    // (The head and the lines of a pane are as large in every frame.)
    const w = pane.matches("[data-chat], [data-launcher]") ? end.w : end.w + Math.max(0, now.w - frame.w);
    const h = pane.matches("[data-launcher]") ? end.h : end.h + Math.max(0, now.h - frame.h);
    return [{ body, w, h, along: !cut.has(body) && pane.matches("[data-chat]") && goesAlong(tile, now.w, frame.w) }];
  });
  back.reverse().forEach((f) => f());
  for (const { body, w, h, along } of sizes) {
    body.dataset.held = along ? "along" : "";
    body.style.width = along ? "100%" : `${w}px`;
    body.style.height = `${h}px`;
    body.style.setProperty("--held-w", `${w}px`);
    body.style.setProperty("--held-h", `${h}px`);
    held.add(body);
  }
}

/** Holds the contents of these panes until the returned function is called. Call it before the frames begin to move. */
export function holdDuring(m: Mover): () => void {
  movers.add(m);
  fit(m);
  return () => void (movers.delete(m) && fit());
}

/** Shows these animations as they will be when they are over (`Mover.atEnd`). */
export function seekEnd(list: Animation[], ms: number) {
  const at = list.map((a) => a.currentTime);
  list.forEach((a) => (a.currentTime = ms));
  return () => list.forEach((a, i) => (a.currentTime = at[i] ?? 0));
}

/**
 * Starts a movement that stands still at its first step: the frame painted next has the new layout, which can take a
 * moment to work out, and the way starts when that is done, or the first look at it would be somewhere in the middle.
 */
export function startWhenPainted(list: Animation[], stillMine: () => boolean) {
  for (const a of list) {
    a.pause();
    a.currentTime = FIRST_STEP;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => stillMine() && list.forEach((a) => a.play())));
}
/** One frame on its way: the old place has been on screen until now, the first new frame shows that it goes. */
const FIRST_STEP = 16;
