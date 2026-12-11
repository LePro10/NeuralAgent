// Menus, selects and popovers from Fluid Goo are `overflow-y: auto` lists with an absolutely
// positioned highlight (`.fg-list__drop`) that glides between rows. On a spring it stretches and
// overshoots by a pixel or two past the last row, and that counts as scrollable overflow: a
// scrollbar flashed for ~200 ms when you hovered the last item (R6). This marks lists whose real
// rows fit (`data-fit`), and styles/menus.css clips them instead of scrolling. A list that is
// genuinely taller than its box (rows overflow, not the highlight) keeps its scroll.
const SELECTOR = ".fg-list";

function fits(el: HTMLElement): boolean {
  // The last in-flow child decides, never the highlight.
  let last: HTMLElement | null = el.lastElementChild as HTMLElement | null;
  while (last && last.classList.contains("fg-list__drop")) last = last.previousElementSibling as HTMLElement | null;
  if (!last) return true;
  const pad = parseFloat(getComputedStyle(el).paddingBottom) || 0;
  return last.offsetTop + last.offsetHeight + pad <= el.clientHeight + 1;
}

function mark(el: HTMLElement) {
  if (fits(el)) el.setAttribute("data-fit", "");
  else el.removeAttribute("data-fit");
}

export function startMenuFit(root: Document = document): () => void {
  if (typeof MutationObserver === "undefined" || typeof ResizeObserver === "undefined") return () => {};
  const watched = new WeakSet<Element>();
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) mark(e.target as HTMLElement);
  });
  const watch = (el: HTMLElement) => {
    if (watched.has(el)) return;
    watched.add(el);
    mark(el);
    ro.observe(el);
    // Rows come and go (a filtered select) without the box resizing when it is at max-height.
    const content = new MutationObserver(() => mark(el));
    content.observe(el, { childList: true });
  };
  const scan = (n: Node) => {
    if (!(n instanceof HTMLElement)) return;
    if (n.matches(SELECTOR)) watch(n);
    n.querySelectorAll<HTMLElement>(SELECTOR).forEach(watch);
  };
  const mo = new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach(scan);
  });
  mo.observe(root.body, { childList: true, subtree: true });
  scan(root.body);
  return () => {
    mo.disconnect();
    ro.disconnect();
  };
}

if (typeof document !== "undefined" && document.body) startMenuFit();
