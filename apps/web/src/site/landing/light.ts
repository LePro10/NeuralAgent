// The light of the afternoon: small moments, each once, when its picture is well in view, in time and never by scrolling.
//   list     the light walks down the list of agents, from Claude Code to the one who gets the job; later it follows the pointer
//   phone    the display sleeps, then it wakes with the question
//   letter   an address as every terminal shows it; then the app's mark lights up on the letter that is not an i
//   evening  the website by day; then the night comes over it from the right, as far as the middle
//   words    the last sun goes through the last headline
// The HTML is the end of each. The start is set only on what is still out of sight, and never with "reduce motion".
const STEP = 150;

export function light() {
  const all = [...document.querySelectorAll<HTMLElement>("[data-light]")];
  for (const el of all) if (el.dataset.light === "list") follow(el);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(
    (list) => {
      for (const e of list) {
        const seen = e.intersectionRect.height >= Math.min(e.boundingClientRect.height, innerHeight) * 0.45;
        if (!seen) continue;
        io.unobserve(e.target);
        play(e.target as HTMLElement);
      }
    },
    { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8] },
  );
  for (const el of all) {
    if (el.getBoundingClientRect().top < innerHeight) continue;
    el.dataset.before = "";
    if (el.dataset.light === "list") lit(el, 0);
    io.observe(el);
  }
  // On paper everything is at its end.
  addEventListener("beforeprint", () => all.forEach((el) => delete el.dataset.before));
}

function play(el: HTMLElement) {
  el.dataset.go = "";
  // (The pictures of a moment are read first: a light that goes over an empty place says nothing.)
  void Promise.all([...el.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))).then(() => {
    delete el.dataset.before;
    if (el.dataset.light !== "list") return;
    for (let i = 1; i <= 4; i++) setTimeout(() => !el.dataset.held && lit(el, i), 700 + i * STEP);
  });
}

const lit = (el: HTMLElement, row: number) => el.querySelectorAll("i").forEach((e, i) => e.toggleAttribute("data-on", i === row));

/** As in the app: the row under the pointer is the lit one, and it stays lit when the pointer leaves. */
function follow(el: HTMLElement) {
  el.addEventListener("pointermove", (e) => {
    const row = [...el.querySelectorAll("i")].findIndex((i) => {
      const r = i.getBoundingClientRect();
      return e.clientY >= r.top && e.clientY < r.bottom && e.clientX >= r.left && e.clientX < r.right;
    });
    if (row < 0) return;
    el.dataset.held = "";
    lit(el, row);
  });
}
