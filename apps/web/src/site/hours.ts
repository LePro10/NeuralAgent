// The start page is one window that changes: this says which screen is being read. The pane, its light and the room go over to it in their
// own time (landing/landing.css). Without a script every screen has a pane of its own.
export function hours() {
  const page = document.querySelector<HTMLElement>(".page");
  const screens = [...document.querySelectorAll<HTMLElement>("[data-screen]")];
  if (!page || screens.length < 2) return;
  // A screen is read when its upper edge has come up to the middle of the window; back up, the one before is.
  let asked = false;
  const read = () => {
    asked = false;
    const now = String(Math.max(0, screens.filter((s) => s.getBoundingClientRect().top < innerHeight * 0.55).length - 1));
    if (page.dataset.now !== now) page.dataset.now = now;
  };
  const ask = () => {
    if (!asked) requestAnimationFrame(read);
    asked = true;
  };
  addEventListener("scroll", ask, { passive: true });
  addEventListener("resize", ask);
  read();
}

/** Between two pages the words change and the window stays (`@view-transition` in place.css). From far down a page the old words simply go. */
export function passages() {
  addEventListener("pageswap", () => {
    if (scrollY > 40) document.documentElement.dataset.leaves = "";
  });
  addEventListener("pageshow", () => delete document.documentElement.dataset.leaves);
}
