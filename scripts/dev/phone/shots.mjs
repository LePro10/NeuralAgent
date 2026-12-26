// Every surface of the phone as a picture, for the eye: `phone-check.mjs shots <dir> --size … --scheme dark,light`.
import { mkdirSync } from "node:fs";
import { sleep } from "../lib.mjs";

export async function shots(p, dir, tag) {
  mkdirSync(dir, { recursive: true });
  const shot = (name) => p.shot(`${dir}/${tag}-${name}.png`);
  /** One surface; what goes wrong there does not take the others with it. */
  const at = async (name, act, ms = 700) => {
    try {
      await act();
      await sleep(ms);
      await shot(name);
    } catch (e) {
      console.log(`${tag} ${name}: ${e.message.split("\n")[0]}`);
      await shot(`${name}-ERR`);
      await p.home();
    }
  };
  const close = async () => (await p.page.keyboard.press("Escape"), await sleep(400));
  const { S } = p.env;
  const go = (hash) => p.js((h) => (location.hash = h), hash);

  await at("agents", () => p.home());
  await at("agents-end", () => p.js(() => document.querySelector(".fg-pane__scroller").scrollTo(0, 9999)));
  await at("agents-swiped", async () => {
    await p.home();
    const { box } = await p.at(/^Audit accessibility/);
    await p.drag([330, box.y + 20], [150, box.y + 20]);
  });
  await at("agents-hold", async () => {
    await p.home();
    const { x, y } = await p.at(/^Rewrite the intro/);
    await p.finger("pointerdown", x, y);
    await sleep(700);
    p.last = [x, y];
    await p.lift();
  });
  await close();
  await at("new-agent", async () => (await p.home(), p.tap("New agent")));
  await at("new-agent-project", () => p.tap(/Change/));
  await close();
  await at("chat", async () => (await p.home(), p.open("Fix the login test")));
  await at("chat-up", () => p.js(() => document.querySelector(".fg-mobile-shell__scroller").scrollBy(0, -900)));
  await at("chat-menu", () => p.tap(/^More for/));
  await at("chat-rename", () => p.tap("Rename"));
  await close();
  await at("chat-stop", async () => (await p.tap(/^More for/), await sleep(400), p.tap("Stop and close")));
  await close();
  await at("chat-keyboard", async () => (await p.tap("css=[data-space=agent] textarea"), p.keyboard(336)));
  await at("chat-lines", () => p.page.keyboard.insertText("One line that is long enough to wrap on a phone,\nand a second\nand a third"));
  await p.page.keyboard.press("ControlOrMeta+a");
  await p.page.keyboard.press("Backspace");
  await at("chat-slash", () => p.page.keyboard.insertText("/"));
  await p.page.keyboard.press("Backspace");
  await p.keyboard(0);
  await at("chat-plus", async () => (await p.home(), await p.open("Rewrite the intro"), await sleep(600), p.tap("css=.fg-composer__plus")));
  await close();
  await at("chat-model", () => p.tap(/Opus/));
  await close();
  await at("chat-mode", () => p.tap(/Manual|Permission mode/));
  await close();
  await at("ask", async () => (await p.home(), p.open("Clean the build folder")));
  await at("working", async () => (await p.home(), p.open("Migrate the checkout")));
  await at("failed", async () => (await p.home(), p.open("Audit accessibility")));
  await at("terminal", async () => (await p.home(), await go(`#/agent/${S.shell}`), await p.page.waitForSelector(".xterm-screen")));
  await at("terminal-menu", () => p.tap(/^More for/));
  await close();
  await at("terminal-keyboard", async () => (await p.tap("css=.na-keys textarea"), p.keyboard(336)));
  await p.keyboard(0);
  await at("gone", () => go("#/agent/nobody"), 3200);
  await at("projects", async () => (await p.home(), p.tap("Projects")));
  await at("projects-add", () => p.tap("Add project folder"), 1200);
  await close();
  await at("project", () => p.tap(/^landing-site/));
  await at("project-menu", () => p.tap(/^More for/));
  await at("project-folder", () => p.tap("Change folder"), 1200);
  await close();
  await at("project-remove", async () => (await p.tap(/^More for/), await sleep(400), p.tap("Remove project")));
  await close();
  await at("changes", () => p.tap(/^Changes/), 1200);
  await close();
  await at("files", async () => (await go(`#/files/${p.env.W["landing-site"]}`)), 1200);
  await at("settings", async () => (await p.home(), p.tap("Settings")));
  await at("settings-end", () => p.js(() => document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTo(0, 9999)));
  await at("settings-search", async () => (await p.js(() => document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTo(0, 0)), await p.tap(/Search settings/), p.page.keyboard.insertText("corner")));
  await p.home();
  for (const s of ["appearance", "agents", "voice", "discord", "notifications", "workspaces", "files", "usage-data", "system", "mcp", "neural", "remote", "about", "nothing-here"]) await at(`settings-${s}`, () => go(`#/settings/${s}`), 900);
  await at("usage", () => go("#/usage"), 1500);
  await at("computers", async () => (await go("#/settings/remote"), await sleep(500), p.tap("Switch computer")));
  await at("sign-out", () => p.tap("Sign out"));
  await p.close();
}
