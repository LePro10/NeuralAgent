// The light of the afternoon: small moments, each once, when its picture is well in view, in time and never by scrolling.
//   list     the light walks down the list of agents, from Claude Code to the one who gets the job; later it follows the pointer
//   phone    the display is dimmed, then it wakes with the question
//   letter   an address as every terminal shows it; a light reads it, and the app's mark opens out of the letter that is not an i
//   evening  the website by day; then the night comes over it from the right, as far as the middle
//   words    the last sun goes through the last headline
// The HTML is the end of each. The start is set only on what is still out of sight, and never with "reduce motion".
import next from "../media/next.json";

const STEP = 150;
/** The light begins to walk after this. */
const FIRST = 400;
/** Longer than any of them: then nothing of a moment is left in the page. */
const REST = 3400;

export function light() {
  const all = [...document.querySelectorAll<HTMLElement>("[data-light]")];
  for (const el of all) if (el.dataset.light === "list") follow(el);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  // `share`: so much of it (or of what fits the screen) is in view; `low`: the lowest part of the screen does not count.
  const watch = (share: number, low: number) => {
    const io = new IntersectionObserver(
      (list) => {
        for (const e of list) {
          if (e.intersectionRect.height < Math.min(e.boundingClientRect.height, innerHeight) * share) continue;
          io.unobserve(e.target);
          play(e.target as HTMLElement);
        }
      },
      // (Whatever somebody jumped past counts as seen.)
      { rootMargin: `100000px 0px -${low}% 0px`, threshold: [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8] },
    );
    return io;
  };
  // The phone wakes as soon as its upper edge comes: it is never seen asleep.
  const early = watch(0.17, 0);
  const well = watch(0.45, 14);
  for (const el of all) {
    if (el.getBoundingClientRect().top < innerHeight) continue;
    el.dataset.before = "";
    if (el.dataset.light === "list") lit(el, 0);
    (el.dataset.light === "phone" ? early : well).observe(el);
  }
  // On paper everything is at its end.
  addEventListener("beforeprint", () => all.forEach((el) => delete el.dataset.before));
}

function play(el: HTMLElement) {
  el.dataset.go = "";
  // (The pictures of a moment are read first: a light that goes over an empty place says nothing.)
  void Promise.all([...el.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))).then(() => {
    delete el.dataset.before;
    if (el.dataset.light !== "list") return setTimeout(() => delete el.dataset.go, REST);
    for (let i = 1; i <= 4; i++) setTimeout(() => !el.dataset.held && lit(el, i), FIRST + (i - 1) * STEP);
  });
}

const lit = (el: HTMLElement, row: number) => el.querySelectorAll("i").forEach((e, i) => e.toggleAttribute("data-on", i === row));

/** As in the app: the row under the pointer is the lit one, and it stays lit when the pointer leaves. */
function follow(el: HTMLElement) {
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    const row = Math.floor((((e.clientY - r.top) / r.height) * next.h - next["row-y"]) / next.step);
    if (row < 0 || row >= el.querySelectorAll("i").length) return;
    el.dataset.held = "";
    lit(el, row);
  });
}
