// The Claude Code kit parts that follow what the CLI wrote, from a recorded-shape transcript (no
// real CLI, nothing written to a real Claude config): the advisor's note in a turn and the advisor
// + ultracode in the model picker, background loops and a workflow in the activity tray.
// Line shapes are those of Claude Code 2.1.341 (keys and order from real sessions, values made up).
//
// Run (fixture env with its own Claude config dir, seeded):
//   CLAUDE_CONFIG_DIR=/tmp/na-rc2-claude node scripts/dev/env.mjs up --home /tmp/na-rc2 --port 1487 --seed
//   CLAUDE_CONFIG_DIR=/tmp/na-rc2-claude node scripts/dev/shot.mjs claude-kit --home /tmp/na-rc2 --port 1487 \
//       --devices desk,small --schemes dark,light
// Shots: research-local/shots/claude-kit-<device>-<scheme>-<step>.png
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { daemonBin } from "../lib.mjs";

const SCRATCH = join(tmpdir(), "na-kit");

function lines(now) {
  const ts = (s) => new Date(now - s * 1000).toISOString();
  const base = (s, extra) => ({ timestamp: ts(s), sessionId: "kit", cwd: "/work/app", ...extra });
  const usage = { input_tokens: 3, iterations: [{ type: "message", input_tokens: 3 }, { type: "advisor_message", model: "claude-fable-5-2", input_tokens: 900, output_tokens: 60 }, { type: "message", input_tokens: 3 }] };
  return [
    base(300, { type: "attachment", uuid: "k-a0", attachment: { type: "advisor_tool", available: true, model: "claude-fable-5-2", toolChange: "add" } }),
    base(299, { type: "user", uuid: "k-u1", message: { role: "user", content: "The checkout test fails only in CI. Find out why and fix it." } }),
    base(296, { type: "assistant", uuid: "k-x1", message: { id: "msg_k1", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The failure depends on timing. I will ask the advisor before I change the retry logic." }], usage } }),
    base(295, { type: "assistant", uuid: "k-x2", message: { id: "msg_k1", role: "assistant", model: "claude-opus-5-5", content: [{ type: "server_tool_use", id: "srvtoolu_k1", name: "advisor", input: {} }], usage } }),
    base(280, { type: "assistant", uuid: "k-x3", message: { id: "msg_k1", role: "assistant", model: "claude-opus-5-5", content: [{ type: "advisor_tool_result", tool_use_id: "srvtoolu_k1", content: { type: "advisor_redacted_result", encrypted_content: "AAAA" } }], usage } }),
    base(278, { type: "assistant", uuid: "k-x4", message: { id: "msg_k1", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: "The test waits for a fixed 200 ms. I replaced it with a wait for the payment event, so CI's slower machines pass too." }], usage } }),
    base(270, { type: "system", uuid: "k-d1", subtype: "turn_duration", durationMs: 29000 }),
    base(260, { type: "attachment", uuid: "k-ue", attachment: { type: "ultra_effort_enter", reminderType: "full" } }),
  ];
}

export default async function scene({ p, shot, sleep, phone, home, req, tap }) {
  const cfg = process.env.CLAUDE_CONFIG_DIR;
  if (!cfg) throw new Error("set CLAUDE_CONFIG_DIR (the daemon's too)");
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const sid = S.docs;
  const dir = join(cfg, "projects", "na-kit");
  mkdirSync(dir, { recursive: true });
  mkdirSync(SCRATCH, { recursive: true });
  const file = join(dir, "kit.jsonl");
  writeFileSync(file, lines(Date.now()).map((l) => JSON.stringify(l)).join("\n") + "\n");
  // Point the session at it (a hook with transcript_path, typed into the stand-in shell).
  const payload = join(SCRATCH, "point.json");
  writeFileSync(payload, JSON.stringify({ transcript_path: file }));
  await req("term_write", { sid, data: `${daemonBin()} hook Notification < ${payload}\r` });
  await sleep(1200);

  await p.evaluate(([id]) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: id, claudeView: true };
    localStorage.setItem(key, JSON.stringify(cur));
    localStorage.setItem("na-usage-notice", "1");
  }, [W["product-docs"]]);
  await p.reload();
  await sleep(3000);
  if (phone) {
    const row = p.locator(".fg-session-list__row").filter({ hasText: "Rewrite the README intro" }).first();
    await tap((await row.count()) ? row : p.getByText("Rewrite the README intro").first()).catch(() => {});
    await sleep(2000);
  }
  const chat = p.getByRole("tab", { name: "Chat" }).first();
  if (await chat.count()) await chat.click().catch(() => {});
  await sleep(2000);
  await p.locator(".cc-scroll").first().evaluate((el) => el.scrollTo(0, el.scrollHeight)).catch(() => {});
  await sleep(500);
  await shot("1-advisor-note");
  // The model pill: the advisor section and the ultracode switch.
  const pill = p.getByRole("button", { name: /^Model/ }).first();
  if (await pill.count()) {
    await tap(pill);
    await sleep(900);
    await shot("2-model-picker");
    await p.keyboard.press("Escape");
    await sleep(400);
  } else console.log("claude-kit: no model pill");
}
