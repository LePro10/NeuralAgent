// A PDF of a project whose link leads to a page that wants the whole window: the file has to come back, and the
// app has to stay. WebKit, with the script the desktop app puts into every frame. Same stage as check.mjs:
//   node scripts/dev/ask/pdf.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import { join } from "node:path";
import { ROOT } from "../lib.mjs";
import * as k from "./kit.mjs";

k.alone();
const S = await k.stage();
const web = http
  .createServer((q, r) => {
    // (A picture that never comes: the page is never "loaded".)
    if (q.url === "/never.png") return;
    r.setHeader("content-type", "text/html");
    r.end(q.url === "/page" ? `<body style="height:100vh" onclick="top.location='/away'">page<img src="/never.png"></body>` : "away");
  })
  .listen(0, "127.0.0.1");
await new Promise((r) => web.once("listening", r));
const link = `http://127.0.0.1:${web.address().port}/page`;

const c = await k.connect(k.HOME, { subscribe: true });
const id = S.one.id;
const dir = c.state().workspaces.find((w) => w.id === id).path;
mkdirSync(dir, { recursive: true });
const file = join(dir, "link.pdf");
writeFileSync(
  file,
  `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Annots[4 0 R]>>endobj
4 0 obj<</Type/Annot/Subtype/Link/Rect[0 0 600 800]/Border[0 0 0]/A<</S/URI/URI(${link})>>>>endobj
trailer<</Root 1 0 R>>`,
);
const before = c.state().layouts[id];
const tab = { id: "pdf", title: "pdf", focused: "f", root: { type: "pane", id: "f", content: { kind: "files", path: dir, file } } };
await c.req("layout_set", { workspace_id: id, layout: { active_tab: "pdf", tabs: [tab] } });
let ok = false;
try {
  const speaks = readFileSync(join(ROOT, "apps/desktop/src-tauri/src/preview.js"), "utf8");
  const { b, p, url } = await k.openApp({ engine: "webkit", ws: id, before: (p) => p.addInitScript(speaks) });
  const press = async () => {
    const r = await p.locator("iframe.na-file__pdf").boundingBox();
    await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    await k.sleep(1500);
  };
  await k.sleep(1500);
  await press();
  const frames = p.frames().slice(1).map((f) => f.url());
  const offered = await p.getByText("This file leads to").count();
  await press().catch(() => {});
  const stayed = p.url().split("#")[0] === url.split("#")[0];
  ok = stayed && offered > 0 && frames.every((f) => f.startsWith("blob:"));
  console.log(ok ? "ok   a link in a PDF does not take the app away" : `FAIL ${JSON.stringify({ stayed, offered, frames })}`);
  await b.close();
} finally {
  await c.req("layout_set", { workspace_id: id, layout: before });
  c.close();
  web.close();
}
process.exit(ok ? 0 : 1);
