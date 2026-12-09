// The changes sheet (components/ChangesSheet.tsx): a workspace's git changes in the kit's
// ChangesList, one file opened to its diff. Needs the demo repo from `files.mjs --make <home>`
// (api-server has a changed and a new file). Desktop: the workspace bar's branch button opens it
// (a drawer from the trailing edge); phone: Projects → api-server → Changes (a bottom sheet).
// Prints Fluid Goo dev warnings (glass in glass …) seen on the way.
// Usage: node scripts/dev/shot.mjs changes
import { readFileSync } from "node:fs";
import { join } from "node:path";

export default async ({ p, shot, sleep, tap, phone, home }) => {
  const warn = [];
  p.on("console", (m) => m.type() === "warning" && warn.push(m.text().slice(0, 160)));
  const { W } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const ws = W["api-server"];
  await sleep(2000);
  if (phone) {
    await p.evaluate((h) => (location.hash = h), `#/project/${ws}`);
    await sleep(1400);
    await tap(p.locator(".fg-setting__label", { hasText: /^Changes$/ }).first());
  } else {
    await p.evaluate((id) => {
      const key = "neuralagent.ui";
      const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
      cur.state = { ...cur.state, workspace: id };
      localStorage.setItem(key, JSON.stringify(cur));
    }, ws);
    await p.reload();
    await sleep(2500);
    await p.getByRole("button", { name: /Show changes$/ }).first().click();
  }
  await sleep(1400);
  await shot("01-list");
  const row = p.locator(".fg-cc-changes__toggle, .fg-cc-changes button").filter({ hasText: "files.rs" }).first();
  if (await row.count()) {
    if (phone) await tap(row);
    else await row.click();
    await sleep(1500);
    await shot("02-diff");
  } else console.log("changes: no files.rs row");
  // The folder picker (FolderBrowser.tsx): "Change folder" on a project (phone) or a sidebar
  // workspace (desktop), on a device without a native picker.
  await p.keyboard.press("Escape");
  await sleep(700);
  try {
    if (phone) {
      // Escape closed the sheet already (Back would leave the project page).
      await tap(p.getByRole("button", { name: /^More for/ }).first());
      await sleep(700);
      await tap(p.getByText("Change folder", { exact: true }).first());
    } else {
      await p.locator(".fg-nav__item", { hasText: "api-server" }).first().click({ button: "right" });
      await sleep(600);
      await p.getByRole("menuitem", { name: /Change folder/ }).first().click();
    }
    await sleep(1800);
    await shot("03-folder-picker");
    const folder = p.locator(".fg-tree [role=treeitem]", { hasText: "Documents" }).first();
    if (await folder.count()) {
      await folder.click();
      await sleep(900);
      await shot("04-folder-picked");
    }
  } catch (e) {
    console.log(`changes: no folder picker (${e.message.split("\n")[0]})`);
  }
  if (warn.length) console.log(`changes: warnings\n  ${warn.slice(0, 6).join("\n  ")}`);
};
