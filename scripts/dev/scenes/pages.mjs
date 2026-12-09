// Tour of the main pages. Seed first (env.mjs up --seed [--llm]).
// Usage: node scripts/dev/shot.mjs pages [neural agents workspaces autopilot history usage mcp settings]
// Phones have three tabs (Agents, Projects, Settings); `more` finds the rest (shot.mjs).
// Neural, Autopilot and History are shelved (lib/archive.ts) and have no step here.
//
// Usage shows plan limits only once a CLI reported them: the step feeds Claude Code's statusline
// input (`rate_limits`: one window under 80 %, one over, one at 100 %) through the seed's stand-in
// Claude session. The usage report itself is read from this computer's real transcripts
// ($HOME/.claude, $HOME/.codex): keep those shots local.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { daemonBin } from "../lib.mjs";

async function fakeLimits(home, req) {
  let sid;
  try {
    sid = JSON.parse(readFileSync(join(home, "seed.json"), "utf8")).S?.docs;
  } catch {
    return;
  }
  if (!sid) return;
  const s = Math.round(Date.now() / 1000);
  const payload = {
    rate_limits: {
      five_hour: { used_percentage: 42, resets_at: s + 2 * 3600 + 14 * 60 },
      seven_day: { used_percentage: 83, resets_at: s + 3 * 86400 },
      seven_day_opus: { used_percentage: 100, resets_at: s + 3 * 86400 },
    },
  };
  await req("term_write", { sid, data: `echo '${JSON.stringify(payload)}' | ${daemonBin()} statusline > /dev/null\r` }).catch(() => {});
}

export default async ({ p, shot, sleep, go, more, tap, phone, args, home, req }) => {
  await sleep(2200);
  const want = (n) => args.length === 0 || args.includes(n);
  if (want("agents")) { await go("Agents"); await shot("02-agents"); }
  if (want("workspaces")) {
    if (phone) {
      await go("Projects");
      await shot("03-workspaces");
      const first = p.getByText("product-docs", { exact: true }).first();
      if (await first.count()) { await tap(first); await sleep(1500); await shot("04-workspace"); }
    } else {
      const ws = p.locator('nav :text-is("product-docs")').first();
      if (await ws.count()) { await ws.click(); await sleep(1500); await shot("04-workspace"); }
    }
  }
  if (want("usage")) {
    await fakeLimits(home, req);
    await more("Usage");
    // The report reads every transcript on this computer: wait for it, not for a fixed time.
    await p.waitForSelector(".na-usage", { timeout: 15000 }).catch(() => {});
    await p.waitForFunction(() => !document.querySelector('.na-usage [aria-busy="true"]'), null, { timeout: 90000 }).catch(() => {});
    await sleep(900);
    await shot("07-usage");
  }
  if (want("mcp")) { await more("MCP servers"); await shot("08-mcp"); }
  if (want("settings")) { await more("Settings"); await shot("09-settings"); }
};
