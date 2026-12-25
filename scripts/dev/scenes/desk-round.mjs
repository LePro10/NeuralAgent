// The desktop details of the 2026-12-10 audit (research-local/round-2026-12-10/audit.md), one step
// per finding, each with a probe line (what lies under a toast, which focus mark shows, how far a
// corner sits from its card) and stills. Desktop only. Seed first (env.mjs up --seed).
//
//   node scripts/dev/shot.mjs desk-round [steps…] [sys] --devices desk [--dpr 2]
//
// Steps: toast (A1: agent toasts over a hovered pane, the New agent menu, Settings, three at once,
// the sidebar tucked away), rclick (A2: right-click a sidebar workspace and a tab), corners (A9,
// A10: pane and sidebar-foot corners, the terminal's scrollbar, A11), failed (A13), pages (A11,
// A15, A16, A24, A31: Agents and Usage, the Agents row menu and Esc), tabs (A29), stall (W5: frame
// times of a tab switch to a tab with a chat, five runs). `sys` drops `corner-shape` (the Mac
// app's system WebKit draws round corners). Chromium with its real scrollbars (Windows):
// `NA_SCROLLBARS=1 node scripts/dev/shot.mjs desk-round pages --engine chromium`.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { daemonBin } from "../lib.mjs";
import { frames, makeWall, openWorkspace } from "./workspace-wall.mjs";

/** What a visible toast covers: the controls under five points of it (none is right). */
const underToast = (p) =>
  p.evaluate(() => {
    const control = "button, a[href], input, textarea, select, [role=button], [role=tab], [role=menuitem], [role=toolbar], [role=dialog], .na-pane__head";
    const out = [];
    for (const t of document.querySelectorAll(".fg-toast")) {
      const b = t.getBoundingClientRect();
      if (b.width < 2 || getComputedStyle(t).opacity === "0" || t.dataset.state === "closed") continue;
      const hits = new Set();
      for (const [x, y] of [[b.x + 8, b.y + 8], [b.right - 8, b.y + 8], [b.x + b.width / 2, b.y + b.height / 2], [b.x + 8, b.bottom - 8], [b.right - 8, b.bottom - 8]]) {
        const hit = document.elementsFromPoint(x, y).find((e) => !e.closest(".fg-toaster"));
        const c = hit?.closest(control);
        if (c) hits.add((c.getAttribute("aria-label") || c.textContent || c.tagName).trim().replace(/\s+/g, " ").slice(0, 32));
      }
      out.push({ at: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], behind: t.classList.contains("is-behind"), under: [...hits] });
    }
    return out;
  });

/** The focus or context mark an element shows: outline/box-shadow colour alpha, radius. */
const markOf = (p, sel) =>
  p.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    const alpha = (c) => (c.startsWith("rgba") ? Number(c.split(",")[3].replace(")", "")) : c === "transparent" ? 0 : 1);
    return {
      el: `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join(".")}`,
      outline: cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) === 0 ? "none" : `${cs.outlineWidth} a=${alpha(cs.outlineColor)}`,
      shadow: cs.boxShadow === "none" ? "none" : cs.boxShadow.slice(0, 60),
      fill: cs.backgroundColor,
      radius: cs.borderTopLeftRadius,
    };
  }, sel);

/** Inner box vs its rounded container: the gap to the container's edge and both radii. */
const corner = (p, outer, inner) =>
  p.evaluate(({ outer, inner }) => {
    const o = document.querySelector(outer);
    const i = inner && (o?.querySelector(inner) ?? document.querySelector(inner));
    if (!o || !i) return null;
    const a = o.getBoundingClientRect();
    const b = i.getBoundingClientRect();
    const r = (el) => getComputedStyle(el).borderTopLeftRadius + " " + (getComputedStyle(el).cornerShape ?? "");
    return { gap: { l: Math.round(b.left - a.left), r: Math.round(a.right - b.right), t: Math.round(b.top - a.top), b: Math.round(a.bottom - b.bottom) }, outer: r(o), inner: r(i) };
  }, { outer, inner });

export default async ({ p, shot, sleep, phone, home, args, req }) => {
  if (phone) return console.log("desk-round: desktop only");
  const steps = args.filter((a) => a !== "sys");
  const want = (k) => !steps.length || steps.includes(k);
  const log = (k, v) => console.log(`${k} ${typeof v === "string" ? v : JSON.stringify(v)}`);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const D = daemonBin();
  const hook = (sid, ev, payload) => req("term_write", { sid, data: `echo '${JSON.stringify(payload)}' | ${D} hook ${ev}\r` });
  // An agent outside the workspace on screen finishes (or asks): the alert toast.
  const alert = async (sid, kind = "Stop") => {
    await hook(sid, "UserPromptSubmit", { prompt: "Again" });
    await sleep(700);
    await hook(sid, kind, kind === "Stop" ? { last_assistant_message: "Done." } : { tool_name: "Bash" });
  };
  const sys = async () => {
    if (!args.includes("sys")) return;
    await p.evaluate(() => {
      const s = document.createElement("style");
      s.textContent = ":root{--fg-corner-shape:round!important;--fg-corner-scale:1!important}";
      document.head.append(s);
    });
  };
  // The one-time usage notice has its own scene (toasts): here only the agents' toasts.
  await p.evaluate(() => localStorage.setItem("na-usage-notice", "1"));
  await openWorkspace(p, W["customer-portal-redesign-2026"], sleep);
  await sys();

  if (want("toast")) {
    const pane = p.locator(".na-pane").last();
    const b = await pane.boundingBox();
    await p.mouse.move(b.x + b.width - 60, b.y + 20);
    await alert(S.docs);
    await sleep(900);
    log("a1 hover pane: toasts", await underToast(p));
    await shot("a1-01-hover");
    await sleep(5000);
    await p.getByRole("button", { name: "New agent" }).first().click();
    await sleep(500);
    await alert(S.api, "PermissionRequest");
    await sleep(900);
    log("a1 new agent menu: toasts", await underToast(p));
    await shot("a1-02-menu");
    await p.keyboard.press("Escape");
    await sleep(5000);
    await p.locator('[aria-label$=", settings"]').first().click();
    await sleep(900);
    await alert(S.docs);
    await sleep(900);
    log("a1 settings: toasts", await underToast(p));
    await shot("a1-03-settings");
    await p.keyboard.press("Escape");
    await sleep(5000);
    await alert(S.docs);
    await sleep(500);
    await alert(S.api, "PermissionRequest");
    await sleep(500);
    await alert(S.docs);
    await sleep(900);
    log("a1 three: toasts", await underToast(p));
    await shot("a1-04-three");
    await sleep(6500);
    const toggle = () => p.locator(".fg-shell__toggle").first().click();
    await toggle();
    await sleep(800);
    log("a1 sidebar collapsed", await p.evaluate(() => document.querySelector(".na-desk")?.classList.contains("is-sidebar-collapsed")));
    await p.mouse.move(1300, 90);
    await alert(S.docs);
    await sleep(900);
    log("a1 sidebar tucked away: toasts", await underToast(p));
    await shot("a1-05-collapsed");
    await toggle();
    await sleep(6000);
  }

  if (want("rclick")) {
    const side = { x: 0, y: 150, width: 300, height: 330 };
    const row = p.locator('[data-value]:has-text("api-server")').first();
    await row.click({ button: "right" });
    await sleep(450);
    log("a2 sidebar row, menu open", await markOf(p, "[data-fg-context-open]"));
    await shot("a2-01-side-rclick", { clip: side });
    await p.keyboard.press("Escape");
    await sleep(450);
    log("a2 sidebar row after Escape", await markOf(p, ":focus"));
    await shot("a2-02-side-esc", { clip: side });
    await row.click({ button: "right" });
    await sleep(450);
    await p.mouse.click(900, 500);
    await sleep(450);
    log("a2 sidebar row after a click away", await markOf(p, ":focus"));
    const bar = { x: 280, y: 0, width: 700, height: 90 };
    // The tab strip is there from the second tab on.
    if (!(await p.locator("[role=tab]").count())) {
      await p.keyboard.press("Meta+t");
      await sleep(900);
      await p.getByRole("button", { name: "Empty tab" }).click();
      await sleep(900);
    }
    await p.locator("[role=tab]").first().click({ button: "right" });
    await sleep(450);
    log("a2 tab, menu open", await markOf(p, "[role=tab][data-na-context]"));
    await shot("a2-03-tab-rclick", { clip: bar });
    await p.keyboard.press("Escape");
    await sleep(450);
    await shot("a2-04-tab-esc", { clip: bar });
  }

  if (want("corners")) {
    // Scrollback for the terminal's scrollbar (A11).
    await req("term_write", { sid: S.api, data: 'for i in $(seq 1 300); do echo "line $i of the long output"; done\r' });
    await openWorkspace(p, W["api-server"], sleep);
    await sys();
    const pane = p.locator(".na-pane").first();
    const b = await pane.boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + 20);
    await sleep(400);
    log("a9 pane vs its capsule", await corner(p, ".na-pane", ".na-pane__group"));
    log("a9 pane light", await p.evaluate(() => {
      const l = document.querySelector(".na-pane .fg-ai-light");
      return l ? { cls: l.className, r: getComputedStyle(l).getPropertyValue("--fg-ai-r"), veil: l.querySelector(".fg-ai-light__veil") && getComputedStyle(l.querySelector(".fg-ai-light__veil")).borderTopLeftRadius } : null;
    }));
    const c = (x, y) => ({ x: Math.max(0, x), y: Math.max(0, y), width: 120, height: 90 });
    await shot("a9-01-tr", { clip: c(b.x + b.width - 120, b.y - 10) });
    await shot("a9-02-tl", { clip: c(b.x - 10, b.y - 10) });
    await shot("a9-03-br", { clip: c(b.x + b.width - 110, b.y + b.height - 80) });
    log("a10 sidebar vs account row", await corner(p, ".fg-shell__sidebar-panel, .fg-shell__sidebar", ".na-account"));
    const acc = await p.locator(".na-account").boundingBox();
    await p.mouse.move(acc.x + acc.width / 2, acc.y + acc.height / 2);
    await sleep(300);
    log("a10 account row", await markOf(p, ".na-account"));
    await shot("a10-01-account-hover", { clip: { x: 0, y: acc.y - 40, width: 280, height: acc.height + 60 } });
    // A11: the terminal's scrollbar after a wheel turn (xterm shows it while you scroll).
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await p.mouse.wheel(0, -400);
    await sleep(250);
    await shot("a11-01-term-edge", { clip: { x: b.x + b.width - 90, y: b.y + b.height / 2 - 120, width: 100, height: 240 } });
    await sleep(1500);
    await shot("a11-02-term-edge-rest", { clip: { x: b.x + b.width - 90, y: b.y + b.height / 2 - 120, width: 100, height: 240 } });
    await shot("a9-04-wall");
  }

  if (want("failed")) {
    // `crash`: the failed agent's process ends too (the pane's banner with Restart).
    if (args.includes("crash")) await req("session_stop", { id: S.portal2 }).catch(() => {});
    await openWorkspace(p, W["customer-portal-redesign-2026"], sleep);
    await p.locator("[role=tab]").first().click();
    await sleep(1200);
    const failed = p.locator('.na-pane[data-attention="failed"]').first();
    const fb = await failed.boundingBox().catch(() => null);
    if (fb) {
      await shot("a13-01-failed", { clip: { x: fb.x - 8, y: fb.y - 8, width: fb.width + 16, height: fb.height + 16 } });
      log("a13 failed pane says", await failed.evaluate((el) => ({ status: el.querySelector(".na-pane__status")?.textContent ?? null, banner: el.querySelector(".na-pane__ended")?.textContent ?? null, body: (el.querySelector(".na-pane__body")?.innerText ?? "").slice(0, 160) })));
    } else log("a13", "no failed pane on screen");
  }

  if (want("pages")) {
    // `wall`: nine more agents (a wall workspace), so the board is long enough to scroll (A16, A31).
    if (args.includes("wall")) await makeWall(home, 9);
    await p.locator('nav [aria-label="Agents"], nav :text-is("Agents")').first().click();
    await sleep(1400);
    await shot("p-01-agents");
    log("a31 agents columns", await p.evaluate(() => [...document.querySelectorAll(".na-page .fg-card, .na-page [class*=card]")].slice(0, 6).map((e) => { const r = e.getBoundingClientRect(); return [e.className.split(" ")[0], Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })));
    log("a11 page scrollbar", await p.evaluate(() => { const e = document.querySelector(".na-page"); return e ? { bar: e.offsetWidth - e.clientWidth, sw: getComputedStyle(e).scrollbarWidth, color: getComputedStyle(e).scrollbarColor } : null; }));
    await p.mouse.move(900, 500);
    await p.mouse.wheel(0, 420);
    await sleep(500);
    await shot("p-02-agents-scrolled");
    log("a16 section headings", await p.evaluate(() => [...document.querySelectorAll(".na-board .na-list__heading")].map((h) => [h.textContent, Math.round(h.getBoundingClientRect().y)])));
    await p.mouse.wheel(0, 4000);
    await sleep(500);
    await shot("p-02b-agents-end");
    await p.mouse.wheel(0, -2000);
    await sleep(400);
    // A row's menu button comes with the pointer.
    await p.locator(".na-page .na-agent-row").first().hover();
    const more = p.locator(".na-page .na-agent-row__more").getByRole("button").first();
    if (await more.count()) {
      await more.click();
      await sleep(500);
      await p.keyboard.press("Escape");
      await sleep(500);
      log("a15 row menu after Escape: open menus", await p.locator("[role=menu]").count());
      await shot("p-03-agents-rowmenu-esc");
      await p.mouse.click(1300, 860);
      await sleep(300);
    } else log("a15", "no row menu button found");
    await p.locator('nav [aria-label="Usage"], nav :text-is("Usage")').first().click();
    await sleep(1800);
    await shot("p-04-usage");
    log("a24 usage card vs range switch", await corner(p, ".na-page .fg-card:has(.fg-segmented)", ".fg-segmented"));
    await p.mouse.move(900, 500);
    await p.mouse.wheel(0, 600);
    await sleep(500);
    await shot("p-05-usage-scrolled");
  }

  if (want("tabs")) {
    await openWorkspace(p, W["customer-portal-redesign-2026"], sleep);
    const bar = { x: 280, y: 0, width: 1160, height: 70 };
    await shot("a29-01-tabs", { clip: bar });
    await p.keyboard.press("Meta+t");
    await sleep(700);
    await p.getByRole("button", { name: "Empty tab" }).click();
    await sleep(900);
    const tab = p.locator("[role=tab]").last();
    await tab.dblclick().catch(() => {});
    await sleep(500);
    const field = p.getByRole("dialog").getByRole("textbox").first();
    if (await field.count()) {
      await field.fill("A very long tab name for the checkout redesign follow-up work");
      await p.keyboard.press("Enter");
      await sleep(700);
    }
    await shot("a29-02-long", { clip: bar });
    await tab.hover();
    await sleep(300);
    await shot("a29-03-long-hover", { clip: bar });
    log("a29 tab", await tab.evaluate((el) => ({ w: Math.round(el.getBoundingClientRect().width), close: !!el.querySelector("[data-close]") })));
    // A14: two agents nobody named, side by side (both are called "Gemini").
    await p.getByRole("button", { name: "Start Gemini" }).first().click().catch((e) => log("a14", e.message.split("\n")[0]));
    await sleep(1500);
    await p.keyboard.press("Meta+d");
    await sleep(900);
    await p.getByRole("button", { name: "Start Gemini" }).first().click().catch((e) => log("a14", e.message.split("\n")[0]));
    await sleep(2000);
    log("a14 titles", await p.evaluate(() => [...document.querySelectorAll(".na-pane__head")].map((h) => h.textContent?.replace(/\s+/g, " ").trim().slice(0, 40))));
    await shot("a14-01-twins", { clip: { x: 260, y: 50, width: 1180, height: 120 } });
    // Close it by its close button (the tab in front shows one).
    await tab.locator("[data-close]").click().catch((e) => log("a29 close", e.message.split("\n")[0]));
    await sleep(500);
    const confirm = p.getByRole("dialog").getByRole("button", { name: "Stop and close" });
    if (await confirm.count()) await confirm.click();
    await sleep(600);
    log("a29 tabs left", await p.locator("[role=tab]").count());
  }

  if (want("pulse")) {
    // A failed pane's one red pulse must not replay when its tab comes back.
    await openWorkspace(p, W["customer-portal-redesign-2026"], sleep);
    const tabs = p.locator("[role=tab]");
    if ((await tabs.count()) < 2) {
      await p.keyboard.press("Meta+t");
      await sleep(700);
      await p.getByRole("button", { name: "Empty tab" }).click();
      await sleep(1200);
    }
    const light = () => p.evaluate(() => document.querySelector('.na-pane[data-attention="failed"] > .fg-ai-light--edge')?.className ?? "no failed pane");
    // Load the page on the other tab, so the failed pane mounts for the first time on the switch.
    await tabs.last().click();
    await sleep(600);
    await p.reload();
    await sleep(2600);
    await tabs.first().click();
    await sleep(150);
    log("pulse first visit", await light());
    await sleep(1500);
    await tabs.last().click();
    await sleep(800);
    await tabs.first().click();
    await sleep(150);
    log("pulse back again", await light());
    await shot("pulse-01-back", { clip: { x: 260, y: 50, width: 1180, height: 400 } });
  }

  if (want("stall")) {
    // The portal's first tab holds a terminal and a chat; a second tab holds a launcher. Switching to
    // the first mounts both (the long task of W5); `stall chat` adds a chat to the second tab.
    await openWorkspace(p, W["customer-portal-redesign-2026"], sleep);
    const tabs = p.locator("[role=tab]");
    if ((await tabs.count()) < 2) {
      await p.keyboard.press("Meta+t");
      await sleep(700);
      await p.getByRole("button", { name: "Empty tab" }).click();
      await sleep(900);
      if (args.includes("chat")) await p.getByRole("button", { name: /^Start Claude Code/ }).first().click();
      await sleep(2500);
    }
    const runs = { to: [], back: [] };
    for (let i = 0; i < 5; i++) {
      runs.to.push(await frames(p, async () => { await tabs.first().click(); await sleep(700); }));
      await sleep(400);
      runs.back.push(await frames(p, async () => { await tabs.last().click(); await sleep(700); }));
      await sleep(400);
    }
    const med = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    for (const k of ["to", "back"]) log(`stall switch ${k}`, { maxes: runs[k].map((r) => r.max), medianMax: med(runs[k].map((r) => Number(r.max))), over20: runs[k].map((r) => r.over20) });
    await shot("stall-01-after");
  }
  log("console", errors.length ? errors : "clean");
};
