// A wall of N panes (default 16) in a workspace of its own ("wall-N"), mixed chat and terminal
// panes, agents that need you, one that failed, working and finished ones. Shoots the wall, the
// hover and focus states, and measures frame times while a divider is dragged (args: `n=9`,
// `measure`, `light=always`). The workspace and its agents are made once per home and reused.
//   node scripts/dev/shot.mjs workspace-wall n=16 measure --devices desk,laptop
import { join } from "node:path";
import { DEV, connect, daemonBin } from "../lib.mjs";
import { SPINNER } from "../seed.mjs";

const PROFILES = ["fclaude", "fcodex", "fclaude", "fgemini", "shell"];
const TITLES = [
  "Fix the flaky auth tests",
  "Migrate the checkout form",
  "Write the release notes",
  "Audit accessibility",
  "Tail the dev server",
  "Speed up the search page",
  "Translate the onboarding",
  "Refactor the billing module",
  "Review the open PRs",
  "Port the CLI to Rust",
  "Clean up feature flags",
  "Profile the image pipeline",
  "Update dependencies",
  "Draft the API docs",
  "Find the memory leak",
  "Sketch the settings page",
];

const id = () => Math.random().toString(16).slice(2, 14).padEnd(12, "0");
function grid(contents) {
  const n = contents.length;
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const out = [];
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const cells = [];
    const len = Math.min(cols, n - k);
    for (let c = 0; c < len; c++) cells.push({ type: "pane", id: id(), content: contents[k++] });
    out.push(cells.length === 1 ? cells[0] : { type: "split", id: id(), dir: "row", sizes: cells.map(() => 1 / cells.length), children: cells });
  }
  return out.length === 1 ? out[0] : { type: "split", id: id(), dir: "column", sizes: out.map(() => 1 / out.length), children: out };
}

export async function makeWall(home, n) {
  const name = `wall-${n}`;
  const c = await connect(home, { name: "wall", subscribe: true });
  const req = c.req;
  let ws = c.state()?.workspaces?.find((w) => w.name === name);
  const D = daemonBin();
  const hook = (sid, ev, payload) => req("term_write", { sid, data: `echo '${JSON.stringify(payload)}' | ${D} hook ${ev}\r` });
  if (!ws) {
    const { mkdirSync } = await import("node:fs");
    const path = `${home}-ws/${name}`;
    mkdirSync(path, { recursive: true });
    ws = await req("workspace_add", { path, name });
    const fake = join(DEV, "fake-cli.sh");
    for (const [pid, pname, engine] of [["fclaude", "Claude Code", "claude"], ["fcodex", "Codex", "codex"], ["fgemini", "Gemini", "gemini"]])
      await req("profile_save", { profile: { id: pid, name: pname, engine, command: fake, args: [], env: {}, icon: engine, builtin: false } });
    const sids = [];
    for (let i = 0; i < n; i++) {
      const s = await req("session_start", { workspace_id: ws.id, profile_id: PROFILES[i % PROFILES.length], cols: 80, rows: 24 });
      await req("session_rename", { id: s.id, title: TITLES[i % TITLES.length] });
      sids.push(s.id);
    }
    await new Promise((r) => setTimeout(r, 1500));
    for (let i = 0; i < n; i++) {
      const sid = sids[i];
      if (PROFILES[i % PROFILES.length] === "shell") continue;
      await hook(sid, "UserPromptSubmit", { prompt: TITLES[i % TITLES.length] });
    }
    await new Promise((r) => setTimeout(r, 500));
    for (let i = 0; i < n; i++) {
      const sid = sids[i];
      if (PROFILES[i % PROFILES.length] === "shell") continue;
      if (i === 7 || (n <= 6 && i === n - 1)) await hook(sid, "StopFailure", { error: "Rate limit reached. Try again in 4 minutes." });
      else if (i % 5 === 2 || (n <= 4 && i === 1)) await hook(sid, "PermissionRequest", { tool_name: "Bash" });
      else if (i % 4 === 0) await hook(sid, "Stop", { last_assistant_message: "Done." });
      else await req("term_write", { sid, data: `${SPINNER}\r` });
    }
    const contents = sids.map((session) => ({ kind: "terminal", session }));
    const root = grid(contents);
    const first = (function f(x) { return x.type === "pane" ? x.id : f(x.children[0]); })(root);
    const tab = { id: id(), title: "Main", root, focused: first };
    await req("layout_set", { workspace_id: ws.id, layout: { tabs: [tab], active_tab: tab.id } });
  }
  c.close();
  return ws.id;
}

export async function openWorkspace(p, id, sleep) {
  await p.evaluate((wid) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: wid };
    localStorage.setItem(key, JSON.stringify(cur));
  }, id);
  await p.reload();
  await sleep(2600);
}

/** Frame times (ms) while `fn` runs, from requestAnimationFrame. */
export async function frames(p, fn) {
  await p.evaluate(() => {
    window.__ft = [];
    const run = (window.__ftRun = (window.__ftRun ?? 0) + 1);
    let last = performance.now();
    const tick = (t) => {
      if (window.__ftRun !== run) return;
      window.__ft.push(t - last);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await fn();
  const ft = await p.evaluate(() => {
    window.__ftRun++;
    return window.__ft.slice(1);
  });
  const s = [...ft].sort((a, b) => a - b);
  const q = (x) => s[Math.min(s.length - 1, Math.floor(x * s.length))]?.toFixed(1);
  return { n: s.length, median: q(0.5), p95: q(0.95), max: s.at(-1)?.toFixed(1), over20: s.filter((x) => x > 20).length };
}

export default async ({ p, shot, sleep, phone, home, args }) => {
  if (phone) return;
  const n = Number(args.find((a) => a.startsWith("n="))?.slice(2) ?? 16);
  const wid = await makeWall(home, n);
  // `light=always`: every running agent lit (the heaviest light setting).
  const light = args.find((a) => a.startsWith("light="))?.slice(6);
  if (light) await p.evaluate((l) => localStorage.setItem("neuralagent.design", JSON.stringify({ ...JSON.parse(localStorage.getItem("neuralagent.design") ?? "{}"), light: l })), light);
  await openWorkspace(p, wid, sleep);
  await p.mouse.move(5, 600);
  await sleep(600);
  await shot(`n${n}-01-wall`);
  // Hover a pane that is not focused: its controls show.
  const panes = p.locator("[data-pane-id]");
  const count = await panes.count();
  if (count > 2) {
    const box = await panes.nth(count - 1).boundingBox();
    if (box) await p.mouse.move(box.x + box.width / 2, box.y + 14);
    await sleep(400);
    await shot(`n${n}-02-hover`);
  }
  if (args.includes("measure")) {
    // A baseline: the pointer crossing the wall (hover states only).
    const hover = await frames(p, async () => {
      for (let i = 0; i < 60; i++) {
        await p.mouse.move(300 + (i % 30) * 30, 120 + Math.floor(i / 30) * 300);
        await sleep(16);
      }
    });
    console.log(`frames n=${n} hover`, JSON.stringify(hover));
    // The first divider (inside a row: two panes resize), then the last one (between rows: a
    // whole row resizes).
    const dividers = p.locator(".na-divider");
    for (const [name, div] of [["inner", dividers.first()], ["outer", p.locator(".na-divider[aria-orientation=horizontal]").first()]]) {
      const b = await div.boundingBox();
      if (!b) continue;
      const vertical = (await div.getAttribute("aria-orientation")) === "vertical";
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      const ft = await frames(p, async () => {
        await p.mouse.move(x, y);
        await p.mouse.down();
        for (let i = 0; i < 60; i++) {
          const d = Math.sin(i / 9) * 120;
          await p.mouse.move(vertical ? x + d : x, vertical ? y : y + d);
          await sleep(16);
        }
      });
      await shot(`n${n}-03-dragging-${name}`);
      await p.mouse.up();
      console.log(`frames n=${n} divider drag ${name}`, JSON.stringify(ft));
      await sleep(600);
      // Back to even.
      await div.dblclick();
      await sleep(500);
    }
    const idle = await frames(p, () => sleep(2000));
    console.log(`frames n=${n} idle`, JSON.stringify(idle));
  }
};
