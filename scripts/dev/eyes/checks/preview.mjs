// The preview: a page beside the agents, from a server of our own.
import { createServer } from "node:http";
import { sleep } from "../../lib.mjs";
import { FRONT, focused, go, rest, tiles } from "./panes.mjs";
import { calm } from "./tabs.mjs";

const PANE = `${FRONT} .na-browser`;
const address = (e) => e.js(`const a = document.querySelector("${PANE} .fg-browser__address"); return a.querySelector(".fg-browser__host").innerText + a.querySelector("input").value`);
const words = (e) => e.js(`return document.querySelector("${PANE}")?.innerText ?? ""`);
/** A server whose pages say where they are, and count how often each was asked for. */
async function serve(port = 0) {
  const asked = [];
  const server = createServer((req, res) => {
    if (req.method === "GET" && !/favicon|beat/.test(req.url)) asked.push(req.url);
    res.setHeader("content-type", "text/html");
    if (req.url === "/closed") res.setHeader("x-frame-options", "DENY");
    res.end(`<title>t</title><body style="margin:0;font:20px sans-serif;background:#fff"><h1>Page ${req.url}</h1><a id=two href="/two" style="display:block;height:80px">to two</a><input id=word><script>setInterval(()=>fetch("/beat"+location.pathname),200)</script>`);
  });
  await new Promise((ok, no) => (server.once("error", no), server.listen(port, "127.0.0.1", ok)));
  return { asked, port: server.address().port, stop: () => new Promise((ok) => (server.close(ok), server.closeAllConnections())) };
}
const frame = (e) => e.js(`const f = document.querySelector("${PANE} iframe"); if (!f) return null; const r = f.getBoundingClientRect(); f.__one ??= Math.random(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), f.__one];`);
const shows = (e, t, path, s) => t.until(async () => s.asked.includes(path) && (await address(e)).includes(path === "/" ? String(s.port) : path) && (await e.js(`return !!document.querySelector("${PANE} iframe") && !document.querySelector("${PANE} .fg-browser__state, ${PANE} .fg-empty")`)), `${path} is not shown`, 8000);
const type = async (e, t, to) => {
  await e.click(`css=${PANE} .fg-browser__address`);
  await t.until(() => e.js(`return document.activeElement.matches("input")`), "the address has no keyboard");
  await e.key("cmd+a");
  await e.type(to);
  await e.key("enter");
};
/** A preview in a tab of its own, at `url`. */
const open = async (e, t, to) => {
  await go(e, t, "landing-site");
  await e.key("cmd+t");
  await e.click("Preview");
  await t.until(() => e.js(`return !!document.querySelector("${PANE}")`), "no preview");
  await calm(e, t, "New tab");
  if (to) await type(e, t, to);
};
const leave = async (e, t) => {
  await e.click("css=.na-wsbar__tabs [aria-selected=true] .na-wsbar__close");
  await t.until(() => e.js(`return !document.querySelector("${PANE}")`), "the preview did not close");
};

export const cases = [
  {
    name: "no server: it says so at once, and shows the page as soon as one runs; an address is what was typed",
    async run(e, t) {
      const free = await serve();
      await free.stop();
      await open(e, t, `localhost:${free.port}`);
      await t.until(async () => (await words(e)).includes(`Nothing runs at localhost:${free.port}`), "it does not say that nothing runs there", 3000);
      const s = await serve(free.port);
      try {
        await shows(e, t, "/", s);
        const other = await serve();
        await type(e, t, `localhost:${other.port}/deep`);
        await shows(e, t, "/deep", other);
        t.ok(!s.asked.some((u) => u !== "/"), `the first server was asked for ${s.asked}`);
        await type(e, t, `127.0.0.1:${s.port}/closed`);
        await t.until(async () => (await words(e)).includes("cannot be shown here"), "a page that may not be shown leaves the pane blank", 6000);
        await type(e, t, `localhost:${s.port}/`);
        await shows(e, t, "/", s);
        await other.stop();
        await leave(e, t);
      } finally {
        await s.stop().catch(() => {});
      }
    },
  },
  {
    name: "the address stands in the middle of its pane, wide and narrow, and lies over none of the buttons",
    async run(e, t) {
      const s = await serve();
      try {
        await open(e, t, `localhost:${s.port}`);
        await shows(e, t, "/", s);
        for (const [w, h, middle] of [[1440, 900, true], [1000, 650, true], [760, 600, false]]) {
          await e.resize(w, h);
          await rest(e, t);
          await sleep(300);
          const r = await e.js(`const p = document.querySelector("${PANE}").getBoundingClientRect(), bar = document.querySelector("${PANE} .fg-browser__toolbar"), a = bar.querySelector(".fg-browser__address").getBoundingClientRect(); return { off: Math.round((a.left + a.right - p.left - p.right) / 2), wide: Math.round(a.width), over: [...bar.querySelectorAll("button")].filter((b) => b.checkVisibility() && !b.closest(".fg-browser__address")).map((b) => b.getBoundingClientRect()).some((b) => b.left < a.right - 1 && b.right > a.left + 1), out: bar.scrollWidth - bar.clientWidth };`);
          t.ok(!r.over && r.out <= 1 && r.wide > 150 && (!middle || Math.abs(r.off) <= 2), `${w}x${h}: ${JSON.stringify(r)}`);
        }
        await e.resize(1440, 900);
        await rest(e, t);
        await sleep(600);
        await leave(e, t);
      } finally {
        await s.stop();
      }
    },
  },
  {
    name: "splits, sizes, a zoom and a closed neighbour never load the page again; Back and Forward",
    async run(e, t) {
      const s = await serve();
      try {
        await open(e, t, `localhost:${s.port}`);
        await shows(e, t, "/", s);
        const at = await frame(e);
        await e.click(`xy=${at[0] + 100},${at[1] + 110}`);
        await shows(e, t, "/two", s);
        await e.click(`xy=${at[0] + 80},${at[1] + 172}`);
        await e.type("kept");
        const before = s.asked.length;
        const one = (await frame(e))[4];
        await e.key("cmd+d");
        await t.until(async () => (await tiles(e)).length === 2, "⌘D from inside the page did nothing");
        await rest(e, t);
        await e.click("More", { nth: 0 }).catch(() => {});
        await e.key("escape");
        const panes = await tiles(e);
        await e.do(`drag:xy=${panes[0][1] + panes[0][3] + 4},400>xy=${panes[0][1] + panes[0][3] + 124},400`);
        await rest(e, t);
        await e.do(`dbl:xy=${panes[0][1] + panes[0][3] + 124},400`);
        await rest(e, t);
        await e.key("cmd+1");
        await e.key("cmd+enter");
        await rest(e, t);
        await e.key("cmd+enter");
        await rest(e, t);
        await e.key("cmd+2");
        await e.key("cmd+w");
        await t.until(async () => (await tiles(e)).length === 1, "the other pane did not close");
        await rest(e, t);
        for (const size of ["iPad", "Fill the pane"]) {
          await e.click(`css=${PANE} .fg-browser__toolbar [aria-label*="ore"]`);
          await e.click("Size");
          await e.click(size);
          await calm(e, t, "the preview's menu");
          await sleep(300);
        }
        t.equal((await frame(e))[4], one, "the page's frame is another one");
        t.equal(s.asked.slice(before), [], "the page was loaded again");
        await e.click("Back");
        await t.until(async () => !(await address(e)).includes("two"), "Back did not go back");
        await e.click("Forward");
        await t.until(async () => (await address(e)).includes("/two"), "Forward did not go on");
        await leave(e, t);
      } finally {
        await s.stop();
      }
    },
  },
  {
    name: "a click in the page chooses its pane, and the app's shortcuts work from there",
    async run(e, t) {
      const s = await serve();
      try {
        await open(e, t, `localhost:${s.port}`);
        await shows(e, t, "/", s);
        await e.key("cmd+d");
        await rest(e, t);
        const [mine] = await tiles(e);
        t.ok((await focused(e)) !== mine[0], "the new pane has no keyboard");
        const at = await frame(e);
        await e.click(`xy=${at[0] + 200},${at[1] + 300}`);
        await t.until(() => e.js(`return document.querySelector("${FRONT} [data-focused]")?.dataset.paneId === ${JSON.stringify(mine[0])}`), "a click in the page does not choose the pane");
        for (const [key, what] of [["cmd+k", '[role="dialog"], .fg-command'], ["cmd+t", ".na-newtab"]]) {
          await e.click(`xy=${at[0] + 200},${at[1] + 300}`);
          await e.key(key);
          await t.until(() => e.js(`return !!document.querySelector('${what}')`), `${key} is dead in the page`);
          await e.key("escape");
          await calm(e, t, key);
        }
        // The arrow keys walk the tabs past it, and Enter goes into the page.
        await e.js(`document.querySelector(".na-wsbar__tabs [aria-selected=true]").focus(); return true;`);
        for (const key of ["arrowleft", "arrowright"]) {
          await e.key(key);
          await sleep(400);
          t.ok(await e.js(`return !!document.activeElement.closest(".na-wsbar__tabs")`), "the preview took the keyboard from the tabs");
        }
        await e.key("cmd+1");
        await e.js(`document.querySelector(".na-wsbar__tabs [aria-selected=true]").focus(); return true;`);
        await e.key("enter");
        await t.until(() => e.js(`return document.activeElement.matches("iframe")`), "Enter did not go into the page");
        // Buttons that wait for the pointer have their room: nothing moves away from it.
        const x = () => e.js(`return Math.round(document.querySelector("${PANE} .fg-browser__open, ${PANE} .fg-browser__toolbar [aria-label*='ore']").getBoundingClientRect().x)`);
        await e.key("cmd+2");
        await e.hover(`xy=${at[0] + 900},500`);
        await sleep(200);
        const far = await x();
        await e.hover(`xy=${at[0] + 200},${at[1] - 20}`);
        await sleep(200);
        t.equal(await x(), far, "the buttons moved as the pointer came");
        await e.key("cmd+w");
        await rest(e, t);
        await leave(e, t);
      } finally {
        await s.stop();
      }
    },
  },
];
