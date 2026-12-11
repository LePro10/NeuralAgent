// Focus rings are for the keyboard (the owner's W4 and the audit's A3): after a click or a tap, and
// before any key, no element shows a ring, not even one the app or the library focuses by itself
// (the tour's "Next", a menu's trigger after it closes). The browsers' own `:focus-visible` shows
// one in those cases (a programmatic focus on a fresh page counts as keyboard), so the last input
// decides: `data-na-rings="pointer"` on <html> while it was a pointer or nothing yet, and
// styles/app.css then turns Fluid Goo's ring colour clear. Opt-in: a page without this module keeps
// every ring.
//
// Keyboard use is Tab (with Option, Shift), a key outside a text field (arrows, Return, Space,
// Escape on a button, a menu, a list), and a ⌘/Ctrl shortcut. Typing into a field, the terminal or
// the composer is not: it must not light the next button that gets focus.
//
// It lives here because StartMoments is the one overlay both shells mount (App.tsx); it belongs in
// lib/ once App.tsx installs it.

const ATTR = "data-na-rings";
const MODIFIERS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "Fn", "FnLock", "Hyper", "Super", "OS"]);

/** Typing goes here: a key pressed in it is text, not a move of the focus. */
export function isTextTarget(t: EventTarget | null): boolean {
  if (!(t instanceof Element)) return false;
  if (t.closest("textarea, select, [contenteditable=''], [contenteditable='true'], .xterm")) return true;
  if (t instanceof HTMLInputElement) return !["button", "checkbox", "radio", "range", "submit", "reset", "color", "file"].includes(t.type);
  return false;
}

/** Whether a key press counts as using the keyboard to move around (rings on); `inText`: it was typed into a field. */
export function isKeyboardUse(e: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey">, inText: boolean): boolean {
  if (MODIFIERS.has(e.key)) return false;
  if (e.key === "Tab") return true;
  if (e.metaKey || e.ctrlKey) return true;
  return !inText;
}

let installed = false;

export function installFocusRings(doc: Document = document): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const root = doc.documentElement;
  const pointer = () => root.getAttribute(ATTR) !== "pointer" && root.setAttribute(ATTR, "pointer");
  pointer();
  window.addEventListener("keydown", (e) => isKeyboardUse(e, isTextTarget(e.target)) && root.removeAttribute(ATTR), true);
  window.addEventListener("pointerdown", pointer, true);
}
