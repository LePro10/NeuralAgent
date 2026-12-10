// Panes whose content has its own toolbar (W8, W9): a preview (the address row is the pane's
// header, the pane's capsule at its end) and the files (the path row is the header). Opens each
// from an empty pane's launcher, zooms it by a double-click on the row's empty space, shoots, and
// closes it again (⌘W), so it can run again on the same home. Desktop only.
// Seed first (env.mjs up --seed). Usage: node scripts/dev/shot.mjs workspace-hosted --devices desk
import { readFileSync } from "node:fs";
import { join } from "node:path";

export default async ({ p, shot, sleep, phone, home }) => {
  if (phone) return console.log("workspace-hosted: desktop only");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  p.on("console", (m) => m.type() === "error" && !/Could not connect|Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 160)));
  const { W } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  await p.evaluate((id) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: id };
    localStorage.setItem(key, JSON.stringify(cur));
  }, W["customer-portal-redesign-2026"]);
  await p.reload();
  await sleep(2600);
  // Leftovers of an earlier run (hosted panes, launchers): focus each by its row and close it.
  const leftovers = p.locator(".na-pane[data-hosted], .na-pane:has(.na-launch)");
  const closeFocused = async () => {
    await p.keyboard.press("Meta+w");
    await sleep(500);
    // Never stop a running agent by mistake: a confirmation here means the wrong pane had focus.
    const cancel = p.getByRole("button", { name: "Cancel" });
    if (await cancel.count()) {
      await cancel.click();
      console.log("FAIL: ⌘W reached an agent's pane");
    }
  };
  for (let i = 0; i < 8 && (await leftovers.count()); i++) {
    await sleep(500);
    const b = await leftovers.first().boundingBox();
    if (!b) break;
    await p.mouse.click(b.x + 24, b.y + 20);
    await closeFocused();
  }
  const open = async (what) => {
    await p.locator(".na-pane .na-pane__symbol").first().click();
    await p.keyboard.press("Meta+\\");
    await sleep(900);
    await p.locator(".na-pane:has(.na-launch)").last().getByRole("button", { name: what }).click();
    await sleep(1500);
  };
  const row = (sel) => p.locator(`.na-pane[data-hosted] ${sel}`).first();
  /** A point on the row's empty space: right of the address field (a preview), else left of the pane's capsule. */
  const emptySpot = async (sel) => {
    const r = await row(sel).boundingBox();
    const field = p.locator(".na-pane[data-hosted] .fg-browser__address");
    const address = (await field.count()) ? await field.first().boundingBox() : null;
    if (address) return { x: address.x + address.width + 6, y: r.y + r.height / 2 };
    const cap = await p.locator(".na-pane[data-hosted] .na-pane__actions").first().boundingBox();
    return { x: (cap ? cap.x : r.x + r.width) - 14, y: r.y + r.height / 2 };
  };

  for (const [name, button, sel] of [["browser", "Preview", ".fg-browser__toolbar"], ["files", "Files", ".na-files__head"]]) {
    await open(button);
    const hosted = await p.locator(".na-pane[data-hosted]").count();
    console.log(`${name}: hosted panes ${hosted}, own header rows ${await p.locator(".na-pane[data-hosted] .na-pane__head").count()}`);
    await shot(`${name}-01-pane`);
    // Double-click the row's empty space: the pane zooms.
    const spot = await emptySpot(sel);
    await p.mouse.dblclick(spot.x, spot.y);
    await sleep(900);
    console.log(`${name}: zoomed by the row ${await p.locator(".na-tile[data-zoomed] .na-pane[data-hosted]").count() === 1}`);
    await p.mouse.move(spot.x, spot.y);
    await sleep(400);
    await shot(`${name}-02-zoomed`);
    await shot(`${name}-03-row`, { clip: { x: 0, y: 40, width: 1440, height: 70 } });
    await p.keyboard.press("Meta+Enter");
    await sleep(700);
    const after = await emptySpot(sel);
    await p.mouse.click(after.x, after.y);
    await closeFocused();
  }
  console.log(`hosted panes left ${await p.locator(".na-pane[data-hosted]").count()}; console ${errors.length ? errors.join(" | ") : "clean"}`);
};
