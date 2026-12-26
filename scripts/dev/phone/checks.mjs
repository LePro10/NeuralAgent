// What the phone has to do, by finger. See phone-check.mjs for how a case is written.
import { sleep } from "../lib.mjs";

const small = "360x740";
const wide = "852x393";
/** Every value once, as it changes. */
const changes = (a) => a.filter((v, i) => i === 0 || JSON.stringify(v) !== JSON.stringify(a[i - 1]));
const hash = (p) => p.js(() => location.hash);
const gone = (p) => p.page.waitForSelector("[data-space=agent]", { state: "detached" });
const go = (p, h) => p.js((h) => (location.hash = h), h);
/** Nothing lies over the page: no dialog, menu or sheet. */
const bare = (p) => p.js(() => ![...document.querySelectorAll("[role=dialog],[role=menu],[role=alertdialog],.fg-scrim")].some((e) => e.getBoundingClientRect().width > 1 && getComputedStyle(e).visibility !== "hidden" && !e.closest("[data-state=closed],[inert]")));
const screenAt = (p) => p.js(() => Math.round(document.querySelector("[data-space=agent]")?.getBoundingClientRect().left ?? -1));
/** The finger goes sideways from here: over the owner's own words, not over code (that scrolls itself). */
const wordsAt = async (p) => (await p.js(() => { const r = [...document.querySelectorAll("[data-space=agent] .fg-agent-turn__prompt")].at(-1).getBoundingClientRect(); return r.top + r.height / 2; }));
const still = (p) => p.page.waitForFunction(() => !document.querySelector(".fg-pane.is-moving, [data-moving]"));
const scroller = "[data-space=agent] .fg-mobile-shell__scroller";
const words = (p, sel = "body") => p.js((s) => document.querySelector(s)?.innerText ?? "", sel);
/** The end of the conversation and the top of what stands over it. */
const end = (p) =>
  p.js((s) => {
    const box = document.querySelector(s);
    const last = [...box.querySelectorAll("[data-entry]")].at(-1).getBoundingClientRect().bottom;
    return { last: Math.round(last), dock: Math.round(document.querySelector("[data-space=agent] .fg-mobile-shell__dock").getBoundingClientRect().top), left: Math.round(box.scrollHeight - box.clientHeight - box.scrollTop) };
  }, scroller);
const clear = async (p, t, when) => {
  await p.page.waitForSelector(`${scroller} [data-entry]`, { state: "attached" });
  await t.until(async () => {
    const e = await end(p);
    return e.last <= e.dock && e.left <= 2;
  }, `the last line does not stand clear above the prompt bar ${when}`, 2500);
};
/** Words cut off by the box they stand in. */
const cut = (p, sel) => p.js((s) => [...document.querySelectorAll(s)].flatMap((b) => [b, ...b.querySelectorAll("*")]).filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible").map((e) => e.textContent), sel);
const CARD = "rm -rf dist && pnpm build";
/** The row that asks, as it stands, for the message when it cannot be answered. */
const row = (p) => p.js(() => { const r = [...document.querySelectorAll("[data-space=tabs] [data-asks]")].find((x) => getComputedStyle(x).visibility !== "hidden"); return r ? `${r.dataset.state}: ${r.querySelector(".na-ask")?.outerHTML.slice(0, 500)}` : "no row asks"; });
/** The row that asks can be answered here and now. */
const answerable = (p) =>
  p.js(() => {
    // (A tab that was left keeps its pages, unseen: the project's page has the same row.)
    const seen = (sel) => [...document.querySelectorAll(`[data-space=tabs] ${sel}`)].filter((x) => getComputedStyle(x).visibility !== "hidden");
    return !seen(":is([data-room=tight], [data-arming])").length && seen("button").some((b) => b.textContent === "Allow" && !b.disabled && b.getAttribute("aria-disabled") !== "true");
  });
const allowed = (p) => p.env.answers().some((a) => a.answer === 1);

const chat = [
  {
    name: "a long chat opens at its end, in every frame, and says nothing it does not know",
    async run(p, t) {
      const seen = await p.frames(
        `const a = document.querySelector("[data-space=agent]"); if (!a) return null;
         const s = a.querySelector(".fg-mobile-shell__scroller"), c = a.querySelector(".cc-composer"), seen = (q) => { const e = c?.querySelector(q); return e && getComputedStyle(e).visibility !== "hidden" ? e.innerText : ""; };
         return { left: Math.round(s.scrollHeight - s.clientHeight - s.scrollTop), n: s.querySelectorAll("[data-entry]").length, says: seen(".fg-cc-model-picker") + seen(".cc-run__clock"), field: c?.querySelector("textarea")?.placeholder ?? "" };`,
        () => p.open("Fix the login test"),
        1500,
      );
      const full = seen.filter((f) => f.n);
      t.ok(full.length > 2, "the chat did not come");
      t.ok(full.every((f) => f.left <= 12), `not at its end: ${full.map((f) => f.left)}`);
      t.ok(!seen.some((f) => /Default|^0:00/.test(f.says)), "a value nobody knows is shown as one");
      t.equal(changes(seen.map((f) => f.field).filter(Boolean)).length, 1, "the words in the field change while it opens");
    },
  },
  {
    name: "the last line stays above the field: keyboard, more lines, and back",
    async run(p, t) {
      await p.open("Fix the login test");
      await t.until(() => p.js((s) => document.querySelectorAll(`${s} [data-entry]`).length > 0, scroller), "no chat");
      await clear(p, t, "as it opens");
      await p.tap("css=[data-space=agent] textarea");
      await p.keyboard(336);
      await clear(p, t, "over the keyboard");
      await p.page.keyboard.insertText("One line that is long enough to wrap on a phone,\nand a second\nand a third");
      await clear(p, t, "over four lines");
      await p.keyboard(0);
      await clear(p, t, "once the keyboard is gone");
      await p.page.fill("[data-space=agent] textarea", "");
      await clear(p, t, "with an empty field");
    },
  },
  {
    name: "what runs on under the prompt bar is gone beside it and below it",
    async run(p, t) {
      await p.open("Fix the login test");
      await clear(p, t, "as it opens");
      // The strip from the field's middle down to the screen's edge, but for the field: the same wherever the chat stands.
      const strips = await p.js(() => {
        const f = document.querySelector("[data-space=agent] .na-dock .fg-composer__field").getBoundingClientRect();
        const mid = Math.round(f.top + f.height / 2);
        return [{ x: 0, y: Math.ceil(f.bottom) + 1, width: innerWidth, height: innerHeight - Math.ceil(f.bottom) - 1 }, { x: 0, y: mid, width: Math.floor(f.left) - 1, height: innerHeight - mid }].filter((r) => r.width > 2 && r.height > 2);
      });
      const look = async () => (await Promise.all(strips.map((clip) => p.page.screenshot({ clip })))).map((b) => b.toString("base64")).join();
      const seen = [];
      // (The bar has come to rest: its edge light is the same in every picture.)
      for (let was = null, now = await look(); was !== now; [was, now] = [now, await look()]) await sleep(150);
      for (const up of [120, 233, 341]) {
        await p.js(([s, up]) => { const box = document.querySelector(s); box.scrollTop = box.scrollHeight - box.clientHeight - up; }, [scroller, up]);
        await sleep(500);
        seen.push(await look());
      }
      t.ok(strips.length && seen.every((x) => x === seen[0]), "words of the chat show beside or below the prompt bar");
    },
  },
  {
    name: "the last line stays above a card, also when it comes and goes",
    async run(p, t) {
      await p.env.asks(CARD);
      await p.open("Clean the build folder");
      await t.until(() => p.shown("Allow"), "no card");
      await clear(p, t, "over a card");
      await p.env.asks(Array.from({ length: 9 }, (_, i) => `echo step ${i} of a long command`).join("\n"));
      await t.until(async () => (await words(p, "[data-space=agent] .na-dock")).includes("echo step 0"), "the longer card did not come");
      await clear(p, t, "over a longer card");
      await p.env.asks();
      await t.until(async () => !(await p.shown("Allow")), "the card stays");
      await clear(p, t, "once the card is gone");
      await p.env.asks(CARD);
    },
  },
  {
    name: "turning the phone keeps the end of a chat in view",
    async run(p, t) {
      await p.open("Fix the login test");
      await t.until(() => p.js((s) => document.querySelectorAll(`${s} [data-entry]`).length > 0, scroller), "no chat");
      const was = p.size;
      await p.resize({ width: 852, height: 393 });
      await clear(p, t, "lying");
      await p.resize(was);
      await clear(p, t, "upright again");
    },
  },
  {
    name: "the commands of the field end under the clock",
    async run(p, t) {
      await p.open("Fix the login test");
      await p.tap("css=[data-space=agent] textarea");
      await p.keyboard(336);
      await p.page.keyboard.insertText("/");
      await t.until(() => p.js(() => document.querySelector(".fg-agent-composer__popup")?.getAnimations().every((a) => a.playState === "finished")), "no list");
      // (The keyboard is still on its way up when the list comes.)
      await t.until(() => p.js(() => {
        const l = document.querySelector(".fg-agent-composer__popup").getBoundingClientRect();
        return l.top >= parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-area-inset-top")) && l.bottom <= document.querySelector("[data-space=agent] .fg-composer__field").getBoundingClientRect().top + 1;
      }), "the list lies under the clock or over the field", 2500);
      await p.page.fill("[data-space=agent] textarea", "");
      await t.until(() => p.js(() => !document.querySelector(".fg-agent-composer__popup")), "the list stays");
    },
  },
];

const travel = [
  {
    name: "an agent comes in once and leaves the way it came; the list stands where it stood",
    async run(p, t) {
      const at = `const a = document.querySelector("[data-space=agent]"); return a ? Math.round(a.getBoundingClientRect().left) : -1;`;
      const y = await p.js(() => (document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTo(0, 120), document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTop));
      for (let i = 0; i < 2; i++) {
        const came = (await p.frames(at, () => p.open("Migrate the checkout"), 900)).filter((x) => x >= 0);
        t.ok(came.every((x, i) => !i || x <= came[i - 1] + 1), `it does not only come: ${changes(came)}`);
        t.equal(came.at(-1), 0, "it is not in place");
        const left = (await p.frames(at, () => p.back(), 900)).filter((x) => x >= 0);
        t.ok(left.every((x, i) => !i || x >= left[i - 1] - 1), `it does not only leave: ${changes(left)}`);
        await gone(p);
        t.equal(await p.js(() => document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTop), y, "the list moved");
      }
    },
  },
  {
    name: "a finger brings an agent back, holds it, and changes its mind",
    async run(p, t) {
      await p.open("Migrate the checkout");
      await t.until(async () => (await screenAt(p)) === 0, "not open");
      const y = await wordsAt(p);
      await p.drag([60, y], [160, y + 6], { hold: true });
      const held = await screenAt(p);
      t.ok(held > 60 && held < 105, `the screen is at ${held} under a finger that went 100`);
      await sleep(150);
      await p.lift();
      await t.until(async () => (await screenAt(p)) === 0, "let go early, it does not come back");
      t.ok((await hash(p)).startsWith("#/agent/"), "it left all the same");
      await p.drag([60, y], [330, y + 6]);
      await gone(p);
      t.equal(await hash(p), "#/agents", "not at the list");
    },
  },
  {
    name: "a finger takes an agent in the middle of its way in",
    async run(p, t) {
      await p.open("Migrate the checkout");
      await t.until(async () => (await screenAt(p)) === 0, "not open");
      await p.back();
      await gone(p);
      await p.tap(/^Migrate the checkout/);
      const { width } = p.size;
      await p.page.waitForFunction((w) => document.querySelector("[data-space=agent]")?.getBoundingClientRect().left < w - 90, width, { polling: "raf" });
      await p.drag([width - 60, 300], [width - 20, 303], { steps: 4, ms: 60, hold: true });
      // (The last bit of the way is painted a frame later.)
      await sleep(80);
      const a = await screenAt(p);
      await sleep(250);
      const b = await screenAt(p);
      t.ok(Math.abs(b - a) <= 1, `it goes on under the finger: ${a}, ${b}`);
      await p.lift();
      await sleep(700);
      const rest = await screenAt(p);
      t.ok(rest === 0 || (rest === -1 && (await hash(p)) === "#/agents"), `it stays half way: ${rest}`);
    },
  },
  {
    name: "Back twice at once goes back once",
    async run(p, t) {
      await p.tap("Projects");
      await p.tap(/^api-server/);
      await p.open("Migrate the checkout");
      await t.until(async () => (await screenAt(p)) === 0, "not open");
      const { x, y } = await p.at(/^Back to/);
      await p.press(x, y);
      await p.press(x, y);
      await sleep(900);
      t.ok((await hash(p)).startsWith("#/project/"), `it is at ${await hash(p)}`);
    },
  },
  {
    name: "a terminal: idle says nothing of work, the finger goes back from it",
    async run(p, t) {
      await go(p, `#/agent/${p.env.S.shell}`);
      await p.page.waitForSelector("[data-space=agent] .xterm-screen");
      await p.resize({ width: p.size.width, height: p.size.height - 40 });
      await sleep(1500);
      const says = await words(p, "[data-space=agent] .na-agent__run");
      t.ok(!/Working|Running/.test(says), `an idle terminal says ${says}`);
      t.equal((await p.env.state()).sessions[p.env.S.shell].status === "working", false, "and so does its state");
      t.equal(await p.js(() => document.querySelector("[data-space=agent] textarea:not(.xterm-helper-textarea)").placeholder), "Type a command", "a shell is no agent: its field");
      await p.drag([80, 300], [330, 306]);
      await gone(p);
    },
  },
  {
    name: "a phone on its side: nothing of a terminal lies under the camera",
    size: wide,
    async run(p, t) {
      await go(p, `#/agent/${p.env.S.shell}`);
      await p.page.waitForSelector("[data-space=agent] .xterm-screen");
      const under = () => p.js(() => { const r = document.querySelector("[data-space=agent] .xterm-screen").getBoundingClientRect(), css = getComputedStyle(document.documentElement), px = (s) => parseFloat(css.getPropertyValue(`--safe-area-inset-${s}`)) || 0; return [px("left") - r.left, r.right - (innerWidth - px("right"))].some((v) => v > 1); });
      await t.until(async () => !(await under()), "letters lie under the camera");
    },
  },
  {
    name: "another agent that waits is seen on Back",
    async run(p, t) {
      await p.env.asks(CARD);
      await t.until(() => p.shown("Allow"), "nothing asks");
      await p.open("Fix the login test");
      await t.until(
        () =>
          p.js(() => {
            const b = document.querySelector(".na-agent__nav--mark .fg-navbar__back");
            const s = b && getComputedStyle(b, "::after");
            return s && parseFloat(s.width) >= 7 && s.opacity === "1" && s.backgroundImage === "none" && !/transparent|, 0\)/.test(s.backgroundColor);
          }),
        "no dot",
      );
      t.ok(await p.shown(/another agent needs you/), "and nobody says so");
    },
  },
  {
    name: "tabs keep their place, a tab tapped again goes to its top",
    async run(p, t) {
      await p.tap("Projects");
      await p.tap(/^api-server/);
      await p.tap("Settings");
      await p.tap("Projects");
      t.ok((await hash(p)).startsWith("#/project/"), "the project is gone");
      await p.tap("Projects");
      await t.until(async () => (await hash(p)) === "#/projects", "still in the project");
      await p.tap("Agents");
      await t.until(async () => (await hash(p)) === "#/agents", "not at the agents");
    },
  },
  {
    name: "an agent that is gone says so and leads back",
    async run(p, t) {
      await go(p, "#/agent/nobody");
      await t.until(async () => /This agent is gone/.test(await words(p)), "it does not say so");
      await p.tap("Back to Agents");
      await gone(p);
    },
  },
];

const asks = [
  {
    name: "a waiting row that was swiped aside can still be answered",
    async run(p, t) {
      await p.env.asks(CARD);
      if (!(await t.until(() => answerable(p), "").catch(() => false))) throw new Error(`no card: ${await row(p)}, ${(await p.env.state()).sessions[p.env.S.ask].status}`);
      const { box } = await p.at(/^Clean the build folder/);
      const { width } = p.size;
      await p.drag([width - 60, box.y + 14], [80, box.y + 16], { hold: true });
      await sleep(900);
      await p.lift();
      await sleep(900);
      await p.press(width / 2, 150);
      await t.until(() => p.js(() => Math.abs(document.querySelector("[data-space=tabs] .fg-ask, [data-space=tabs] [data-room]")?.getBoundingClientRect().left ?? 0) < 40), "the row does not come back");
      await t.until(() => answerable(p), "the row says there is no room");
      await sleep(600);
      await p.tap("Allow");
      await t.until(() => allowed(p), "Allow does nothing");
      await p.env.asks(CARD);
    },
  },
  {
    name: "after an answer the list stays where it is",
    size: small,
    async run(p, t) {
      await p.env.asks(CARD);
      await t.until(() => answerable(p), "no card");
      await sleep(600);
      await p.tap("Allow");
      await t.until(() => allowed(p), "Allow does nothing");
      // It works for a moment and asks again, a few times: its row goes down to the others and comes back, the keyboard's place with it.
      for (let i = 0; i < 5; i++) {
        await p.env.asks(CARD);
        await sleep(1500);
        t.equal(await p.js(() => Math.round(document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTop)), 0, `the list ran after the answered row (${i})`);
      }
    },
  },
  {
    name: "a waiting row survives scrolling to the edge, a turn, and a visit elsewhere",
    size: small,
    async run(p, t) {
      await p.env.asks(CARD);
      if (!(await t.until(() => answerable(p), "").catch(() => false))) throw new Error(`no card: ${await row(p)}, ${(await p.env.state()).sessions[p.env.S.ask].status}`);
      // Its answers stand on the lower edge, then its words under the bar.
      for (const edge of ["end", "start"]) {
        await p.js((edge) => [...document.querySelectorAll("[data-space=tabs] button")].find((b) => b.textContent === "Allow").scrollIntoView({ block: edge }), edge);
        await sleep(900);
        await p.js(() => document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTo(0, 0));
        await t.until(() => answerable(p), `no answer after it stood at the ${edge} of the screen`, 3000);
      }
      const was = p.size;
      await p.resize({ width: 740, height: 360 });
      await sleep(900);
      await p.resize(was);
      await t.until(() => answerable(p), "no answer after a turn");
      await p.open("Fix the login test");
      await sleep(900);
      await p.back();
      await gone(p);
      await p.js(() => document.querySelector("[data-space=tabs] .fg-pane__scroller").scrollTo(0, 0));
      await t.until(() => answerable(p), "no answer after a visit to another agent");
      await sleep(600);
      await p.tap("Allow");
      await t.until(() => allowed(p), "Allow does nothing");
      await p.env.asks(CARD);
    },
  },
  {
    name: "what lies faded under the bar was not read: Allow waits",
    size: small,
    async run(p, t) {
      await p.env.asks(Array.from({ length: 4 }, (_, i) => `rm -rf build-${i}`).join("\n"));
      await t.until(() => p.js(() => [...document.querySelectorAll("[data-space=tabs] button")].some((b) => b.textContent === "Allow")), "no card");
      await sleep(700);
      // The command stands behind the clock, the answers in the middle of the screen.
      await p.js(() => {
        const s = document.querySelector("[data-space=tabs] .fg-pane__scroller");
        const b = [...s.querySelectorAll("button")].find((b) => b.textContent === "Allow");
        s.scrollBy(0, b.getBoundingClientRect().top - 150);
      });
      await sleep(700);
      const at = await p.js(() => [...document.querySelectorAll("[data-space=tabs] button")].find((b) => b.textContent === "Allow").getBoundingClientRect().toJSON());
      t.ok(at.top < 230, "the list does not scroll that far");
      {
        await p.press(at.x + at.width / 2, at.y + at.height / 2);
        await sleep(700);
        t.ok(!allowed(p), "a yes to a command nobody saw");
      }
      await p.env.asks(CARD);
    },
  },
];

const menus = [
  {
    name: "New agent: the menu is whole, changes the project, and leaves nothing behind",
    size: small,
    async run(p, t) {
      for (const way of ["Escape", "outside"]) {
        await p.tap("New agent");
        await p.tap(/Change/);
        await t.until(() => p.shown("landing-site"), "no projects to choose from");
        await p.tap("landing-site");
        await t.until(() => p.shown(/In landing-site/), "the choice is not shown");
        const r = await p.js(() => {
          const m = [...document.querySelectorAll("[role=menu]")].at(-1).getBoundingClientRect();
          return { top: m.top, bottom: m.bottom, h: innerHeight, safe: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--safe-area-inset-top")) };
        });
        t.ok(r.top >= r.safe && r.bottom <= r.h, `the menu stands at ${JSON.stringify(r)}`);
        if (way === "Escape") await p.page.keyboard.press("Escape");
        else await p.press(40, r.h - 200 > r.bottom ? r.h - 200 : 200);
        await t.until(() => bare(p), `${way} leaves the menu`);
        t.equal(await hash(p), "#/agents", "the tap went through to the list");
      }
    },
  },
  {
    name: "the agent's menu: rename, stop and close ask first, Back closes what is open",
    size: small,
    async run(p, t) {
      await p.open("Rewrite the intro");
      for (let i = 0; i < 2; i++) {
        await p.tap(/^More for/);
        await p.tap("Rename");
        await t.until(() => p.shown("Name"), "no field for the name");
        t.equal(await p.js(() => document.activeElement?.value), "Rewrite the intro", "the name is not there to be changed");
        await p.page.keyboard.press("Escape");
        await t.until(() => bare(p), "the dialog stays");
      }
      await p.tap(/^More for/);
      await p.tap("Stop and close");
      await t.until(async () => /Stop and close Rewrite the intro\?/.test(await words(p)), "it does not ask");
      t.equal(await cut(p, "[role=dialog] button, [role=alertdialog] button"), [], "words that do not fit their button");
      await p.js(() => history.back());
      await t.until(() => bare(p), "Back does not close the question");
      t.ok((await hash(p)).startsWith("#/agent/"), "Back left the agent");
      t.ok(Object.values((await p.env.state()).sessions).find((s) => s.title === "Rewrite the intro")?.alive, "the agent is gone");
    },
  },
  {
    name: "every button is as large as a fingertip, no field makes the page zoom",
    size: small,
    async run(p, t) {
      const audit = () =>
        p.js(() => {
          const out = [];
          for (const b of document.querySelectorAll("button,a[href],[role=menuitem],[role=switch],[role=radio]")) {
            const r = b.getBoundingClientRect();
            if (!r.width || r.top < 80 || r.bottom > innerHeight - 8 || b.closest(".fg-agent-msg__actions, [inert], .fg-drawer__grabber, .xterm")) continue;
            const hit = (x, y) => b.contains(document.elementFromPoint(x, y));
            const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
            if (!hit(cx, cy) || cy > innerHeight - 130) continue;
            const reach = (dx, dy) => { let n = 0; while (n < 30 && hit(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
            const [w, h] = [reach(1, 0) + reach(-1, 0) + 1, reach(0, 1) + reach(0, -1) + 1];
            if (w < 43 || h < 43) out.push(`${(b.getAttribute("aria-label") ?? b.innerText).slice(0, 30)} ${w}x${h}`);
          }
          for (const f of document.querySelectorAll("input:not([type=range],[type=file],[type=checkbox],[type=radio]),textarea:not(.xterm-helper-textarea)")) if (f.offsetWidth && parseFloat(getComputedStyle(f).fontSize) < 16) out.push(`field ${f.getAttribute("aria-label") ?? f.placeholder} ${getComputedStyle(f).fontSize}`);
          return out;
        });
      const bad = {};
      const places = () => p.js(() => [...document.querySelectorAll(".fg-pane")].map((e) => Math.round(e.getBoundingClientRect().left) + getComputedStyle(e).visibility).join());
      const look = async (name) => {
        // (On a busy computer a page takes its time to come in.)
        await sleep(500);
        for (let was; was !== (was = await places()); ) await sleep(150);
        const l = await audit();
        if (l.length) bad[name] = l;
      };
      await look("agents");
      await p.open("Migrate the checkout");
      await look("chat");
      await p.back();
      await gone(p);
      await go(p, `#/agent/${p.env.S.shell}`);
      await p.page.waitForSelector("[data-space=agent] .xterm-screen");
      await look("terminal");
      for (const h of ["#/projects", `#/project/${p.env.W["landing-site"]}`, "#/settings", "#/settings/appearance", "#/settings/notifications", "#/settings/remote", "#/settings/system"]) {
        await go(p, h);
        await look(h);
      }
      t.equal(bad, {}, "too small for a finger");
    },
  },
];

const projects = [
  {
    name: "changing a project's folder starts where it lies, and home is never one tap away",
    async run(p, t) {
      const path = async () => (await p.env.state()).workspaces.find((w) => w.name === "api-server").path;
      const was = await path();
      await p.tap("Projects");
      await p.tap(/^api-server/);
      for (let i = 0; i < 2; i++) {
        await p.tap(/^More for/);
        await p.tap("Change folder");
        await t.until(async () => /Folder of api-server/.test(await words(p, "[role=dialog]")), "no dialog");
        await t.until(() => p.js(() => !!document.querySelector("[role=dialog] .fg-folder-picker")), "no folders");
        t.ok(await p.js(() => document.querySelector("[role=dialog] .na-add__do").disabled), "a folder can be taken that nobody chose");
        t.ok(!(await p.shown("Another computer…")), "it offers another computer");
        await p.page.keyboard.press("Escape");
        await t.until(() => bare(p), "the dialog stays");
      }
      t.equal(await path(), was, "the folder changed");
    },
  },
  {
    name: "adding a project opens on folders and closes twice alike",
    size: small,
    async run(p, t) {
      await p.tap("Projects");
      for (const way of ["Escape", "Close"]) {
        await p.tap("Add project folder");
        await t.until(() => p.js(() => !!document.querySelector("[role=dialog] .fg-folder-picker")), "no folders");
        const r = await t.until(() => p.js(() => { const d = document.querySelector("[role=dialog]"); return d.getAnimations({ subtree: true }).some((a) => a.playState === "running") ? null : d.getBoundingClientRect().toJSON(); }), "it never rests");
        // (It pours frame by frame, which no animation of the page shows: a tap lands on what stands still.)
        const at = () => p.js(() => JSON.stringify(document.querySelector("[role=dialog] .fg-dialog__close").getBoundingClientRect()));
        for (let was = ""; was !== (was = await at()); ) await sleep(150);
        // (The stand-in's home is empty.)
        t.ok(/No folders in/.test(await words(p, "[role=dialog]")), "an empty folder says nothing");
        t.ok(r.top >= 28 && r.bottom <= p.size.height, `the dialog stands at ${r.top}–${r.bottom}`);
        if (way === "Escape") await p.page.keyboard.press("Escape");
        else await p.tap(/^Close/);
        await t.until(() => bare(p), `${way} leaves the dialog`);
      }
    },
  },
  {
    name: "the changes of a project: whole branch, a way back to the button",
    async run(p, t) {
      await go(p, `#/project/${p.env.W["landing-site"]}`);
      for (let i = 0; i < 2; i++) {
        await p.tap(/^Changes/);
        await t.until(() => p.js(() => !!document.querySelector(".na-changes__name")), "no branch");
        await t.until(() => p.js(() => ["name", "where"].every((n) => { const e = document.querySelector(`.na-changes__${n}`); return e.scrollWidth <= e.clientWidth + 1; })), "the branch or its state is cut");
        await p.page.keyboard.press("Escape");
        await t.until(() => bare(p), "the sheet stays");
        await t.until(() => p.shown(/^Changes/), "the button it came from is gone");
      }
    },
  },
  {
    name: "a new project: what it says stands on the page's gutter",
    async run(p, t) {
      const w = await p.env.req("workspace_add", { path: `${process.env.NEURALAGENT_HOME}-cli/user` });
      try {
        await go(p, `#/project/${w.id}`);
        await t.until(() => p.js(() => !!document.querySelector(".na-list__note")), "no note");
        const pad = await p.js(() => { const e = [...document.querySelectorAll(".na-list__note")].at(-1); return e.getBoundingClientRect().left + parseFloat(getComputedStyle(e).paddingLeft); });
        t.ok(pad >= 16, `its words begin at ${pad}`);
      } finally {
        await p.env.req("workspace_remove", { id: w.id });
      }
    },
  },
  {
    name: "files of a project: into a folder and back",
    async run(p, t) {
      await go(p, `#/project/${p.env.W["landing-site"]}`);
      if (!(await p.shown("Files"))) return;
      await p.tap("Files");
      await t.until(async () => (await hash(p)).startsWith("#/files/"), "no files");
      await still(p);
      await p.drag([80, 500], [340, 504]);
      await t.until(async () => (await hash(p)).startsWith("#/project/"), "the finger does not go back");
    },
  },
];

const settings = [
  {
    name: "settings: a search finds the corners of the screen and leads there",
    async run(p, t) {
      await p.tap("Settings");
      await p.tap(/Search settings/);
      await p.page.keyboard.insertText("corner");
      await p.tap(/^Screen corners/);
      await t.until(() => p.js(() => { const r = document.querySelector("[data-setting=screen-corners]")?.getBoundingClientRect(); return r && r.top > 60 && r.bottom < innerHeight - 80; }), "the row is not in view");
    },
  },
  {
    name: "the bell in Settings says what really arrives",
    engine: "chromium",
    async run(p, t) {
      // This browser blocks notifications: none comes, and nobody chose one.
      await p.tap("Settings");
      const bell = () => p.js(() => [...document.querySelectorAll("[data-space=tabs] .fg-setting")].find((r) => /^Notifications/.test(r.textContent))?.textContent);
      await t.until(async () => (await bell()) === "NotificationsSound only", `it says ${await bell()}`);
    },
  },
  {
    name: "the tour points at things on this screen, to its last step",
    size: small,
    async run(p, t) {
      await p.tap("Settings");
      await p.tap(/^About/);
      await p.tap(/Take the tour again/);
      for (const title of ["Your turn comes first", "Start an agent", "Everything else"]) {
        await t.until(async () => (await words(p, ".fg-tour__title")) === title, `no step "${title}"`);
        await sleep(700);
        const at = await p.js(() => { const r = document.querySelector(".fg-tour__hole").getBoundingClientRect(); return { left: r.left, right: innerWidth - r.right, top: r.top, bottom: innerHeight - r.bottom }; });
        t.ok(Object.values(at).every((v) => v >= 2), `${title}: its light is cut by the edge of the screen: ${JSON.stringify(at)}`);
        await p.tap(/^(Next|Done)$/);
      }
      await t.until(() => p.js(() => !document.querySelector(".na-tour")), "the tour stays");
      // Settings opens where it was left: back to its top.
      await p.tap("Settings");
      await p.tap("Settings");
      await t.until(() => p.shown(/^Appearance/), "a tap on the open tab does not lead to its top");
    },
  },
  {
    name: "settings: every section opens, says where things are, and goes back",
    async run(p, t) {
      await p.tap("Settings");
      const names = await p.js(() => [...document.querySelectorAll("[data-space=tabs] .fg-setting")].map((r) => (r.querySelector(".fg-setting__label") ?? r).textContent.trim()));
      t.ok(names.length > 10 && names.includes("Projects") && !names.includes("Workspaces"), `the sections are ${names}`);
      for (const n of names.slice(1)) {
        await p.tap(new RegExp(`^${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
        await t.until(async () => (await hash(p)) !== "#/settings", `${n} does not open`);
        const text = await t.until(async () => {
          const s = await p.js(() => [...document.querySelectorAll("[data-space=tabs] .fg-pane")].at(-1)?.innerText ?? "");
          return s.length > 60 && s;
        }, `${n} is empty`);
        if (n === "Projects") t.ok(await p.js(() => [...document.querySelectorAll("[data-space=tabs] .fg-pane")].at(-1).querySelector(".fg-setting").getBoundingClientRect().height < 80), "a project's row is squeezed into a column of words");
        t.ok(!/this computer|this Mac\b|pane of/i.test(text) || n === "Usage", `${n} speaks of this computer: ${/.{0,40}(this computer|this Mac\b|pane of).{0,30}/i.exec(text)?.[0]}`);
        await p.js(() => history.back());
        await t.until(async () => (await hash(p)) === "#/settings", `no way back from ${n}`);
        await sleep(350);
      }
    },
  },
];

const remote = [
  {
    name: "this device says whether it is connected; another computer starts at its agents",
    async run(p, t) {
      await p.tap("Settings");
      await p.tap(/Connected · Account and devices/);
      await t.until(async () => /\nConnected\n/.test(await words(p, "[data-space=tabs]")), "the computer's row does not say Connected");
      await p.tap("Switch computer");
      await p.tap(/Online/);
      await t.until(async () => (await hash(p)) === "#/agents", "it lands elsewhere");
      await p.page.waitForSelector(".na-agent-row");
      await p.tap("Settings");
      await t.until(async () => (await hash(p)) === "#/settings", "Settings still stands on the last page");
    },
  },
  {
    name: "a computer out of reach: said in plain words, nothing offered that needs it, back by itself",
    allow: /WebSocket|Failed to (load|fetch)|network connection|Could not connect|remote:|ERR_/i,
    async run(p, t) {
      await p.env.relayDown();
      try {
        await t.until(async () => /Can't reach|Connecting to/.test(await words(p)), "nothing says that the computer is out of reach", 20_000);
        t.ok(await p.shown("Try again"), "no way to try again");
        t.ok(await p.js(() => document.querySelector("[aria-label='New agent']").disabled), "it offers a new agent");
        await p.tap(/^Fix the login test/);
        await t.until(() => p.js(() => !!document.querySelector("[data-space=agent] [data-na-dock=notice]")), "the agent's screen does not say so");
        await t.until(() => p.js(() => !!document.querySelector("[data-space=agent] [data-entry]") || Number(getComputedStyle(document.querySelector("[data-space=agent] .cc-opening") ?? document.body).opacity) === 1 && /Opening the chat/.test(document.querySelector("[data-space=agent]").innerText)), "an empty chat says nothing");
        await p.back();
        await gone(p);
        await p.tap("Settings");
        await p.tap(/Account and devices/);
        await t.until(async () => /Reconnecting…/.test(await words(p, "[data-space=tabs]")), "this device still says Connected");
        await p.tap("Switch computer");
        await t.until(async () => /keeps trying by itself/.test(await words(p)), "the list does not say why");
        const text = await words(p);
        t.ok(!/\bOnline\b/.test(text), "it still says Online");
        t.ok(/[a-z]\. NeuralAgent keeps/.test(text), `two sentences run into one: ${text}`);
      } finally {
        await p.env.relayUp();
      }
      await t.until(() => p.shown(/Online/), "it does not come back by itself", 40_000);
      await p.tap(/Online/);
      await p.page.waitForSelector(".na-agent-row");
    },
  },
];

const door = [
  {
    name: "sign-in: nothing moves when the ways to sign in arrive, and without a connection it says so",
    out: true,
    allow: /Failed to load|ERR_|access control|cannot load/i,
    async run(p, t) {
      await p.page.route("**/api/config", async (r) => (await sleep(9000), await r.fulfill({ json: { providers: ["google", "github", "neural"] } }).catch(() => {})));
      await p.page.goto(`${p.env.relay}/app/`);
      await p.page.waitForSelector(".na-remote__title", { timeout: 15_000 });
      const y = () => p.js(() => Math.round(document.querySelector(".na-remote__title").getBoundingClientRect().top));
      await sleep(400);
      const a = await y();
      await t.until(() => p.shown("Continue with Google"), "no way to sign in", 12_000);
      t.ok(Math.abs((await y()) - a) <= 1, `the title went from ${a} to ${await y()}`);
      await p.page.unroute("**/api/config");
      await p.page.route("**/api/config", (r) => r.abort());
      await p.page.goto(`${p.env.relay}/app/?again`);
      await t.until(async () => /cannot be reached/.test(await words(p)), "it says nothing", 15_000);
      await p.page.unroute("**/api/config");
      await t.until(() => p.shown("Test sign-in"), "it does not try again by itself", 10_000);
    },
  },
  {
    name: "sign-in with too many devices says where to remove one",
    out: true,
    allow: /status of 400/,
    async run(p, t) {
      p.env.sql("insert into devices(id,user_id,name,platform,kind,created_at,last_seen) select 'old'||value, (select id from users limit 1), 'Old phone '||value, 'web', 'client', 1, 1 from generate_series(1,25)");
      await p.page.fill("#test-email", p.env.email);
      await p.tap("Test sign-in");
      await t.until(async () => /too many devices/.test(await words(p)), "it does not say so");
      t.ok(/Settings → Remote access/.test(await words(p)), "it does not say what to do");
      p.env.forget();
      await p.page.fill("#test-email", p.env.email);
      await p.tap("Test sign-in");
      await t.until(() => p.shown(/Online/), "and then it does not let me in");
    },
  },
  {
    name: "several computers: each says Offline, the reason stands once",
    out: true,
    size: small,
    async run(p, t) {
      p.env.sql("insert into devices(id,user_id,name,platform,kind,created_at,last_seen) select 'host'||value, (select id from users limit 1), 'Old Mac '||value, 'macos', 'host', 1, 1 from generate_series(1,4)");
      try {
        await p.page.fill("#test-email", p.env.email);
        await p.tap("Test sign-in");
        await t.until(() => p.shown(/Old Mac 4/), "no computers");
        const text = await words(p);
        t.equal([(text.match(/^Offline$/gm) ?? []).length, (text.match(/asleep/g) ?? []).length], [4, 1], "rows and reason");
        await p.tap(/Old Mac 2/);
        await t.until(async () => /Old Mac 2 is offline/.test(await words(p)), "it does not say so", 15_000);
        await p.tap("Other computer");
        await t.until(() => p.shown(/Online/), "no way back to the list");
      } finally {
        p.env.sql("delete from devices where id like 'host%'");
      }
    },
  },
  {
    name: "pairing: the key in groups of four, a spent code says what to do",
    out: true,
    // (The link opens while the sign-in page still asks for its options: WebKit names the cut request.)
    allow: /status of 4|api\/config due to access control/,
    size: small,
    async run(p, t) {
      const { url } = await p.env.req("remote_pair");
      await p.page.goto(url);
      await p.page.waitForSelector(".na-key");
      t.equal(await p.js(() => [...document.querySelectorAll(".na-key > span")].map((s) => s.textContent.split(" ").map((g) => g.length))), [[4, 4, 4, 4], [4, 4, 4, 4]], "the key");
      t.ok(await p.js(() => document.querySelector(".na-key").getBoundingClientRect().right < innerWidth - 16), "the key runs off the screen");
      await p.tap("Connect");
      await p.page.waitForSelector(".na-agent-row", { timeout: 20_000 });
      await p.page.goto(`${url.split("#")[0]}?again#${url.split("#")[1]}`);
      await p.tap("Connect");
      await t.until(async () => /Show a new/i.test(await words(p)), "a spent code says nothing");
      t.ok(!(await p.shown("Connect")), "it can be tried again, and only fail");
      await p.tap("Cancel");
      await t.until(async () => !/Add this device/.test(await words(p)), "Cancel does nothing");
    },
  },
  {
    name: "remote access switched off for the account says what to do",
    out: true,
    async run(p, t) {
      p.env.sql("update users set remote=0");
      try {
        await p.page.fill("#test-email", p.env.email);
        await p.tap("Test sign-in");
        await t.until(async () => /Remote access is off/.test(await words(p)), "it does not say so");
        t.ok(/Ask the person/.test(await words(p)), "and not what to do");
        await p.tap("Sign out");
        await p.tap("Cancel");
        await t.until(() => bare(p), "the question stays");
      } finally {
        p.env.sql("update users set remote=1");
      }
    },
  },
  {
    name: "Disconnect remote leads to the computers, not to a dead app",
    out: true,
    async run(p, t) {
      await p.signIn();
      await p.tap("Settings");
      await p.tap(/Account and devices/);
      try {
        await p.tap("Disconnect remote");
        await p.tap("Cancel");
        await t.until(() => bare(p), "the question stays");
        await p.tap("Disconnect remote");
        await p.tap("Disconnect");
        await t.until(async () => /Your computers/.test(await words(p)), "it stays where it was");
        await t.until(async () => /\nOffline\n/.test(await words(p)), "the computer is not shown as offline");
      } finally {
        await p.env.req("remote_enable", { enabled: true });
      }
    },
  },
];

export const cases = [...chat, ...travel, ...asks, ...menus, ...projects, ...settings, ...remote, ...door];
