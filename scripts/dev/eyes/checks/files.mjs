// The Files pane: a folder like Finder's, a file beside or in place of it, the editor that loses
// nothing, pictures, PDF, sound and film, and files that must not run anything here.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { sleep } from "../../lib.mjs";
import { inside } from "../inside.mjs";
import { chat, press, there } from "../talk.mjs";
import { FRONT, go, rest, tiles } from "./panes.mjs";
import { calm } from "./tabs.mjs";

const F = `${FRONT} .na-files`;
const DIR = "eyes-files";
const at = (e, ...p) => [`${e.home}-cli/ws/landing-site`, DIR, ...p].join("/");

// ── the files: small, and made here ──
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h, 0x80);
  for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0;
  const part = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [len, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    len.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw)), part("IEND", Buffer.alloc(0))]);
}
function wav(seconds = 1, rate = 8000) {
  const b = Buffer.alloc(44 + seconds * rate, 128);
  b.write("RIFF", 0), b.writeUInt32LE(b.length - 8, 4), b.write("WAVEfmt ", 8), b.writeUInt32LE(16, 16), b.writeUInt16LE(1, 20), b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24), b.writeUInt32LE(rate, 28), b.writeUInt16LE(1, 32), b.writeUInt16LE(8, 34), b.write("data", 36), b.writeUInt32LE(b.length - 44, 40);
  return b;
}
/** One page, and a script that must not run. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R/OpenAction<</S/JavaScript/JS(app.alert\\("ran"\\);)>>>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length 47>>stream
BT /F1 28 Tf 40 200 Td (Hello from a PDF) Tj ET
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Size 6/Root 1 0 R>>
%%EOF`;
const MP4 = "AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMybW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAZAAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAl10cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAAZAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAACAAAAAgAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAGQAAAAAAABAAAAAAHVbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAEABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABgG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAUBzdGJsAAAAwHN0c2QAAAAAAAAAAQAAALBhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAACAAIABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMiBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAANmF2Y0MBZAAK/+EAGWdkAAqscgRJbARAAAADAEAAAAMCg8SJYRgBAAZo6EOPLIv9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAOWwAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAIAAAgAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAIAAAABAAAAHHN0c3oAAAAAAAAAAAAAAAIAAALRAAAADgAAABRzdGNvAAAAAAAAAAEAAANiAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2My4xLjEwMgAAAAhmcmVlAAAC521kYXQAAAKvBgX//6vcRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY1IHIzMjIyIGIzNTYwNWEgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDI1IC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MTYgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDEzMyBtZT11bWggc3VibWU9MTAgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0yNCBjaHJvbWFfbWU9MSB0cmVsbGlzPTIgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0xIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9OCBiX3B5cmFtaWQ9MiBiX2FkYXB0PTIgYl9iaWFzPTAgZGlyZWN0PTMgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj01IHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NjAgcmM9Y3JmIG1idHJlZT0xIGNyZj0yMy4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAGmWIgQACH/7mwPmWVQ1Xf/1pPSv4zSLY593fAAAACkGaCC2If//+q4A=";
const EVIL = "<script>top.document.title = 'ran'; parent.__ran = 1; window.__ran = 1</script>";
const LINES = Array.from({ length: 300 }, (_, i) => `export const line${i + 1} = ${i + 1};`).join("\n") + "\n";

function make(e) {
  rmSync(at(e), { recursive: true, force: true });
  mkdirSync(at(e, "many"), { recursive: true });
  mkdirSync(at(e, "nothing"), { recursive: true });
  mkdirSync(at(e, "a-folder-with-a-long-name/another-one-inside-it/and-one-more-below"), { recursive: true });
  const put = (name, data) => writeFileSync(at(e, name), data);
  for (let i = 1; i <= 60; i++) put(`many/file-${String(i).padStart(2, "0")}.txt`, `${i}\n`);
  put("a-folder-with-a-long-name/another-one-inside-it/and-one-more-below/deep.ts", "export const deep = 1;\n");
  put("code.ts", LINES);
  put("windows.txt", "one\r\ntwo\r\n");
  put("notes.md", "# Notes\n\nSee [the code](code.ts) and ![small](small.png).\n");
  put("small.png", png(120, 80));
  put("tall.png", png(900, 3000));
  put("page.pdf", PDF);
  put("tone.wav", wav());
  put("film.mp4", Buffer.from(MP4, "base64"));
  put("wrong.pdf", `<html><body>${EVIL}</body></html>`);
  put("wrong.html", `<html><body>${EVIL}<img src=x onerror="top.document.title='ran'"></body></html>`);
  put("wrong.svg", `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" onload="top.document.title='ran'">${EVIL}<rect width="40" height="40"/></svg>`);
  put("data.bin", Buffer.from([0, 1, 2, 3, 0, 255, 254, 0]));
  put("old.txt", Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
}

// ── what is seen ──
const row = (name) => `css=${F} [data-row="${name}"] button`;
const names = (e) => e.js(`return [...document.querySelectorAll("${F} .na-files__level [data-row]")].map((r) => r.dataset.row)`);
/** The row that has the keyboard. */
const lit = (e) => e.js(`return document.activeElement.closest("${F} [data-row]")?.dataset.row ?? document.querySelector("${F} [data-row][aria-selected=true], ${F} [data-row] [aria-current=true]")?.closest("[data-row]").dataset.row ?? null`);
const inFiles = (e) => e.js(`return !!document.activeElement.closest("${F}")`);
const crumbs = (e) => e.js(`return document.querySelector("${F} .na-files__crumbs").innerText.replace(/\\s+/g, " ").trim()`);
const has = (e, q) => e.js(`return !!document.querySelector(${JSON.stringify(`${F} ${q}`)})?.checkVisibility()`);
const body = (e) => e.js(`return document.querySelector("${F} .na-file__body")?.innerText ?? ""`);
const asks = (e, word) => e.js(`return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((d) => d.innerText.includes(${JSON.stringify(word)}))`);
const typing = (e) => e.js(`return document.activeElement.matches("${F} textarea")`);

/** Chooses an entry of the open menu, once the menu stands. */
export async function choose(e, t, word) {
  await t.until(() => e.js(`return !!document.querySelector('[role="menu"]')`), "no menu");
  await sleep(300);
  const at = await e.js(`const r = [...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((x) => x.innerText.trim().startsWith(${JSON.stringify(word)}))?.getBoundingClientRect(); return r ? "xy=" + (r.x + 30) + "," + (r.y + r.height / 2) : null;`);
  t.ok(at, `the menu has no "${word}"`);
  await e.click(at);
}

/** Files in a tab of its own (wide: the folder beside the file), in the test folder. */
async function open(e, t) {
  make(e);
  await go(e, t, "landing-site");
  await e.key("cmd+t");
  await e.click('css=[role="dialog"] [aria-label="Files"]').catch(() => e.click("Files"));
  await t.until(() => has(e, `[data-row="${DIR}"]`), "no folder", 8000);
  await calm(e, t, "New tab");
  await t.until(() => inFiles(e), "Files has no keyboard");
  await enter(e, t, DIR);
  // (The folder as the case before knew it stands there for a moment.)
  const real = readdirSync(at(e)).sort().join();
  await t.until(async () => (await names(e)).sort().join() === real, "the list is not what is in the folder", 9000);
}
async function enter(e, t, name) {
  await e.click(row(name));
  await t.until(async () => (await crumbs(e)).endsWith(name) && !(await has(e, `.na-files__level [data-row="${name}"]`)), `${name} does not open`);
}
async function show(e, t, name) {
  await e.click(row(name));
  await t.until(async () => (await crumbs(e)).endsWith(name) && (await e.js(`return !document.querySelector("${F} .na-file__loading")`)), `${name} does not show`, 8000);
}
async function leave(e, t) {
  const last = 'css=.na-wsbar__tabs [aria-selected="true"] .na-wsbar__close';
  await e.click(last);
  await t.until(() => e.js(`return !document.querySelector("${F}")`), "the tab does not close");
  rmSync(at(e), { recursive: true, force: true });
}

export const cases = [
  {
    name: "opening Files beside a chat: the chat is never blank, the pane comes with its rows",
    async run(e, t) {
      await go(e, t, "landing-site");
      const before = (await tiles(e)).length;
      const seen = await t.frames(
        `const p = [...document.querySelectorAll("${FRONT} .na-pane")]; const f = p.find((x) => x.querySelector(".na-files")); const c = p.find((x) => x !== f); return { chat: (c?.querySelector(".cc-view")?.innerText ?? "").trim().length, there: !!f, rows: f?.querySelectorAll("[data-row]").length ?? 0, bones: f?.querySelectorAll(".na-files__skeleton").length ?? 0 };`,
        () => e.click("Files"),
        1500,
      );
      t.ok(seen.at(-1).rows > 1, "no rows");
      t.ok(seen.every((f) => f.chat > 20), `the chat was blank in ${seen.filter((f) => f.chat <= 20).length} of ${seen.length} frames`);
      t.equal(seen.filter((f) => f.bones && f.rows).length, 0, "frames with bones and rows");
      t.ok(await inFiles(e), "the keyboard is not in the pane");
      await e.key("cmd+w");
      await t.until(async () => (await tiles(e)).length === before, "the pane does not close");
    },
  },
  {
    name: "a link to a file in a chat shows it in Files beside the chat; the next one uses the same pane; the web goes to the browser",
    async run(e, t) {
      make(e);
      const w = await chat(e, t);
      const before = (await tiles(e)).length;
      const k = `Links ${Date.now() % 1e6}`;
      await inside(e, `platform.openExternal = (url) => (window.__went ??= []).push(url)`);
      w.say(`${k}: [notes-link](${DIR}/notes.md), [line-link](${DIR}/code.ts:42), [folder-link](./${DIR}/many/), [full-link](${at(e, "windows.txt")}), [web-link](https://example.com/a.md).`);
      await there(e, t, k);
      const opens = (link, end) => press(e, ".cc-say a", link).then(() => t.until(async () => (await has(e, ".na-files__crumbs")) && (await crumbs(e)).endsWith(end), `${link} does not show ${end}`, 8000));
      await opens("notes-link", "notes.md");
      await t.until(async () => (await body(e)).includes("the code"), "the file is empty");
      await there(e, t, k);
      for (const [link, end] of [["line-link", "code.ts"], ["folder-link", "many"], ["full-link", "windows.txt"]]) {
        await opens(link, end);
        t.equal((await tiles(e)).length, before + 1, `panes after ${link}`);
        await sleep(400);
      }
      await press(e, ".cc-say a", "web-link");
      await sleep(300);
      t.equal(await e.js(`return window.__went ?? []`), ["https://example.com/a.md"], "what went to the browser");
      t.ok((await crumbs(e)).endsWith("windows.txt"), "the web link changed Files");
      await e.click(`css=${F} .na-files__crumbs`);
      await e.key("cmd+w");
      await t.until(async () => (await tiles(e)).length === before, "the pane does not close");
      rmSync(at(e), { recursive: true, force: true });
    },
  },
  {
    name: "a folder like Finder's: arrows, letters, Return, back to the row it came from, places kept",
    async run(e, t) {
      await open(e, t);
      await t.until(() => inFiles(e), "no keyboard in the folder");
      await e.key("home");
      const list = await names(e);
      t.equal([await lit(e), list.slice(0, 3)], [list[0], ["a-folder-with-a-long-name", "many", "nothing"]], "the first row, folders first");
      await e.key("arrowdown");
      await t.until(async () => (await lit(e)) === "many", "the arrow does not walk");
      await e.key("enter");
      await t.until(async () => (await names(e)).includes("file-60.txt"), "Return does not open the folder");
      await e.type("file-4");
      await t.until(async () => (await lit(e)) === "file-40.txt", "letters do not find the row");
      const top = () => e.js(`return Math.round(document.querySelector("${F} .na-files__scroll").scrollTop)`);
      const place = await top();
      t.ok(place > 0, "the found row is not on the screen");
      await e.key("enter");
      await t.until(async () => (await crumbs(e)).endsWith("file-40.txt"), "Return does not open the file");
      await e.click("Back to the folder");
      await t.until(async () => (await lit(e)) === "file-40.txt" && (await inFiles(e)), "not back on its row");
      t.ok(Math.abs((await top()) - place) < 30, `the list lost its place: ${place}, then ${await top()}`);
      await e.key("backspace");
      await t.until(async () => (await lit(e)) === "many", "one folder up is not on the folder it came from");
      await enter(e, t, "nothing");
      t.ok((await e.js(`return document.querySelector("${F}").innerText`)).includes("Empty folder"), "an empty folder does not say so");
      await e.click("Up one folder");
      await enter(e, t, "nothing");
      rmSync(at(e, "nothing"), { recursive: true });
      await e.click("Up one folder");
      await t.until(async () => !(await names(e)).includes("nothing"), "a deleted folder is still there");
      await leave(e, t);
    },
  },
  {
    name: "the header is one line, and what a deep path leaves out is behind its button",
    async run(e, t) {
      await open(e, t);
      await e.resize(1000, 650);
      const one = async (what) => {
        const h = await e.js(`const h = document.querySelector("${F} .na-files__head"); const tops = [...h.querySelectorAll("button, .na-files__crumbs")].filter((x) => x.checkVisibility()).map((x) => { const r = x.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }); const r = h.getBoundingClientRect(); return { h: Math.round(r.height), spread: Math.max(...tops) - Math.min(...tops), over: h.scrollWidth - h.clientWidth };`);
        t.ok(h.h <= 48 && h.spread <= 3 && h.over <= 1, `${what}: ${JSON.stringify(h)}`);
        return h.h;
      };
      const high = await one("the folder");
      for (const f of ["a-folder-with-a-long-name", "another-one-inside-it", "and-one-more-below"]) await enter(e, t, f);
      t.equal(await one("a deep folder"), high, "height");
      await show(e, t, "deep.ts");
      t.equal(await one("a deep file"), high, "height");
      await e.click(`css=${F} .na-files__folded`);
      await t.until(() => e.js(`return document.querySelector('[role="menu"]')?.innerText.includes("another-one-inside-it")`), "the folders above are not in the menu");
      await e.key("escape");
      await calm(e, t, "Folders above");
      await e.click(`css=${F} .na-files__folded`);
      await choose(e, t, "a-folder-with-a-long-name");
      await calm(e, t, "Folders above");
      await t.until(async () => (await names(e)).join() === "another-one-inside-it", "the folder above does not open");
      await leave(e, t);
    },
  },
  {
    name: "one folder with a very long name: cut in the header, before the buttons",
    async run(e, t) {
      await open(e, t);
      const long = "a-folder-somebody-gave-a-name-that-never-ends-because-it-says-everything-there-is-to-say-about-it";
      mkdirSync(at(e, long), { recursive: true });
      await t.until(() => has(e, `[data-row="${long}"]`), "the new folder is not in the list", 9000);
      await enter(e, t, long);
      for (const [w, h] of [[1440, 900], [1000, 650], [760, 600]]) {
        await e.resize(w, h);
        await sleep(400);
        const r = await e.js(`const h = document.querySelector("${F} .na-files__head"), c = h.querySelector(".na-files__crumbs").getBoundingClientRect(), b = [...h.querySelectorAll("button")].filter((x) => x.checkVisibility() && !x.closest(".na-files__crumbs")).map((x) => x.getBoundingClientRect()); return { over: b.some((x) => x.left < c.right - 1 && x.right > c.left + 1), out: h.scrollWidth - h.clientWidth, last: Math.round(Math.max(...[...h.querySelectorAll(".na-files__crumbs *")].filter((x) => x.checkVisibility()).map((x) => x.getBoundingClientRect().right)) - c.right) };`);
        t.ok(!r.over && r.out <= 1 && r.last <= 1, `${w}x${h}: ${JSON.stringify(r)}`);
      }
      // A file's name has more beside it: Changes, Edit, More, zoom, close; also in a pane beside the chat.
      writeFileSync(at(e, long, `${long}.tsx`), "export const a = 1;\n");
      await t.until(() => has(e, `[data-row="${long}.tsx"]`), "the new file is not in the list", 9000);
      await sleep(900);
      await show(e, t, `${long}.tsx`);
      for (const w of [760, 1000, 1440]) {
        await e.resize(w, 650);
        await sleep(500);
        const r = await e.js(`const h = document.querySelector("${F} .na-files__head"), c = h.querySelector(".na-files__crumbs").getBoundingClientRect(), end = Math.max(...[...h.querySelectorAll(".na-files__crumbs li")].filter((x) => x.checkVisibility()).map((x) => x.getBoundingClientRect().right)); return { over: [...h.querySelectorAll("button")].filter((x) => x.checkVisibility() && !x.closest(".na-files__crumbs")).some((x) => { const b = x.getBoundingClientRect(); return b.left < end - 1 && b.right > c.left + 1; }), past: Math.round(end - c.right) };`);
        t.ok(!r.over && r.past <= 1, `a long file name at ${w}: ${JSON.stringify(r)}`);
      }
      await e.resize(1440, 900);
      await rest(e, t);
      await sleep(400);
      await leave(e, t);
    },
  },
  {
    name: "search, order, hidden files, the folder put aside: each comes and goes, twice",
    async run(e, t) {
      await open(e, t);
      for (let i = 0; i < 2; i++) {
        await e.key(i ? "cmd+f" : "/");
        await t.until(() => e.js(`return document.activeElement.matches("${F} input")`), "the search has no keyboard");
        await e.type("deep");
        await t.until(async () => (await e.js(`return document.querySelector("${F} .na-files__deeper")?.textContent ?? ""`)).includes("deep.ts"), "nothing found below", 6000);
        await e.key("escape");
        await t.until(async () => (await names(e)).length > 10 && !(await has(e, "input")), "Escape does not end the search");
        t.ok(await inFiles(e), "after the search the keyboard is gone");
      }
      const order = await names(e);
      const pick = async (word) => {
        await e.click("View options");
        await choose(e, t, word);
        await calm(e, t, "View options");
      };
      await pick("Size");
      const sized = (await names(e)).filter((n) => n.includes("."));
      t.ok(["tall.png", "code.ts"].includes(sized[0]) || ["old.txt", "data.bin"].includes(sized[0]), `by size: ${sized}`);
      await pick("Name");
      t.equal(await names(e), order, "by name again");
      await e.click("View options");
      await e.key("escape");
      await calm(e, t, "View options");
      await e.click("View options");
      await e.click("xy=900,870");
      await calm(e, t, "View options");
      await show(e, t, "code.ts");
      for (const [button, wanted] of [["Hide the folder", "aside"], ["Show the folder", "beside"], ["Hide the folder", "aside"], ["Show the folder", "beside"]]) {
        await e.click(button);
        await t.until(() => e.js(`return document.querySelector("${F} .na-files__side").dataset.folder === "${wanted}"`), `${button} does nothing`);
        await sleep(250);
        t.ok((await body(e)).includes("line1"), `${button}: the file is gone`);
      }
      await leave(e, t);
    },
  },
  {
    name: "a file opens whole: no bones and no empty pane on the way, also the next one",
    async run(e, t) {
      await open(e, t);
      const LOOK = `const f = document.querySelector("${F}"); const v = f.querySelector(".na-file__body"); return { on: !!v?.checkVisibility(), words: (v?.innerText ?? "").trim().length + (v?.querySelector("img, iframe") ? 1 : 0), bones: f.querySelectorAll(".na-files__skeleton").length, rows: f.querySelectorAll("[data-row]").length };`;
      for (const name of ["code.ts", "windows.txt", "code.ts"]) {
        const seen = (await t.frames(LOOK, () => e.click(row(name)), 700)).filter((f) => f.on);
        t.ok(seen.length > 3, `${name} does not open`);
        t.ok(seen.filter((f) => !f.words).length <= 3, `${name}: empty in ${seen.filter((f) => !f.words).length} frames`);
        t.equal([seen.filter((f) => f.bones).length, seen.filter((f) => !f.rows).length], [0, 0], `${name}: frames with bones, without the folder`);
      }
      await leave(e, t);
    },
  },
  {
    name: "a file's menus: right click and More, wrap, source, copy the path, send to an agent; Escape, a click beside",
    async run(e, t) {
      await open(e, t);
      for (const way of ["escape", "beside", "copy"]) {
        await e.click(row("code.ts"), { button: "right" });
        await t.until(() => e.js(`return document.querySelector('[role="menu"]')?.innerText.includes("Copy path")`), "no menu by right click");
        if (way === "escape") await e.key("escape");
        else if (way === "beside") await e.click("xy=900,870");
        else await choose(e, t, "Copy path");
        await calm(e, t, "the file's menu");
      }
      await t.until(() => e.js(`return [...document.querySelectorAll(".fg-toast")].some((x) => x.innerText.includes("Path copied"))`), "it does not say that the path was copied");
      await show(e, t, "code.ts");
      const wraps = () => e.js(`return !document.querySelector("${F} .na-file__code--scroll")`);
      const was = await wraps();
      for (let i = 0; i < 2; i++) {
        const now = await wraps();
        await e.click("More for code.ts");
        await choose(e, t, now ? "Don" : "Wrap");
        await calm(e, t, "More");
        await t.until(async () => (await wraps()) !== now, "the lines wrap as before");
      }
      t.equal(await wraps(), was, "after twice");
      await show(e, t, "notes.md");
      t.ok((await body(e)).startsWith("Notes"), "Markdown is not formatted");
      await t.until(() => e.js(`const i = document.querySelector("${F} .na-file__md img"); return i?.complete && i.naturalWidth === 120`), "the picture beside the file does not show");
      await e.click("More for notes.md");
      await choose(e, t, "Show source");
      await t.until(async () => (await body(e)).includes("[the code](code.ts)"), "no source");
      await e.click("More for notes.md");
      await choose(e, t, "Show formatted");
      await calm(e, t, "More");
      await e.click("the code");
      await t.until(async () => (await crumbs(e)).endsWith("code.ts"), "a link to a file beside it does not open it");
      await leave(e, t);
    },
  },
  {
    name: "a file sent to one of four agents: the question goes by Escape and Cancel, a choice puts the path into its message",
    async run(e, t) {
      await go(e, t, "wall");
      const before = (await tiles(e)).length;
      await e.click("Files");
      await t.until(() => has(e, '[data-row="README.md"]'), "no folder", 8000);
      await rest(e, t);
      const asked = () => e.js(`return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((d) => d.innerText.includes("Send to which agent"))`);
      const words = () => e.js(`return [...document.querySelectorAll("${FRONT} .fg-composer__input")].map((x) => x.value).filter(Boolean)`);
      for (const way of ["escape", "Cancel", "Speed up the build"]) {
        await e.click(row("README.md"), { button: "right" });
        await choose(e, t, "Send to");
        await t.until(asked, "it does not ask which agent");
        await sleep(350);
        if (way === "escape") await e.key("escape");
        else await e.click(await e.js(`const r = [...document.querySelectorAll('.fg-dialog button')].find((b) => b.innerText.includes("${way}")).getBoundingClientRect(); return "xy=" + (r.x + r.width / 2) + "," + (r.y + r.height / 2);`));
        await t.until(async () => !(await asked()), "the question stays");
        await calm(e, t, "Send to an agent");
        if (way !== "Speed up the build") t.equal(await words(), [], `messages after ${way}`);
      }
      const now = await t.until(async () => ((await words()).length ? words() : null), "the path is in no message");
      t.ok(now.length === 1 && now[0].trim() === "README.md", `the messages: ${JSON.stringify(now)}`);
      t.ok(!(await e.js(`return document.querySelector("${FRONT}").innerText.includes("No matches")`)), "the path was taken for a command");
      await e.js(`const x = [...document.querySelectorAll("${FRONT} .fg-composer__input")].find((x) => x.value); x.focus(); x.select(); return true;`);
      await e.key("backspace");
      await t.until(async () => !(await words()).length, "the message is not empty again");
// (The keyboard is with the agent now, so its pane is the one in use and shows its buttons.)
      await e.click(`css=${FRONT} .na-files__head`);
      await e.click(`css=${FRONT} .na-pane:has(.na-files) [aria-label^="Close"]`);
      await t.until(async () => (await tiles(e)).length === before, "the pane does not close");
    },
  },
  {
    name: "nothing typed is lost: another file, back, closing the tab, a reload; Keep editing gives the keyboard back",
    async run(e, t) {
      await open(e, t);
      await show(e, t, "code.ts");
      await e.click("Edit");
      await t.until(() => typing(e), "the editor has no keyboard");
      const box = await e.js(`const a = document.querySelector("${F} textarea").getBoundingClientRect(), b = document.querySelector("${F} .na-file__body").getBoundingClientRect(); return Math.round(b.bottom - Math.max(a.bottom, document.querySelector("${F} .na-file__editor").getBoundingClientRect().bottom));`);
      t.ok(box < 40, `the editor ends ${box} px above the pane's end`);
      await e.key("cmd+arrowup");
      await e.type("KEEP ME ");
      const text = () => e.js(`return document.querySelector("${F} textarea")?.value.slice(0, 30) ?? ""`);
      await t.until(async () => (await text()).startsWith("KEEP ME "), "the words do not arrive");
      for (const way of ["button", "escape"]) {
        await e.click("Cancel");
        await t.until(() => asks(e, "Discard"), "Cancel does not ask");
        await sleep(350);
        if (way === "escape") await e.key("escape");
        else await e.click("Keep editing");
        await calm(e, t, "the question");
        await t.until(() => typing(e), `after Keep editing (${way}) the keyboard is not in the text`);
      }
      await e.type("AND ME ");
      await t.until(async () => (await text()).startsWith("KEEP ME AND ME "), "the words do not go where the cursor was");
      await e.click(row("windows.txt"));
      await t.until(async () => (await body(e)).includes("two"), "the other file does not open");
      t.ok((await e.js(`return document.querySelector('${F} [data-row="code.ts"]').innerText`)).includes("Not saved"), "the row does not say that something is not saved");
      await e.click(row("code.ts"));
      await t.until(async () => (await text()).startsWith("KEEP ME AND ME "), "back in the file the words are gone");
      await e.click('css=.na-wsbar__tabs [aria-selected="true"] .na-wsbar__close');
      await t.until(() => e.js(`return [...document.querySelectorAll(".fg-toast")].some((x) => /not saved/i.test(x.innerText))`), "closing the tab says nothing");
      await sleep(500);
      await e.reload();
      await go(e, t, "landing-site");
      await e.key("cmd+t");
      await e.click('css=[role="dialog"] [aria-label="Files"]').catch(() => e.click("Files"));
      await t.until(() => has(e, `[data-row="${DIR}"]`), "no folder", 8000);
      await calm(e, t, "New tab");
      await enter(e, t, DIR);
      await e.click(row("code.ts"));
      await t.until(async () => (await text()).startsWith("KEEP ME AND ME "), "after a reload the words are gone");
      t.equal(readFileSync(at(e, "code.ts"), "utf8"), LINES, "the file on disk, before Save");
      await e.click("Cancel");
      await sleep(350);
      await e.click("Discard");
      await calm(e, t, "the question");
      await t.until(async () => (await body(e)).includes("line1") && !(await body(e)).includes("KEEP ME"), "Discard keeps the words");
      t.ok(await inFiles(e), "after Discard the keyboard is gone");
      await leave(e, t);
    },
  },
  {
    name: "another file opened over words that are not saved: the note names the file they are in, and its Save writes that one",
    async run(e, t) {
      await open(e, t);
      await show(e, t, "code.ts");
      await e.click("Edit");
      await t.until(() => typing(e), "the editor has no keyboard");
      await e.key("cmd+arrowup");
      await e.type("KEPT ");
      await e.click(row("windows.txt"));
      const note = await t.until(() => e.js(`return [...document.querySelectorAll(".fg-toast")].map((x) => x.innerText).find((x) => /not saved/i.test(x))`), "nothing says that something is not saved");
      t.ok(note.includes("code.ts") && !note.includes("windows.txt"), `it says: ${note}`);
      await t.until(async () => (await body(e)).includes("two"), "the other file does not open");
      await sleep(900); // (the note flies in)
      await e.click("Save");
      await t.until(() => readFileSync(at(e, "code.ts"), "utf8").includes("KEPT "), "Save does not write the file");
      t.equal(readFileSync(at(e, "windows.txt"), "utf8"), "one\r\ntwo\r\n", "the file in front");
      await t.until(async () => !(await e.js(`return document.querySelector('${F} [data-row="code.ts"]').innerText`)).includes("Not saved"), "the row still says that it is not saved");
      await leave(e, t);
    },
  },
  {
    name: "Save writes what was typed and its line ends; a file changed meanwhile asks first",
    async run(e, t) {
      await open(e, t);
      await show(e, t, "windows.txt");
      await e.click("Edit");
      await t.until(() => typing(e), "the editor has no keyboard");
      await e.key("cmd+arrowup");
      await e.type("zero ");
      await e.key("cmd+s");
      await t.until(() => readFileSync(at(e, "windows.txt"), "utf8") === "zero one\r\ntwo\r\n", "it is not on disk as typed");
      await t.until(async () => !(await typing(e)) && (await inFiles(e)), "after Save the keyboard is gone");
      for (const way of ["Cancel", "Replace"]) {
        if (!(await has(e, "textarea"))) await e.click("Edit");
        await t.until(() => typing(e), "the editor has no keyboard");
        await e.key("cmd+arrowup");
        await e.type("mine ");
        writeFileSync(at(e, "windows.txt"), `theirs, before ${way}\n`);
        await e.key("cmd+s");
        await t.until(() => asks(e, "Replace"), "a changed file is replaced without a question");
        t.equal(readFileSync(at(e, "windows.txt"), "utf8"), `theirs, before ${way}\n`, "the file while it asks");
        await sleep(350);
        await e.click(way);
        await calm(e, t, "the question");
        if (way === "Cancel") await t.until(() => typing(e), "after Cancel the keyboard is not in the text");
      }
      await t.until(() => readFileSync(at(e, "windows.txt"), "utf8").startsWith("mine mine zero one"), "Replace does not write");
      await show(e, t, "old.txt");
      t.ok((await e.js(`return document.querySelector("${F} .na-file__note")?.innerText ?? ""`)).length > 2, "a file that cannot be edited does not say why");
      await leave(e, t);
    },
  },
  {
    name: "an open file follows the computer: in place, under the editor with a word about it, after Discard, deleted and back",
    async run(e, t) {
      await open(e, t);
      await show(e, t, "code.ts");
      const place = () => e.js(`return document.querySelector("${F} .na-file__body").scrollTop`);
      await e.js(`document.querySelector("${F} .na-file__body").scrollTop = 1600; return 1`);
      const add = (line) => writeFileSync(at(e, "code.ts"), readFileSync(at(e, "code.ts"), "utf8") + `${line}\n`);
      add("// an agent was here");
      await t.until(async () => (await body(e)).includes("an agent was here"), "the new line does not come by itself", 6000);
      t.equal(await place(), 1600, "the place in the file");
      // Writing starts where reading was, and nothing typed yet it is still the file of the computer.
      await e.click("Edit");
      await t.until(() => typing(e), "the editor has no keyboard");
      const scroller = `document.querySelector("${F} .fg-code-editor__vscroll")`;
      t.ok(Math.abs((await e.js(`return ${scroller}.scrollTop`)) - 1600) < 40, "the editor stands somewhere else");
      const typed = () => e.js(`return document.querySelector("${F} textarea").value`);
      add("// and again");
      await t.until(async () => (await typed()).includes("and again"), "an editor with nothing typed keeps the old file", 6000);
      await e.type("mine ");
      add("// a third time");
      const note = () => e.js(`return document.querySelector("${F} .na-file__note")?.innerText ?? ""`);
      await t.until(async () => (await note()).includes("changed on disk"), "nothing says that the file changed", 6000);
      t.ok((await typed()).includes("mine ") && !(await typed()).includes("a third time"), "typed words were replaced");
      await e.click("Cancel");
      await t.until(() => asks(e, "Discard"), "Cancel does not ask");
      await sleep(350);
      await e.click("Discard");
      await t.until(async () => (await body(e)).includes("a third time"), "after Discard the old file stands there");
      t.ok(Math.abs((await place()) - 1600) < 40, "after Discard the file stands somewhere else");
      await calm(e, t, "the question");
      rmSync(at(e, "code.ts"));
      await t.until(async () => (await body(e)).includes("This file is gone"), "a deleted file stands there as if it were there", 9000);
      writeFileSync(at(e, "code.ts"), "export const back = 1;\n");
      await t.until(async () => (await body(e)).includes("back = 1"), "a file that is back does not come", 6000);
      // The folder beside it follows too.
      writeFileSync(at(e, "brand-new.txt"), "x\n");
      await t.until(async () => (await names(e)).includes("brand-new.txt"), "a new file is not in the list", 9000);
      await leave(e, t);
    },
  },
  {
    name: "one long line: the pane scrolls, its bar at the bottom; a wide table fades where it is cut",
    async run(e, t) {
      await open(e, t);
      writeFileSync(at(e, "min.js"), `x = 1;${"call(1, 2);".repeat(3000)}`);
      writeFileSync(at(e, "table.md"), `# T\n\n| ${"calculateMonthlyPriceWithDiscount | ".repeat(6)}\n|${"---|".repeat(6)}\n| ${"a | ".repeat(6)}\n\n| a | b |\n|---|---|\n| 1 | 2 |\n`);
      await t.until(() => has(e, '[data-row="table.md"]'), "the new files are not in the list", 9000);
      // (A new row drops into its place.)
      await sleep(900);
      await show(e, t, "min.js");
      await t.until(() => has(e, ".fv-code"), "no text", 8000);
      const [box, inner] = await e.js(`const b = document.querySelector("${F} .na-file__body"); const c = b.querySelector(".na-file__code"); return [b.scrollWidth > b.clientWidth + 100, c.scrollWidth > c.clientWidth + 100]`);
      t.equal([box, inner], [true, false], "what scrolls sideways (the pane, the code in it)");
      // Many short lines: as wide as the pane, not as wide as the text is high.
      writeFileSync(at(e, "many.log"), "a short line\n".repeat(20000));
      await t.until(() => has(e, '[data-row="many.log"]'), "the log is not in the list", 9000);
      await sleep(900);
      await show(e, t, "many.log");
      await t.until(() => has(e, ".fv-code"), "no text", 8000);
      t.ok((await e.js(`const b = document.querySelector("${F} .na-file__body"); return b.scrollWidth - b.clientWidth`)) <= 1, "short lines can be scrolled sideways");
      await show(e, t, "table.md");
      const cut = () => e.js(`return [...document.querySelectorAll("${F} .fg-md__table")].map((x) => ["--na-cut-start", "--na-cut-end"].map((v) => Math.round(parseFloat(getComputedStyle(x).getPropertyValue(v)))))`);
      await t.until(async () => JSON.stringify(await cut()) === "[[0,32],[0,0]]", `the cut side of a wide table does not fade: ${JSON.stringify(await cut())}`);
      await e.js(`document.querySelector("${F} .fg-md__table").scrollLeft = 9999; return 1`);
      await t.until(async () => JSON.stringify((await cut())[0]) === "[24,0]", "at its end the fade is not on the other side");
      await leave(e, t);
    },
  },
  {
    name: "PDF, sound, film and pictures open; a file that says it is one gets a card; nothing in a file runs",
    async run(e, t) {
      await open(e, t);
      await e.js(`document.title = "clean"; return true;`);
      await show(e, t, "page.pdf");
      const src = await t.until(() => e.js(`const f = document.querySelector("${F} iframe.na-file__pdf"); return f?.src ?? null`), "the PDF does not show");
      t.ok(src.startsWith("blob:"), "the PDF does not come from the app itself");
      await show(e, t, "wrong.pdf");
      t.ok(!(await has(e, "iframe")) && (await has(e, ".fg-empty")), "a page that calls itself a PDF was shown as one");
      for (const [name, tag] of [["tone.wav", "audio"], ["film.mp4", "video"]]) {
        await show(e, t, name);
        await t.until(() => e.js(`const m = document.querySelector("${F} ${tag}"); return m && m.readyState >= 1 && m.duration > 0.2 && !m.error`), `${name} cannot be played`, 6000);
      }
      for (const name of ["wrong.svg", "wrong.html"]) {
        await show(e, t, name);
        await sleep(300);
      }
      t.ok(!(await has(e, "iframe")), "an HTML file was opened as a page");
      t.equal(await e.js("return [document.title, window.__ran ?? null]"), ["clean", null], "what the files could do");
      await show(e, t, "tall.png");
      const high = () => e.js(`const i = document.querySelector("${F} .na-file__image"), b = document.querySelector("${F} .na-file__body"); return [Math.round(i.getBoundingClientRect().height), b.clientHeight, b.scrollHeight]`);
      await t.until(async () => (await high())[0] > 100, "no picture");
      t.ok((await high())[0] <= (await high())[1], `a tall picture does not fit: ${await high()}`);
      await e.click(`css=${F} .na-file__zoom`);
      await t.until(async () => (await high())[0] === 3000, "a press does not show its full size");
      await e.click("xy=900,500");
      await t.until(async () => (await high())[0] <= (await high())[1], "a second press does not fit it again");
      await show(e, t, "data.bin");
      t.ok((await e.js(`return document.querySelector("${F} .fg-empty")?.innerText ?? ""`)).includes("Show in Finder"), "a binary file has no way out");
      await leave(e, t);
    },
  },
];
