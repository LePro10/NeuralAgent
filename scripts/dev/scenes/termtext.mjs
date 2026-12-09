// The terminal's text as plain text (TerminalText.tsx, a Fluid Goo Drawer): from a terminal pane's
// menu on the desktop, from the agent's "More" sheet on a phone. A few hundred lines go into the
// seeded Gemini terminal first, so the drawer has to open scrolled to the end with both copy
// buttons in view. Seed first (env.mjs up --seed). Usage: node scripts/dev/shot.mjs termtext
import { readFileSync } from "node:fs";
import { join } from "node:path";

export default async ({ p, shot, sleep, tap, phone, home, req }) => {
  const warnings = [];
  p.on("console", (m) => m.type() === "warning" && warnings.push(m.text().slice(0, 160)));
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  await req("term_write", { sid: S.portal, data: "seq -f 'line %g of the long output' 1 400\r" });
  await sleep(1500);
  if (phone) {
    await sleep(1500);
    await tap(p.getByText("Migrate the checkout form", { exact: false }).first());
    await sleep(1800);
    await tap(p.getByRole("button", { name: /^More for Migrate/ }).first());
    await sleep(700);
    await tap(p.getByText("Select and copy text").first());
  } else {
    await p.evaluate((id) => {
      const key = "neuralagent.ui";
      const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
      cur.state = { ...cur.state, workspace: id };
      localStorage.setItem(key, JSON.stringify(cur));
    }, W["customer-portal-redesign-2026"]);
    await p.reload();
    await sleep(2500);
    const pane = p.locator(".na-pane:has(.xterm)").first();
    await pane.locator(".na-pane__symbol").click();
    await sleep(400);
    const buttons = pane.locator(".na-pane__actions button");
    for (let i = (await buttons.count()) - 1; i >= 0; i--) {
      await buttons.nth(i).click();
      await sleep(400);
      const item = p.getByRole("menuitem", { name: "Select and copy text" });
      if (await item.count()) {
        await item.click();
        break;
      }
      await p.keyboard.press("Escape");
    }
  }
  await sleep(1500);
  await shot("01-text");
  const info = await p.evaluate(() => {
    const pre = document.querySelector(".na-termtext");
    let sc = pre?.parentElement ?? null;
    while (sc && !(["auto", "scroll"].includes(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
    const inView = (label) => {
      const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === label);
      if (!b) return false;
      const r = b.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
    };
    return {
      lines: pre?.textContent?.split("\n").length ?? 0,
      atEnd: sc ? Math.abs(sc.scrollHeight - sc.clientHeight - sc.scrollTop) < 4 : null,
      copyScreen: inView("Copy screen"),
      copyAll: inView("Copy all"),
    };
  });
  console.log(`termtext: ${phone ? "phone" : "desk"} ${JSON.stringify(info)}; warnings: ${warnings.length ? warnings.join(" | ") : "none"}`);
};
