// Run: node --experimental-strip-types --test apps/web/src/site/content/static.test.ts
// Guards the static heads of the pages, and the internal links of the marketing pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { INDEX, synced } from "./sync-static.ts";
import { FAQ, plain } from "./faq.ts";

const SITE = fileURLToPath(new URL("..", import.meta.url));
const html = readFileSync(INDEX, "utf8");
const start = readFileSync(fileURLToPath(new URL("../../../index.html", import.meta.url)), "utf8");

test("the FAQPage data of /features/ matches faq.ts (run sync-static.ts to fix)", () => {
  assert.equal(html, synced(html));
});

test("FAQPage JSON-LD lists every FAQ entry with plain text answers", () => {
  const m = /<script type="application\/ld\+json">\s*(\{"@context":"https:\/\/schema\.org","@type":"FAQPage".*?\})\s*<\/script>/s.exec(html);
  assert.ok(m, "static FAQPage block missing");
  const ld = JSON.parse(m[1]);
  assert.equal(ld.mainEntity.length, FAQ.length);
  ld.mainEntity.forEach((q: { name: string; acceptedAnswer: { text: string } }, i: number) => {
    assert.equal(q.name, FAQ[i]!.q);
    assert.equal(q.acceptedAnswer.text, plain(FAQ[i]!.a));
    assert.ok(!/[`[\]]/.test(q.acceptedAnswer.text), "markup left in answer " + i);
  });
});

test("SoftwareApplication JSON-LD says what it costs and where to get it", () => {
  const blocks = [...start.matchAll(/<script type="application\/ld\+json">\s*(\{.*?\})\s*<\/script>/gs)].map((m) => JSON.parse(m[1]!));
  const app = blocks.find((b) => b["@type"] === "SoftwareApplication");
  assert.ok(app, "SoftwareApplication missing");
  assert.equal(app.offers.price, "0");
  assert.match(app.downloadUrl, /^https:\/\/agent\.neuralhub\.dev\/download\/$/);
  assert.match(app.operatingSystem, /iOS/);
});

/** The public pages: file, and the page name prerender.ts puts in (site/render.tsx). */
const PAGES = ["index.html", "404.html", ...["features", "security", "download", "changelog", "imprint", "privacy", "terms"].map((p) => `${p}/index.html`)];

test("every public page is put into its HTML, says what it is, and needs nothing of the app", () => {
  for (const p of PAGES) {
    const page = readFileSync(fileURLToPath(new URL(`../../../${p}`, import.meta.url)), "utf8");
    assert.match(page, /<div id="root"><!--page:[a-z]+--><\/div>/, p);
    assert.match(page, /<title>[^<]+<\/title>/, p);
    assert.match(page, /<meta name="description" content="[^"]{20,}/, p);
    assert.match(page, /href="\/src\/site\/site\.css"/, p);
    assert.ok(!/[\u2013\u2014]/.test(page), `${p}: a dash`);
  }
});

/** Every file under site/ and the landing/brand entry files. */
function files(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = dir + "/" + n;
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(tsx?|css)$/.test(n) && !/\.test\./.test(n)) out.push(p);
  }
  return out;
}

test("internal page links use the trailing-slash form (the relay answers the bare form with a 307)", () => {
  const bad: string[] = [];
  for (const f of files(SITE)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/["'`](\/(?:download|changelog|imprint|privacy|terms|demo|app|session))(["'`#?])/g)) bad.push(`${f.replace(SITE, "site/")}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});
