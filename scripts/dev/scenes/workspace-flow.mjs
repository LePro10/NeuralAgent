// The workspace, driven by hand: split, the launcher of an empty pane, zoom, a divider drag, swap
// and edge drop by dragging a header, rename in place, the Chat/Terminal switch, closing a live
// agent (with its confirm), "New agent" from the bar, ⌘N, the "Add workspace" dialog and a narrow
// window. Prints `check <what> ok|FAIL` lines and the console's errors and warnings.
// Each run starts from a fresh two-agent workspace ("wall-2", fake agents only).
//   node scripts/dev/shot.mjs workspace-flow --devices desk
import { connect } from "../lib.mjs";
import { makeWall, openWorkspace } from "./workspace-wall.mjs";

export default async ({ p, shot, sleep, phone, home }) => {
  if (phone) return;
  const logs = [];
  p.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") logs.push(`${m.type()}: ${m.text().slice(0, 200)}`);
  });
  p.on("pageerror", (e) => logs.push(`pageerror: ${String(e).slice(0, 200)}`));

  // A fresh "wall-2": remove the last run's (its agents stop with it).
  const c = await connect(home, { name: "flow", subscribe: true });
  await sleep(300);
  const old = c.state()?.workspaces?.find((w) => w.name === "wall-2");
  if (old) await c.req("workspace_remove", { id: old.id });
  c.close();
  const wid = await makeWall(home, 2);
  await openWorkspace(p, wid, sleep);

  const mod = "Meta";
  const panes = p.locator(".na-pane");
  const count = () => panes.count();
  const titles = () => p.locator(".na-pane__title").allTextContents();
  const check = (what, ok, detail = "") => console.log(`check ${what} ${ok ? "ok" : "FAIL"} ${detail}`);
  const drag = async (from, to, steps = 14) => {
    await p.mouse.move(from.x, from.y);
    await p.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await p.mouse.move(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
      await sleep(16);
    }
  };
  const fillOf = async (i) => {
    const b = await panes.nth(i).locator(".na-pane__symbol").boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  check("two panes", (await count()) === 2, String(await count()));
  await shot("01-two");

  // Split right with ⌘D: an empty pane, its launcher focused.
  await panes.nth(0).locator(".na-pane__fill").click();
  await p.keyboard.press(`${mod}+d`);
  await sleep(700);
  check("split ⌘D", (await count()) === 3, String(await count()));
  const launcher = p.locator(".na-launch");
  check("launcher shown", (await launcher.count()) === 1);
  await shot("02-launcher");

  // Start the fake "Gemini" there: a press on an agent starts it at once (no prompt field).
  await launcher.getByRole("button", { name: "Start Gemini" }).click();
  await sleep(1800);
  check("launcher starts the agent", (await launcher.count()) === 0 && (await count()) === 3, (await titles()).join(" | "));
  await shot("03-started");

  // Zoom by a header double-click, back with ⌘Enter.
  await panes.nth(0).locator(".na-pane__fill").dblclick();
  await sleep(500);
  check("zoom by double-click", (await p.locator(".na-tile[data-zoomed]").count()) === 1);
  await shot("04-zoomed");
  await p.keyboard.press(`${mod}+Enter`);
  await sleep(500);
  check("restore by ⌘Enter", (await p.locator(".na-tile[data-zoomed]").count()) === 0);

  // Drag the first divider by 120 px.
  const div = p.locator(".na-divider").first();
  const before = Number(await div.getAttribute("aria-valuenow"));
  const db = await div.boundingBox();
  await drag({ x: db.x + db.width / 2, y: db.y + db.height / 2 }, { x: db.x + db.width / 2 - 120, y: db.y + db.height / 2 });
  await shot("05-divider-drag");
  await p.mouse.up();
  await sleep(700);
  const after = Number(await p.locator(".na-divider").first().getAttribute("aria-valuenow"));
  check("divider drag", after < before, `${before} → ${after}`);
  await p.locator(".na-divider").first().dblclick();
  await sleep(600);
  const even = Number(await p.locator(".na-divider").first().getAttribute("aria-valuenow"));
  const cells = await p.locator(".na-divider").first().evaluate((d) => d.closest(".na-split").querySelectorAll(":scope > .contents > .na-split__cell").length);
  check("divider double-click evens out", Math.abs(even - 100 / cells) <= 1, `${even} of ${cells}`);

  // Swap: drag the first header onto the middle of the second pane.
  const t0 = await titles();
  const b1 = await panes.nth(1).boundingBox();
  await drag(await fillOf(0), { x: b1.x + b1.width / 2, y: b1.y + b1.height / 2 });
  await sleep(150);
  await shot("06-swap-hint");
  await p.mouse.up();
  await sleep(700);
  const t1 = await titles();
  check("swap by drag", t1[0] === t0[1] && t1[1] === t0[0], `${t0.join(" | ")} → ${t1.join(" | ")}`);

  // Edge drop: the first pane onto the bottom edge of the last one.
  const bl = await panes.nth(2).boundingBox();
  await drag(await fillOf(0), { x: bl.x + bl.width / 2, y: bl.y + bl.height - 12 });
  await sleep(150);
  await shot("07-edge-hint");
  await p.mouse.up();
  await sleep(700);
  check("edge drop splits down", (await p.locator(".na-divider[aria-orientation=horizontal]").count()) >= 1 && (await count()) === 3);

  // Rename in place (double-click the title).
  const read = panes.nth(0).locator(".fg-inline-edit__read");
  await read.dblclick();
  await sleep(300);
  await p.keyboard.press(`${mod}+a`);
  await p.keyboard.type("Renamed agent");
  await p.keyboard.press("Enter");
  await sleep(800);
  check("rename in place", (await titles()).includes("Renamed agent"), (await titles()).join(" | "));

  // Chat ⇄ Terminal on the Claude pane.
  const claude = p.locator(".na-pane", { has: p.locator("[data-tour=view-switch]") }).first();
  if (await claude.count()) {
    await claude.locator(".na-pane__fill").click();
    await sleep(300);
    await claude.getByRole("radio", { name: "Terminal" }).click();
    await sleep(900);
    check("switch to terminal", (await claude.locator(".xterm").count()) === 1);
    await shot("08-terminal");
    await claude.getByRole("radio", { name: "Chat" }).click();
    await sleep(900);
    check("switch back to chat", (await claude.locator(".xterm").count()) === 0);
  } else check("view switch present", false);

  // The More menu.
  await panes.nth(0).locator(".na-pane__fill").click();
  await panes.nth(0).getByRole("button", { name: "More" }).click();
  await sleep(400);
  check("more menu", (await p.getByRole("menuitem", { name: /^Rename/ }).count()) === 1);
  await shot("09-more");
  // Rename from the menu: the title's editor opens and keeps the keyboard.
  await p.getByRole("menuitem", { name: /^Rename/ }).click();
  await sleep(400);
  const editing = await p.evaluate(() => document.activeElement?.classList.contains("fg-inline-edit__input") ?? false);
  await p.keyboard.press(`${mod}+a`);
  await p.keyboard.type("Menu renamed");
  await p.keyboard.press("Enter");
  await sleep(800);
  check("rename from the menu", editing && (await titles()).includes("Menu renamed"), `${editing} ${(await titles()).join(" | ")}`);

  // Close a live agent: the confirm, Cancel keeps it, then "Stop and close".
  const n0 = await count();
  await panes.nth(0).getByRole("button", { name: "Stop and close" }).click();
  await sleep(500);
  const dialog = p.getByRole("alertdialog");
  check("close asks", (await dialog.count()) === 1);
  await shot("10-close-confirm");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await sleep(500);
  check("cancel keeps the pane", (await count()) === n0);
  await panes.nth(0).getByRole("button", { name: "Stop and close" }).click();
  await sleep(500);
  await p.getByRole("alertdialog").getByRole("button", { name: "Stop and close" }).click();
  await sleep(900);
  check("stop and close", (await count()) === n0 - 1, String(await count()));

  // New agent from the bar: it splits the focused pane.
  const n1 = await count();
  await p.locator("[data-tour=new-agent]").click();
  await sleep(400);
  await shot("11-new-agent-menu");
  await p.getByRole("menuitem", { name: "Gemini", exact: true }).click();
  await sleep(1500);
  check("new agent from the bar", (await count()) === n1 + 1, String(await count()));

  // ⌘N: a new empty pane with the launcher; ⌘W closes it again (no confirm for an empty pane).
  await p.keyboard.press(`${mod}+n`);
  await sleep(600);
  check("⌘N opens a launcher", (await launcher.count()) === 1 && (await count()) === n1 + 2);
  await p.keyboard.press(`${mod}+w`);
  await sleep(600);
  check("⌘W closes the empty pane", (await count()) === n1 + 1);

  // Stop from the menu: "The agent has stopped" with Restart, no exit code.
  const byTitle = (t) => p.locator(".na-pane", { has: p.locator(".na-pane__title", { hasText: t }) }).first();
  const gem = byTitle("Gemini");
  await gem.locator(".na-pane__symbol").click();
  await gem.getByRole("button", { name: "More" }).click();
  await sleep(400);
  await p.getByRole("menuitem", { name: "Stop", exact: true }).click();
  await sleep(1500);
  const ended = await gem.locator(".na-pane__ended").textContent().catch(() => "");
  check("stopped says so", /The agent has stopped/.test(ended) && /Restart/.test(ended) && !/\d/.test(ended), ended);
  await shot("12-stopped");
  await gem.locator(".na-pane__ended").getByRole("button", { name: "Restart" }).click();
  await sleep(1500);
  check("restart", (await gem.locator(".na-pane__ended").count()) === 0);

  // A crash: the agent's process exits with code 3 by itself.
  const d = await connect(home, { name: "flow", subscribe: true });
  await sleep(300);
  const victim = Object.values(d.state().sessions).find((x) => x.workspace_id === wid && x.alive && x.title === "Migrate the checkout form");
  if (victim) await d.req("term_write", { sid: victim.id, data: "exit 3\r" });
  d.close();
  await sleep(1500);
  const crashed = await byTitle("Migrate the checkout form").locator(".na-pane__ended").textContent().catch(() => "");
  // The header's "Failed" and the red rim say it; the banner adds only why (or how on) and Restart.
  check("crash offers restart once", /Restart/.test(crashed) && !/crashed|neuralagentd|\//.test(crashed), crashed);
  await shot("13-crashed");

  // The "Add workspace" dialog.
  await p.getByRole("button", { name: "Add workspace" }).first().click();
  await sleep(700);
  check("add workspace dialog", (await p.getByRole("dialog").count()) === 1);
  await shot("14-add-workspace");
  await p.keyboard.press("Escape");
  await sleep(400);

  // A narrow window, then a wide one.
  await p.setViewportSize({ width: 900, height: 700 });
  await sleep(700);
  await shot("15-narrow");
  const bar = await p.evaluate(() => {
    const s = document.querySelector(".na-bar__slot");
    return s ? { scroll: s.scrollWidth, width: s.clientWidth } : null;
  });
  check("narrow bar fits", bar && bar.scroll <= bar.width + 1, JSON.stringify(bar));
  await p.setViewportSize({ width: 1920, height: 1080 });
  await sleep(700);
  await shot("16-wide");

  console.log(`console: ${logs.length} errors/warnings`);
  for (const l of [...new Set(logs)].slice(0, 15)) console.log("  " + l);
};
