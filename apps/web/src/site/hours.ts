// The start page has several hours, one for each of its screens: this says which screen is being read, and the light goes over to its
// hour in its own time (place.css). Without a script the page stays in its first hour.
export function hours() {
  const page = document.querySelector<HTMLElement>(".page");
  const screens = [...document.querySelectorAll<HTMLElement>("[data-screen]")];
  if (!page || screens.length < 2) return;
  // A screen's hour comes when its first words enter the window from below.
  const read = new IntersectionObserver(
    (all) => {
      for (const e of all) if (e.isIntersecting) page.dataset.now = String(screens.indexOf(e.target as HTMLElement));
    },
    { rootMargin: "-80% 0px -20% 0px" },
  );
  for (const s of screens) read.observe(s);
}

/** Between two pages the words change and the place stays (`@view-transition` in place.css). From far down a page the old words simply go. */
export function passages() {
  addEventListener("pageswap", () => {
    if (scrollY > 40) document.documentElement.dataset.leaves = "";
  });
  addEventListener("pageshow", () => delete document.documentElement.dataset.leaves);
}
