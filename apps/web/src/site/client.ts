// What every public page does in the browser, and all of it on the plain ones: counts the visit, names the visitor's system on
// the download buttons and points them at its build, shows the version in the footer, brings old addresses to their new place.
import { countVisits } from "./ui/hit";
import { cta, release } from "./ui/release";

/** Places that moved to another page (the questions stood on the start page until 2026-12). */
const MOVED: Record<string, string> = { "/#faq": "/features/#faq", "/#questions": "/features/#faq", "/#download": "/download/" };
export function start() {
  const moved = MOVED[location.pathname + location.hash];
  if (moved) location.replace(moved);

  countVisits();

  const buttons = document.querySelectorAll<HTMLAnchorElement>("a[data-get]");
  const name = (latest: Parameters<typeof cta>[0]) => {
    const c = cta(latest);
    for (const a of buttons) {
      a.textContent = c.label;
      a.href = c.href;
    }
  };
  if (buttons.length) name(null);
  release((r) => {
    if (!r.latest) return;
    if (buttons.length) name(r.latest);
    for (const el of document.querySelectorAll("[data-version]")) el.textContent = ` Version ${r.latest.version}.`;
  });
  // Copy buttons of the plain pages (frame/Copy.tsx).
  document.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button[data-copy]");
    if (!b) return;
    void navigator.clipboard.writeText(b.dataset.copy!).then(() => {
      b.textContent = "Copied";
      setTimeout(() => (b.textContent = "Copy"), 1800);
    }, () => {});
  });
}
