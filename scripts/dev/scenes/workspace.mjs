// The workspace view: split panes (Gemini + Claude), the focused pane, a pane's Chat/Terminal
// switch, the launcher of an empty pane, the "New agent" menu (desktop) and the "+" sheet and
// agent chips (phones).
// Seed first (env.mjs up --seed). Usage: node scripts/dev/shot.mjs workspace
import { readFileSync } from "node:fs";
import { join } from "node:path";

export default async ({ p, shot, sleep, tap, phone, home }) => {
  const { W } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  // Open the two-agent workspace directly (the sidebar may be collapsed).
  await p.evaluate((id) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: id };
    localStorage.setItem(key, JSON.stringify(cur));
  }, W["customer-portal-redesign-2026"]);
  await p.reload();
  await sleep(2500);
  if (phone) {
    await shot("01-workspace");
    await shot("01b-top", { clip: { x: 0, y: 0, width: 390, height: 150 } });
    const chip = p.locator('[role=tab]:has-text("Migrate")').first();
    if (await chip.count()) { await chip.scrollIntoViewIfNeeded(); await sleep(300); await tap(chip); await sleep(1200); await shot("02-other-agent"); }
    await tap(p.getByRole("button", { name: "New agent" }).first());
    await sleep(1000);
    await shot("03-new-agent");
    return;
  }
  // Desktop (the scripted interactions live in workspace-flow.mjs; the 16-pane wall in
  // workspace-wall.mjs).
  const symbols = p.locator(".na-pane .na-pane__symbol");
  if ((await symbols.count()) > 1) {
    await symbols.nth(0).click();
    await sleep(700);
    await shot("01-first-focused");
    await symbols.nth(1).click();
    await sleep(700);
    await shot("02-second-focused");
    await shot("02b-bar", { clip: { x: 0, y: 0, width: 1440, height: 100 } });
    const pane = p.locator(".na-pane", { has: p.locator("[data-tour=view-switch]") }).first();
    const sw = pane.locator("[data-tour=view-switch]");
    if (await pane.count()) {
      await pane.locator(".na-pane__symbol").click();
      await sw.getByRole("radio", { name: "Chat" }).click();
      await sleep(1200);
      await shot("04-chat");
      await shot("04b-bar", { clip: { x: 0, y: 0, width: 1440, height: 100 } });
      await sw.getByRole("radio", { name: "Terminal" }).click();
      await sleep(500);
    }
    // An empty pane is a launcher (split down, ⌘\); ⌘W closes it again.
    await symbols.nth(1).click();
    await p.keyboard.press("Meta+\\");
    await sleep(900);
    await shot("05-launcher");
    await p.keyboard.press("Meta+w");
    await sleep(500);
  } else {
    await shot("01-workspace");
  }
  await p.locator("[data-tour=new-agent]").click();
  await sleep(700);
  await shot("03-new-agent");
};
