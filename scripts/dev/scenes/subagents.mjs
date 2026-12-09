// Subagents and background work in the Claude view (D65): cards in the transcript, the
// activity chip in the composer's tray and its list, a fan-out group, a subagent's transcript, a
// nested one, live updates and the fade of a finished item. Data: scripts/dev/subagent-fixture.mjs.
// The daemon must see a Claude config dir it may read transcripts from:
//   CLAUDE_CONFIG_DIR=/tmp/na-sub-claude node scripts/dev/env.mjs up --home /tmp/na-subagents --port 1463 --seed
//   CLAUDE_CONFIG_DIR=/tmp/na-sub-claude node scripts/dev/shot.mjs subagents --home /tmp/na-subagents
// Args: `live` also watches live updates and the fade (about a minute).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { daemonBin } from "../lib.mjs";
import { live as goLive, writeFixture } from "../subagent-fixture.mjs";

export default async ({ p, shot, sleep, tap, phone, home, req, args }) => {
  const cfg = process.env.CLAUDE_CONFIG_DIR;
  if (!cfg) throw new Error("set CLAUDE_CONFIG_DIR (the daemon's too)");
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const { main } = writeFixture(join(cfg, "projects", "na-sub"));
  const stopLive = goLive(main, { finishAfter: args.includes("live") ? 8000 : 0 });
  const log = (...a) => console.log("subagents:", ...a);
  try {
    // Tell the daemon where the session's transcript is, like Claude's hooks do.
    await req("term_write", { sid: S.docs, data: `echo '${JSON.stringify({ transcript_path: main })}' | ${daemonBin()} hook Notification\r` });
    await sleep(800);
    await p.evaluate(
      ([id]) => {
        const key = "neuralagent.ui";
        const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
        cur.state = { ...cur.state, workspace: id, claudeView: true };
        localStorage.setItem(key, JSON.stringify(cur));
        localStorage.setItem("na-usage-notice", "1");
      },
      [W["product-docs"]],
    );
    await p.reload();
    await sleep(3000);
    if (phone) {
      // Phones: open the agent from the inbox (the router pushes its screen).
      await tap(p.locator(".fg-session-list__row").filter({ hasText: "Rewrite the README intro" }).first());
      await sleep(2000);
    }
    const chat = p.getByRole("tab", { name: "Chat" }).first();
    if (await chat.count()) await chat.click().catch(() => {});
    await sleep(2500);
    const scroller = p.locator(".cc-scroll").first();
    await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight)).catch(() => {});
    await sleep(1200);
    await shot("01-transcript");

    // The running work sits in the composer's tray: a chip that opens the list.
    const chip = p.locator(".fg-cc-activity__row > button.fg-cc-activity-chip").first();
    const panel = p.locator(".fg-cc-activity-panel");
    const openList = async () => {
      if (!(await panel.count())) await tap(chip);
      await sleep(900);
    };
    log("activity chip:", await chip.count(), (await chip.count()) ? await chip.getAttribute("aria-label") : "");
    await openList();
    await shot("02-activity-open");
    log("rows:", await panel.locator(".fg-cc-activity-row").count());
    // A row opens the subagent's transcript (the list closes in the same step).
    const row = panel.locator(".fg-cc-activity-row").filter({ hasText: "Trace the fake clock" }).locator(".fg-cc-activity-row__action:not(.fg-cc-activity-row__stop)").first();
    await row.scrollIntoViewIfNeeded().catch(() => {});
    await tap(row);
    await sleep(2200);
    await shot("04-subagent");
    const layer = p.locator('[role=dialog][aria-label^="Subagent"]');
    log("subagent view:", await layer.count());
    // A card opens with a tap on its row; "Open transcript" is inside.
    const openCard = async (scope, text) => {
      const card = scope.locator(".fg-cc-subagent").filter({ hasText: text }).last();
      if (!(await card.count())) return false;
      await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await sleep(400);
      const open = card.getByRole("button", { name: /Open transcript/ }).first();
      if (!(await open.count())) await tap(card.locator("button.fg-cc-subagent__row").first());
      await sleep(600);
      if (!(await open.count())) return false;
      await tap(open);
      return true;
    };
    // The nested agent's card inside it.
    const nested = await openCard(layer, "Check the other suites");
    log("nested card:", nested);
    if (nested) {
      await sleep(2000);
      await shot("05-nested");
      await p.evaluate(() => history.back());
      await sleep(900);
      log("after back (nested -> parent):", await layer.getAttribute("aria-label").catch(() => "none"));
    }
    await p.evaluate(() => history.back());
    await sleep(900);
    log("after back (subagent -> conversation):", await layer.count(), "route:", await p.evaluate(() => location.hash.replace(/token=[^&]*/, "token=…")));

    // A card in the transcript opens the same view.
    const card = await openCard(p.locator(".cc-scroll, .cc-column").first(), "Check the CI config");
    log("running foreground card:", card);
    if (card) {
      await sleep(1800);
      await shot("06-card-opened");
      await p.evaluate(() => history.back());
      await sleep(900);
    }

    // The fan-out group in the transcript, with its cards and "Stop all".
    const group = p.locator(".fg-cc-subagent-group__head").first();
    log("group:", await group.count(), (await group.count()) ? (await group.innerText()).replace(/\s+/g, " ") : "");
    if (await group.count()) {
      await group.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await sleep(600);
      await shot("07-group");
    }

    if (args.includes("live")) {
      // The third reviewer finishes ~8 s after the start; it stays in the list, then fades.
      await sleep(4000);
      await openList();
      await shot("08-live-finished");
      log("rows now:", await panel.locator(".fg-cc-activity-row").count());
      await p.keyboard.press("Escape");
      await sleep(50_000);
      if (await chip.count()) await openList();
      await shot("09-after-fade");
      log("rows after fade:", await panel.locator(".fg-cc-activity-row").count());
    }
  } finally {
    stopLive();
  }
};
