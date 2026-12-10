// The Claude chat against a REAL Claude CLI: what shows, and when, after a message is sent.
// No fixtures: the session must already run in the test daemon (a `--model haiku` profile in a
// scratch folder). Each step prints a time line (ms since the send) and takes a shot.
//
// Run (clean env, so this shell's ANTHROPIC_*/CLAUDE_CODE_* never reach the CLI):
//   env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" SHELL=/bin/zsh PATH="$PATH" LANG=en_US.UTF-8 \
//     TMPDIR="$TMPDIR" TERM=xterm-256color node scripts/dev/env.mjs up --home /tmp/na-rc --port 1482
//   NEURALAGENT_HOME=/tmp/na-rc node scripts/dev/daemon.mjs add /tmp/na-rc-ws/demo
//   NEURALAGENT_HOME=/tmp/na-rc node scripts/dev/daemon.mjs start <haiku profile>
//   node scripts/dev/shot.mjs claude-live [args] --home /tmp/na-rc --port 1482 --devices desk --schemes dark
// Args:
//   ws=<name>        workspace (default: the first one)
//   send=<text>      type this into the focused pane's composer and send it (spaces as `_`)
//   frames=<n>       shots after the send (default 4), every `every` ms (default 1500)
//   answer=<label>   press the Gate button with this label first (e.g. `Yes,_I_trust_this_folder`)
//   look             one shot, nothing sent
//   focus=<n>        click pane n's conversation first (it takes the keyboard)
//   unfocus          click the other pane first, so the shots show an unfocused pane too
//   slash=<text>     type `/…` and shoot the command menu
// Shots: research-local/shots/claude-live-<device>-<scheme>-<step>.png (--out to change).

import { readState } from "../lib.mjs";

const word = (s) => String(s ?? "").replace(/_/g, " ");

async function openChat({ p, sleep, phone, tap, home, wsName }) {
  const st = readState(home);
  const ws = (st.workspaces ?? []).find((w) => !wsName || w.name === wsName) ?? st.workspaces?.[0];
  await p.evaluate(
    ([id]) => {
      const key = "neuralagent.ui";
      const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
      cur.state = { ...cur.state, workspace: id, claudeView: true };
      localStorage.setItem(key, JSON.stringify(cur));
      localStorage.setItem("na-usage-notice", "1");
    },
    [ws?.id],
  );
  await p.reload();
  await sleep(3000);
  if (phone) {
    const row = p.locator(".fg-session-list__row").first();
    if (await row.count()) await tap(row).catch(() => {});
    await sleep(2000);
  }
  const chat = p.getByRole("tab", { name: "Chat" }).first();
  if (await chat.count()) await chat.click().catch(() => {});
  await sleep(2000);
}

/** The focused chat's field (the phone docks the composer outside the view). */
const fieldOf = (p, phone) => p.locator(phone ? 'textarea[aria-label="Message Claude"]' : ".cc-view[data-focused] textarea").first();

/** What the chat shows right now, in one line (for the time log). */
async function seen(p) {
  return p.evaluate(() => {
    const views = [...document.querySelectorAll(".cc-view")];
    return views
      .map((v, i) => {
        const users = v.querySelectorAll(".fg-agent-turn--user, [data-role='user'], .cc-user").length;
        const field = v.querySelector("textarea");
        const gate = v.querySelector(".fg-cc-gate, [data-gate], .cc-gate");
        const note = v.querySelector(".cc-note, .cc-nochat, .cc-ended")?.textContent?.trim();
        const text = (v.querySelector(".cc-scroll")?.textContent ?? "").replace(/\s+/g, " ").trim().slice(-140);
        return `#${i}${v.dataset.focused ? "*" : ""} users=${users} field=${field ? "yes" : "no"} gate=${gate ? "yes" : "no"}${note ? ` note="${note}"` : ""} tail="${text}"`;
      })
      .join(" | ");
  });
}

export default async function scene({ p, shot, tap, sleep, phone, args, home }) {
  const o = Object.fromEntries(args.map((a) => (a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, "1"])));
  await openChat({ p, sleep, phone, tap, home, wsName: o.ws });
  console.log("open:", await seen(p));
  await shot("0-open");
  if (o.look) return;

  if (o.focus) {
    await p.locator(".cc-view .cc-scroll").nth(Number(o.focus)).click({ position: { x: 60, y: 60 } });
    await sleep(600);
  }

  if (o.unfocus) {
    const views = p.locator(".cc-view");
    if ((await views.count()) > 1) {
      await views.nth(0).click({ position: { x: 40, y: 80 } });
      await sleep(700);
      console.log("unfocus:", await seen(p));
      await shot("1-unfocused");
    }
  }

  if (o.answer) {
    const b = p.getByRole("button", { name: word(o.answer) }).first();
    await b.click();
    await sleep(2500);
    console.log("answer:", await seen(p));
    await shot("1-answered");
  }

  if (o.slash) {
    const field = fieldOf(p, phone);
    await field.click();
    await field.pressSequentially(word(o.slash), { delay: 40 });
    await sleep(1200);
    await shot("2-slash");
    await field.fill("");
  }

  if (o.send) {
    const field = fieldOf(p, phone);
    await field.click();
    await field.fill(word(o.send));
    const t0 = Date.now();
    await field.press("Enter");
    const frames = Number(o.frames ?? 4);
    const every = Number(o.every ?? 1500);
    // The first frame right away: the sent message must be there at once.
    await sleep(250);
    console.log(`+${Date.now() - t0}ms:`, await seen(p));
    await shot("3-sent");
    for (let i = 0; i < frames; i++) {
      await sleep(every);
      console.log(`+${Date.now() - t0}ms:`, await seen(p));
      await shot(`4-after-${i}`);
    }
  }
}
