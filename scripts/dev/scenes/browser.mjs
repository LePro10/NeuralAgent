// The browser pane (BrowserPane.tsx, Fluid Goo's BrowserFrame): an empty pane's "Preview", then a
// path typed into the address row. Nothing listens on localhost:3000 here: the frame cannot tell a
// refused connection in a cross-origin iframe, so it shows the engine's blank page, not its error
// state (a probe would need the desktop CSP's connect-src, or the daemon, to check the port).
// Desktop only (a phone has no panes). Seed first (env.mjs up --seed).
// Usage: node scripts/dev/shot.mjs browser --devices desk
import { readFileSync } from "node:fs";
import { join } from "node:path";

export default async ({ p, shot, sleep, phone, home }) => {
  if (phone) return console.log("browser: desktop only");
  const warnings = [];
  p.on("console", (m) => m.type() === "warning" && warnings.push(m.text().slice(0, 160)));
  const { W } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  // A pane takes the keyboard on any press in it; a preview has no header symbol to press (its
  // address row is the header), so the press goes to the pane itself.
  const focusPane = (sel) => p.locator(sel).first().dispatchEvent("pointerdown");
  await p.evaluate((id) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: id };
    localStorage.setItem(key, JSON.stringify(cur));
  }, W["customer-portal-redesign-2026"]);
  await p.reload();
  await sleep(2500);
  // Leftovers of an earlier run: close them (⌘W closes the focused pane).
  for (let i = 0; i < 6 && (await p.locator(".na-pane:has(.na-browser)").count()); i++) {
    await focusPane(".na-pane:has(.na-browser)");
    await p.keyboard.press("Meta+w");
    await sleep(500);
  }
  await p.locator(".na-pane .na-pane__symbol").first().click();
  await p.keyboard.press("Meta+\\");
  await sleep(900);
  await p.getByRole("button", { name: "Preview" }).last().click();
  await sleep(1500);
  // Zoom the new pane (⌘↩) so the frame is seen at a working size.
  await focusPane(".na-pane:has(.na-browser)");
  await p.keyboard.press("Meta+Enter");
  await sleep(1200);
  await shot("01-preview");
  // The address row: BrowserFrame keeps the origin and lets the path change.
  const address = p.locator(".na-browser input").first();
  await address.click();
  await address.fill("/docs");
  await p.keyboard.press("Enter");
  await sleep(2000);
  await shot("02-path");
  const src = await p.locator(".na-browser iframe").first().getAttribute("src");
  await p.keyboard.press("Escape");
  await focusPane(".na-pane:has(.na-browser)");
  await p.keyboard.press("Meta+Enter");
  await sleep(500);
  await p.keyboard.press("Meta+w");
  await sleep(500);
  console.log(`browser: frame src ${src}; panes left ${await p.locator(".na-browser").count()}; warnings: ${warnings.length ? warnings.join(" | ") : "none"}`);
};
