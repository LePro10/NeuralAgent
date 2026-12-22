// What a public repo must not carry, and must not promise (part of `pnpm check:docs`, runs in CI):
//   - private things: addresses in private networks, `root@<host>`, mail addresses of people,
//   - shelved features (packages/app/src/lib/archive.ts) in the README and on the website,
//   - a pull request job in a workflow that would not run forks on a hosted runner.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const errors = [];

// ---- private things ------------------------------------------------------------------------
const TEXT = /\.(md|mjs|mts|ts|tsx|js|json|rs|toml|ya?ml|sh|html|css|java|gradle|xml|service|timer|txt)$|(^|\/)Dockerfile$/;
// Tests, demo data and placeholders make addresses up; they use reserved names (example.com) or say so here.
const ADDRESS_OK = /example\.(com|org)$|\.(invalid|test)$|^agent@neuralhub\.dev$|^noreply@|^git@|^me@|^owner@e2e/i;
const MAIL = /[\w.+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|dev|ch|de|io|me|eu|test|invalid)\b/gi;
const PRIVATE_IP = /\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}(?:\.\d{1,3})?\b/g;
// Made-up private addresses in tests and in the hint of the SSH field.
const IP_OK = new Set(["10.0.0.2", "10.0.2.2", "192.168.1.2", "192.168.1.10", "192.168.1.20"]);

export function privateThings(text) {
  const out = [];
  for (const m of text.matchAll(PRIVATE_IP)) if (m[0].split(".").length === 4 && !IP_OK.has(m[0])) out.push(`private address ${m[0]}`);
  for (const m of text.matchAll(/\broot@[\w.-]+/g)) if (m[0] !== "root@server.com") out.push(`login ${m[0]}`);
  for (const m of text.matchAll(MAIL)) if (!ADDRESS_OK.test(m[0]) && !m[0].startsWith("root@")) out.push(`mail address ${m[0]}`);
  return out;
}

// ---- shelved features ----------------------------------------------------------------------
export function shelvedNames(text) {
  const out = [];
  for (const m of text.matchAll(/\b(Hey Neural|Autopilot|Neural)\b(?! sign-in)/g)) out.push(`shelved feature "${m[1]}"`);
  return out;
}
/** Comments may explain what is shelved; what people read may not name it. */
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/<!--[\s\S]*?-->/g, "");

// ---- workflows -----------------------------------------------------------------------------
export function forkJobs(yaml) {
  if (!/^\s*pull_request(_target)?:/m.test(yaml)) return [];
  return [...yaml.matchAll(/^\s*runs-on:(.*)$/gm)]
    .map((m) => m[1].trim())
    .filter((r) => r.includes("self-hosted") && !r.includes("github.event.pull_request.head.repo.full_name != github.repository"))
    .map((r) => `a pull request job that does not send forks to a hosted runner: ${r}`);
}

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const add = (f, found) => found.forEach((x) => errors.push(`${f}: ${x}`));
for (const f of files) {
  if (!TEXT.test(f) || /lock\.(yaml|json)$/.test(f)) continue;
  let text;
  try {
    text = read(f);
  } catch {
    continue; // deleted, not committed yet
  }
  add(f, privateThings(text));
  if (f === "README.md" || (f.startsWith("apps/web/src/site/") && !/\.test\.|changelog/i.test(f))) add(f, shelvedNames(noComments(text)));
}
for (const f of readdirSync(join(ROOT, ".github/workflows"))) add(`.github/workflows/${f}`, forkJobs(read(`.github/workflows/${f}`)));

if (errors.length) {
  console.error(`check-public: ${errors.length} problem(s)`);
  for (const e of [...new Set(errors)]) console.error(`  ${e}`);
  process.exit(1);
}
console.log("check-public: nothing private, nothing shelved, forks on hosted runners");
