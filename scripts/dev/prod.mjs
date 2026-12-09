// The desktop production build (dev.html entry) served with the app's own CSP header, so the
// scenes of shot.mjs run against built code under the policy the Tauri window enforces. A blocked
// script, style, font, worker or image shows up as a console error in the shot.mjs output.
//
//   node scripts/dev/env.mjs up --seed --no-vite --home /tmp/na-prod --port 1463
//   node scripts/dev/prod.mjs --port 1463 &          # same port: the daemon accepts that origin
//   node scripts/dev/shot.mjs pages settings --home /tmp/na-prod --port 1463 --devices desk
//
// This checks the page, not the window: traffic lights, drag region, the HUD window and the
// native window colour need the real Tauri shell.
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ROOT } from "./lib.mjs";

const { values: o } = parseArgs({ options: { port: { type: "string", default: "1463" }, "no-csp": { type: "boolean", default: false } } });
const desktop = join(ROOT, "apps/desktop");
const csp = JSON.parse(readFileSync(join(desktop, "src-tauri/tauri.conf.json"), "utf8")).app.security.csp;
const vite = await import(pathToFileURL(createRequire(join(desktop, "package.json")).resolve("vite")).href);
const dist = join(mkdtempSync("/tmp/na-prod-"), "dist");
await vite.build({ root: desktop, configFile: join(desktop, "vite.config.ts"), logLevel: "error", build: { outDir: dist, emptyOutDir: true, rollupOptions: { input: { dev: join(desktop, "dev.html") } } } });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".wasm": "application/wasm" };
createServer((q, r) => {
  const path = join(dist, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!path.startsWith(dist) || !existsSync(path)) return r.writeHead(404).end();
  const head = { "content-type": TYPES[extname(path)] ?? "application/octet-stream" };
  const body = readFileSync(path);
  if (!o["no-csp"] && extname(path) === ".html") {
    // Like Tauri at build time: inline scripts of the page itself are allowed by their hash.
    const hashes = [...body.toString().matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
    head["content-security-policy"] = csp.replace("script-src 'self'", ["script-src 'self'", ...hashes].join(" "));
  }
  r.writeHead(200, head).end(body);
}).listen(Number(o.port), "127.0.0.1", () => console.log(`serving ${dist} on http://127.0.0.1:${o.port}/dev.html${o["no-csp"] ? "" : " with the app's CSP"}`));
