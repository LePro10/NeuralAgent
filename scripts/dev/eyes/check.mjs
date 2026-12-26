#!/usr/bin/env node
// Click tests in the real Mac window: every fault that was found there once stays found.
//
//   node scripts/dev/eyes/check.mjs [area …] [--name x] [--dist dir] [--only text] [--keep]
//
// Areas are the files in ./checks. Each exports `cases`, a list of
//   { name, stage?: "full" | "empty", fresh?: true, ends?: true, size?: [w, h], run: async (e, t) => {} }
// `e` is the window (attach() in ../eyes.mjs), `t` has ok(), equal(), until(), frames() and film().
// `fresh`: the app is started anew before the case, for what is wrong only on first use (no welcome tour in the way;
// `fresh: "first run"` brings that too, as on a device that has never had the app).
// `ends`: the case quits the app; it is started anew behind it.
// A case leaves the window as it found it; after a failure the app is started anew.
// Exit code 1 when a case fails; pictures of failures: /tmp/na-eyes-<name>-failed/.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { attach, down, notNew, restart, up, homeOf } from "../eyes.mjs";
import { DEV, connect, sleep } from "../lib.mjs";

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: "string", default: "check" }, dist: { type: "string" }, only: { type: "string" }, keep: { type: "boolean", default: false } },
});
const known = readdirSync(`${DEV}/eyes/checks`).filter((f) => f.endsWith(".mjs")).map((f) => f.slice(0, -4)).sort();
const areas = positionals.length ? positionals : known;
const strange = areas.filter((a) => !known.includes(a));
if (strange.length) throw new Error(`no such area: ${strange.join(", ")}. There is: ${known.join(", ")}`);

const SIZE = [1440, 900];
/** Said by the browser and by xterm on a busy computer: a size handed out one frame later, work cut into pieces. */
const BUSY = /^(ResizeObserver loop|task queue exceeded)/;
/** Only errors count. */
const isError = (x) => x.kind !== "console.warn" && !BUSY.test(x.msg);
// (ask/kit.mjs takes its home when it is loaded, by whichever area comes first.)
process.env.NEURALAGENT_HOME = homeOf(o.name);
const failed = `/tmp/na-eyes-${o.name}-failed`;
mkdirSync(failed, { recursive: true });

const t = {
  ok(value, message) {
    if (!value) throw new Error(message);
  },
  equal(got, want, message) {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${message}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  },
  /** Waits until `fn` gives something true, and returns it. (`message`: a function when it says what is there by then.) */
  async until(fn, message, ms = 4000) {
    for (const end = Date.now() + ms; ; await sleep(60)) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`${typeof message === "function" ? await message() : message} (waited ${ms} ms)`);
    }
  },
};

/**
 * Looks at the page once per frame while `act` happens: `look` is code that returns a value, null counts as "not there yet".
 * One command at a time goes through the socket, so the page itself keeps the record.
 */
const frames = async (look, act, ms = 1500) => {
  await e.js(`
    const mine = (window.__seen = []);
    const t0 = performance.now();
    const look = () => { ${look} };
    // The last moment before the frame is painted: what the page's own observers put right is right by then,
    // and what stands in between was never on the screen.
    const look1 = () => {
      const ro = new ResizeObserver(() => {
        ro.disconnect();
        // (One more round: an observer that answers to what another one just wrote comes after this one.)
        const last = new ResizeObserver(() => {
          last.disconnect();
          if (window.__seen !== mine) return;
          const v = look();
          if (v !== null) mine.push(v);
          if (performance.now() - t0 < ${ms + 3000}) requestAnimationFrame(look1);
        });
        last.observe(document.body);
      });
      ro.observe(document.documentElement);
    };
    requestAnimationFrame(look1);
    return true;`);
  await act();
  await sleep(ms);
  return e.js("const s = window.__seen; window.__seen = null; return s;");
};

/** The tabs, panes and agents as the stage was built: a case that failed on its way does not fail the next one. */
async function layouts() {
  if (stage !== "full") return;
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  const { layouts: now, sessions } = c.state();
  const file = `${e.home}/layouts.json`;
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ layouts: now, sessions: Object.keys(sessions) }));
  else {
    const was = JSON.parse(readFileSync(file, "utf8"));
    for (const [workspace_id, layout] of Object.entries(was.layouts)) if (now[workspace_id]) await c.req("layout_set", { workspace_id, layout });
    for (const id of Object.keys(sessions)) if (!was.sessions.includes(id)) await c.req("session_close", { id });
  }
  c.close();
}

let bad = 0;
let count = 0;
let stage = "";
let e;
const start = async (want) => {
  if (stage) {
    e.close();
    await down(o.name, { purge: true });
  }
  await up(o.name, { stage: want, dist: o.dist });
  stage = want;
  e = await attach(o.name);
  // The start is over when the rows of the sidebar have stopped moving: a click aims at one of them.
  const rows = () => e.js(`return [...document.querySelectorAll(".fg-nav__item")].map((n) => Math.round(n.getBoundingClientRect().y)).join()`);
  for (let was = null, same = 0, i = 0; same < 3 && i < 40; i++) {
    const now = await rows();
    same = now === was ? same + 1 : 0;
    was = now;
    await sleep(200);
  }
  await layouts();
};
const anew = async (firstRun = false) => {
  e.close();
  await restart(o.name, { forget: true });
  e = await attach(o.name);
  await e.ready();
  if (!firstRun && stage === "full") await notNew(e);
};

try {
  for (const area of areas) {
    const { cases } = await import(`./checks/${area}.mjs`);
    for (const c of cases) {
      if (o.only && !`${area} ${c.name}`.toLowerCase().includes(o.only.toLowerCase())) continue;
      count++;
      const t0 = Date.now();
      try {
        const other = stage !== (c.stage ?? "full");
        if (other) await start(c.stage ?? "full");
        // (A stage just built is fresh, but marked as used: not for the very first start.)
        if (c.fresh && (!other || c.fresh === "first run")) await anew(c.fresh === "first run");
        await e.resize(...(c.size ?? SIZE));
        const before = (await e.errors()).length;
        const tools = { ...t, frames, film: (ms, ...actions) => e.film(`/tmp/na-eyes-${o.name}-film`, { ms, actions }) };
        if (c.ends) {
          await c.run(e, tools);
          await anew().then(layouts);
          console.log(`ok    ${area}: ${c.name} (${Date.now() - t0} ms)`);
          continue;
        }
        await c.run(e, tools);
        const errors = (await e.errors()).slice(before).filter(isError);
        t.ok(!errors.length, `errors in the page: ${JSON.stringify(errors).slice(0, 300)}`);
        console.log(`ok    ${area}: ${c.name} (${Date.now() - t0} ms)`);
      } catch (x) {
        bad++;
        const picture = `${failed}/${area}-${c.name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.png`;
        if (e) await e.shot(picture).catch(() => {});
        console.log(`FAIL  ${area}: ${c.name}\n      ${x.message}\n      ${picture}`);
        if (stage) await anew().then(layouts).catch(() => (stage = ""));
      }
    }
  }
} finally {
  e?.close();
  if (stage && !o.keep) await down(o.name, { purge: true }).catch(() => {});
}
console.log(`${count - bad} of ${count} hold`);
process.exit(bad || !count ? 1 : 0);
