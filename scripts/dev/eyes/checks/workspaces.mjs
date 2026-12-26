// Adding a workspace: folders, a new folder, another computer; removing one. (Nothing real is reached.)
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { sleep } from "../../lib.mjs";
import { calm, inPane, whole } from "./tabs.mjs";
import { go } from "./panes.mjs";

const LOOK = `const d = document.querySelector(".fg-dialog__panel"); if (!d) return null; const a = d.querySelector(".na-add"); return [Math.round(d.offsetHeight), !!a && a.children.length >= 2];`;
/** Nothing of the dialog reaches over its panel. */
const inside = (e) =>
  e.js(`const p = document.querySelector(".fg-dialog__panel").getBoundingClientRect(); return [...document.querySelectorAll(".na-add button, .na-add [role=treeitem], .na-add input")].filter((n) => !n.closest(".fg-chips, [role=tree]") || n.matches("[role=treeitem]")).filter((n) => { const r = n.getBoundingClientRect(); return r.width && (r.right > p.right || r.left < p.left || r.bottom > p.bottom); }).map((n) => n.innerText);`);
const LONG = "a-project-with-a-name-that-is-really-much-longer-than-any-button-could-ever-be";

export const cases = [
  {
    name: "Add workspace: whole, one height in every step, nothing wider than the panel, closes three ways",
    async run(e, t) {
      await go(e, t, "landing-site");
      const home = join(`${e.home}-cli`, "user");
      mkdirSync(join(home, LONG), { recursive: true });
      for (const close of [() => e.key("escape"), () => e.click("Close"), () => e.click("xy=1200,850")]) {
        const seen = await t.frames(LOOK, () => e.click("Add workspace"), 700);
        whole(t, seen.map((s) => s[1]), "Add workspace");
        t.equal(new Set(seen.map((s) => s[0])).size, 1, "the panel changed its height as the folders came");
        await close();
        await calm(e, t, "Add workspace");
      }
      await e.click("Add workspace");
      await e.click(LONG);
      await sleep(200);
      t.equal(await inside(e), [], "reaches out of the panel");
      t.ok((await e.js(`return document.querySelector(".na-add__do").innerText`)).includes("Add"), "no Add");
      const steps = await t.frames(LOOK, async () => {
        await e.click("Another computer…");
        await sleep(300);
        await e.click("New SSH connection");
        await sleep(200);
        await e.type("me@nohost.invalid");
        await e.key("enter");
      }, 900);
      t.equal(new Set(steps.map((s) => s[0])).size, 1, "the panel changed its height from step to step");
      await e.point("Add anyway", { wait: 15000 });
      const said = await e.js(`return document.querySelector(".na-add").innerText`);
      t.ok(said.includes("Host not found.") && !/ssh:|password/.test(said), `the error says: ${said}`);
      t.equal(await inside(e), [], "reaches out of the panel");
      await e.click("Back");
      await e.click("Back");
      await e.point("Home");
      await e.key("escape");
      await calm(e, t, "Add workspace");
      rmSync(join(home, LONG), { recursive: true });
    },
  },
  {
    name: "a new folder becomes a workspace and is removed again; the keyboard is never lost",
    async run(e, t) {
      const name = `fresh-${Date.now() % 100000}`;
      await go(e, t, "landing-site");
      await e.click("Add workspace");
      await e.click("New folder");
      await e.type("no");
      await e.key("escape");
      await sleep(200);
      t.ok(await e.js(`return !!document.activeElement.closest(".fg-dialog")`), "Escape in the field lost the keyboard, or the dialog");
      await e.click("New folder");
      await t.until(() => e.js(`return document.activeElement.matches("input")`), "the field has no keyboard");
      await e.type(name);
      await e.key("enter");
      await t.until(() => e.js(`return document.querySelector(".na-add__do").innerText.includes(${JSON.stringify(name)})`), "the new folder is not the one to add");
      t.ok(await e.js(`return !!document.activeElement.closest(".fg-dialog")`), "Enter in the field lost the keyboard");
      await e.click(`Add “${name}”`);
      await calm(e, t, "Add workspace");
      await t.until(() => e.js(`return document.querySelector(".na-wsbar__name")?.innerText.trim() === ${JSON.stringify(name)}`), "the new workspace is not on the screen");
      await t.until(() => inPane(e), "the keyboard is not in the launcher");
      await e.click(name, { button: "right" });
      await e.click("Remove…");
      await e.point("css=.fg-dialog__action--destructive");
      t.ok(await e.js(`return [...document.querySelectorAll("*")].some((n) => n.children.length === 0 && n.textContent === ${JSON.stringify(name)} && !n.closest(".fg-dialog") && getComputedStyle(n).visibility === "visible" && n.getClientRects().length)`), "its row is empty while the dialog asks");
      await e.click("Cancel");
      await calm(e, t, "Remove, cancelled,");
      await e.click(name, { button: "right" });
      await e.click("Remove…");
      await e.click("css=.fg-dialog__action--destructive");
      await calm(e, t, "Remove");
      await t.until(() => e.js(`return !document.body.innerText.includes(${JSON.stringify(name)})`), "the removed workspace is still there");
      rmSync(join(`${e.home}-cli`, "user", name), { recursive: true, force: true });
    },
  },
  {
    name: "Ask NeuralCore (a stand-in): the last choice counts, a hit opens in the list's place, Back",
    async run(e, t) {
      const core = createServer((req, res) => {
        const mail = req.url.startsWith("/v1/mail/");
        const get = req.url === "/v1/get";
        const body = get ? { ergebnisse: [{ text: "The whole note." }] } : mail ? { mails: [{ id: "m1", betreff: "A mail" }] } : { treffer: Array.from({ length: 12 }, (_, i) => ({ ref: `n${i}`, titel: `Note number ${i}` })) };
        setTimeout(() => res.setHeader("content-type", "application/json").end(JSON.stringify(body)), mail ? 900 : 300);
      });
      await new Promise((ok) => core.listen(0, "127.0.0.1", ok));
      const file = join(e.home, "neuralcore.json");
      writeFileSync(file, JSON.stringify({ url: `http://127.0.0.1:${core.address().port}`, token: "stand-in" }));
      try {
        await e.reload();
        await go(e, t, "landing-site");
        await e.key("cmd+k");
        await e.type("neuralcore");
        await sleep(300);
        await e.key("enter");
        await t.until(() => e.js(`return document.activeElement.matches(".fg-dialog input")`), "Ask NeuralCore did not open");
        await e.key("escape");
        await calm(e, t, "Ask NeuralCore, left by Escape,");
        await e.key("cmd+k");
        await e.type("neuralcore");
        await sleep(300);
        await e.key("enter");
        await t.until(() => e.js(`return document.activeElement.matches(".fg-dialog input")`), "Ask NeuralCore did not open again");
        await e.type("login");
        await e.key("enter");
        await e.point("Note number 11");
        await e.click("Mail");
        await sleep(100);
        await e.click("Notes");
        await sleep(1500);
        t.ok(await e.js(`return document.querySelector(".na-core").innerText.includes("Note number 0") && !document.querySelector(".na-core").innerText.includes("A mail")`), "mail stands under Notes");
        const gap = await e.js(`return Math.round(document.querySelector(".na-core .fg-settings-group").getBoundingClientRect().top - document.querySelector(".na-core__in").getBoundingClientRect().bottom)`);
        t.ok(gap >= 10, `the results touch the control: ${gap} px`);
        await e.click("Note number 3");
        await t.until(() => e.js(`const p = document.querySelector(".na-core__text")?.getBoundingClientRect(); return p && p.bottom < innerHeight && !document.querySelector(".na-core .fg-settings-group")`), "the note is not to be seen");
        await e.click("Back");
        await e.point("Note number 11");
        await e.click("Close");
        await calm(e, t, "Ask NeuralCore");
      } finally {
        rmSync(file, { force: true });
        core.close();
        await e.reload();
      }
    },
  },
];
