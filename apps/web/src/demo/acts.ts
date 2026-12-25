// What a script (the landing page, the poster script) can press in the app. Every target is found by a name the app gives
// it: the tour's `data-tour` marks and accessible names. When the app's UI changes, this is the one file to look at; an act
// whose target is gone answers false and the page simply shows the app without it.
import { dismissTopOverlay } from "fluid-goo";
import type { DemoAct } from "./api.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** `find`, asked again for a moment: panels need a few frames to be there. */
async function find(get: () => Element | null | undefined, ms = 2500): Promise<HTMLElement | null> {
  for (const t0 = performance.now(); performance.now() - t0 < ms; await sleep(50)) {
    const el = get();
    if (el instanceof HTMLElement && el.getClientRects().length) return el;
  }
  return null;
}

/** A press as a mouse makes it: some controls answer to the pointer, some to the click. */
function press(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const o = { bubbles: true, cancelable: true, composed: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0, pointerType: "mouse", isPrimary: true, pointerId: 1 };
  el.dispatchEvent(new PointerEvent("pointerdown", { ...o, buttons: 1 }));
  el.dispatchEvent(new PointerEvent("pointerup", o));
  el.click();
}

const button = (root: ParentNode, name: (label: string) => boolean) =>
  [...root.querySelectorAll<HTMLElement>("button, [role=button]")].find((b) => name(b.getAttribute("aria-label") ?? b.textContent ?? ""));

/**
 * The question on screen stands still and can be answered. It grows out of the message field, and the app counts a press only
 * after a short moment on an unchanged card (`data-arming` while it waits): shown before that, the first press would do nothing.
 */
async function askStands(ms = 5000): Promise<boolean> {
  let was = "";
  for (const t0 = performance.now(); performance.now() - t0 < ms; await sleep(120)) {
    const b = [...document.querySelectorAll("button")].find((x) => /^Allow(?!\s*[a-z])/i.test(x.textContent?.trim() ?? "") && x.getClientRects().length);
    const r = b?.getBoundingClientRect();
    const now = r && !b?.closest("[data-arming]") ? [r.x, r.y, r.width].map(Math.round).join() : "";
    if (now && now === was) return true;
    was = now;
  }
  return false;
}

export async function act(a: DemoAct): Promise<boolean> {
  if (a === "close") {
    dismissTopOverlay();
    return true;
  }
  if (a === "new-agent") {
    const el = await find(() => document.querySelector('[data-tour="new-agent"]'));
    if (!el) return false;
    if (el.getAttribute("aria-expanded") !== "true") press(el);
    return !!(await find(() => document.querySelector('[role="menu"]')));
  }
  if (a === "ask") return askStands();
  // The row of a changed file carries its path; the folder part may be a span of its own.
  const row = await find(() => button(document.querySelector('[role="dialog"]') ?? document, (n) => n.replace(/\s+/g, "").includes(a.diff)));
  if (!row) return false;
  // On a phone it is a half-high sheet: a tap on its grabber opens it all the way, and the diff goes to the top.
  document.querySelector<HTMLElement>('[role="dialog"] button[class*="grabber"]')?.click();
  if (row.getAttribute("aria-expanded") !== "true") press(row);
  const open = !!(await find(() => (row.getAttribute("aria-expanded") === "true" ? row : null)));
  if (document.documentElement.dataset.demoView === "phone") {
    await sleep(700);
    row.scrollIntoView({ block: "start" });
  }
  return open;
}
