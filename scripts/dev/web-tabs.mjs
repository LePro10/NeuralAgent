// Two tabs of one browser stay signed in: the web remote (/app) and the admin area against a local relay
// (test sign-in). The relay restarts (which makes every tab renew its sign-in), the browser pairs again and
// again, somebody uses a copied token. Red when a tab is signed out that should not be, when pairing fills
// the device list, or when the copy goes unnoticed. In headless WebKit the page hangs after the test sign-in.
//
//   pnpm --filter @neuralagent/web build && cargo build -p na-relay --features test-login
//   node scripts/dev/web-tabs.mjs [--relay-port 8092] [--out dir] [--dist dir]
//                                 [--engine chromium|webkit|firefox]   (NA_RELAY_BIN: another relay)
//
// Part of `pnpm check:ui`. No daemon: the computer is a device that only exists at the relay.
import "../net/self.mjs";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { ROOT, cleanEnv, httpUp, launchBrowser, openPage, relayBin, sleep } from "./lib.mjs";

const { values: o } = parseArgs({
  options: {
    "relay-port": { type: "string", default: "8092" },
    out: { type: "string", default: join(ROOT, "research-local/shots/tabs") },
    engine: { type: "string", default: "chromium" },
    dist: { type: "string", default: join(ROOT, "apps/web/dist") },
  },
});
const RELAY = `http://127.0.0.1:${o["relay-port"]}`;
const MAIL = "owner@example.com";
const out = resolve(o.out);
if (!existsSync(join(o.dist, "app/index.html"))) throw new Error("no web build: pnpm --filter @neuralagent/web build");
if (await httpUp(`${RELAY}/api/health`)) throw new Error(`something already runs on ${RELAY}: choose another --relay-port`);
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync("/tmp/na-web-tabs-");

let relay;
async function startRelay() {
  const env = { NA_RELAY_BIND: RELAY.slice(7), PUBLIC_URL: RELAY, NA_RELAY_DB: join(tmp, "relay.db"), NA_RELAY_TEST_LOGIN: "1", ADMIN_EMAILS: MAIL, NA_RELAY_WEB: resolve(o.dist) };
  relay = spawn(relayBin(), [], { env: cleanEnv(env), stdio: ["ignore", "ignore", openSync(join(tmp, "relay.log"), "a")] });
  for (let i = 0; i < 100 && !(await httpUp(`${RELAY}/api/health`)); i++) await sleep(100);
}
async function restartRelay() {
  const gone = new Promise((r) => relay.once("exit", r));
  relay.kill("SIGTERM");
  await gone;
  await startRelay();
}
process.on("exit", () => relay?.kill("SIGKILL"));

let failed = 0;
const check = (ok, what) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok " : "ERR"} ${what}`);
};

// ── the computer, at the relay only ──
/** Another address than the browser's: the relay limits sign-in requests per address. */
const ELSEWHERE = { "x-real-ip": "192.0.2.7" };
const b64u = (b) => Buffer.from(b).toString("base64url");
const hostKey = randomBytes(32);
const fp = createHash("sha256").update(hostKey).digest("hex").slice(0, 32);
let hostTokens;
const post = async (path, body, bearer) => {
  const r = await fetch(RELAY + path, { method: "POST", headers: { "content-type": "application/json", ...ELSEWHERE, ...(bearer && { authorization: `Bearer ${bearer}` }) }, body: JSON.stringify(body ?? {}) });
  return { ...(await r.json().catch(() => ({}))), http: r.status };
};
async function signInHost() {
  const verifier = b64u(randomBytes(32));
  const redirect_uri = "http://127.0.0.1:4999/auth/callback";
  const q = new URLSearchParams({ redirect_uri, state: "s", code_challenge: b64u(createHash("sha256").update(verifier).digest()), email: MAIL });
  const r = await fetch(`${RELAY}/auth/test/start?${q}`, { redirect: "manual", headers: ELSEWHERE });
  const code = new URL(r.headers.get("location")).searchParams.get("code");
  hostTokens = await post("/api/auth/exchange", { code, verifier, redirect_uri, device: { name: "Test Mac", platform: "macos", kind: "host", pubkey: b64u(hostKey) } });
}
const renewHost = async () => (hostTokens = await post("/api/auth/refresh", { refresh: hostTokens.refresh }));
/** Browsers and phones the account has, without the admin area's own entry. */
const clients = async () => {
  const r = await fetch(`${RELAY}/api/devices`, { headers: { authorization: `Bearer ${hostTokens.access}` } });
  return (await r.json()).devices.filter((d) => d.kind === "client" && !d.name.startsWith("Admin"));
};

// ── the tabs ──
const SIGN_IN = "#test-email";
const errors = [];
let browser;
let ctx;
const tabs = [];
/** How often the relay said "ready" to a tab, and what it had said when the tab was last looked at. */
const ready = new Map();
const watch = (p) => {
  ready.set(p, { n: 0, seen: 0 });
  p.setDefaultTimeout(20_000);
  p.on("websocket", (ws) => ws.on("framereceived", (f) => String(f.payload).startsWith('{"device"') && JSON.parse(f.payload).t === "ready" && ready.get(p).n++));
  return p;
};
const open = async (path) => {
  const p = watch(await ctx.newPage());
  p.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await p.goto(RELAY + path);
  return p;
};
/** Only one tab is looked at at a time; headless pages all think they are. */
async function look(p) {
  for (const t of [...tabs.filter((t) => t !== p), p]) {
    await t.evaluate((v) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
      document.dispatchEvent(new Event("visibilitychange"));
    }, t === p ? "visible" : "hidden");
  }
}
/** The tab connected as a signed-in device since the last call (or, `ok` false, shows the sign-in). */
async function connected(p, what, ok = true) {
  const r = ready.get(p);
  const out = () => p.locator(SIGN_IN).count();
  for (const end = Date.now() + 20_000; r.n === r.seen && !(await out()) && Date.now() < end; ) await sleep(50);
  await sleep(300); // and stays so
  const s = (await out()) ? "signed out" : r.n > r.seen ? "connected" : "not connected";
  r.seen = r.n;
  check(s === (ok ? "connected" : "signed out"), `${what}: ${s}`);
}
const shot = (p, name) => p.screenshot({ path: join(out, `${name}.png`) });

try {
  await startRelay();
  await signInHost();
  browser = await launchBrowser(o.engine);
  const first = await openPage(browser, "laptop", { errors });
  ctx = first.ctx;
  const a = watch(first.p);
  await a.goto(`${RELAY}/app/`);
  await a.fill(SIGN_IN, MAIL);
  await a.getByRole("button", { name: "Test sign-in" }).click();
  await a.waitForSelector("text=Your computers");
  await connected(a, "first tab, signed in");
  const b = await open("/app/");
  await connected(b, "second tab, just opened");
  tabs.push(a, b);
  await look(b); // the first one is in the background now

  for (let i = 1; i <= 3; i++) {
    // The relay forgets the short-lived tokens: each tab has to renew, one after the other or both at once.
    for (const p of tabs) ready.get(p).seen = ready.get(p).n;
    await restartRelay();
    await renewHost();
    await look(a);
    await connected(a, `relay restart ${i}, first tab`);
    await look(b);
    await connected(b, `relay restart ${i}, second tab`);
  }
  await shot(a, "1-first-tab");
  await shot(b, "2-second-tab");

  const before = (await clients()).map((d) => d.id);
  for (let i = 1; i <= 4; i++) {
    const { code } = await post("/api/pair", {}, hostTokens.access);
    const p = await open(`/app/pair#c=${code}&h=${hostTokens.device_id}&f=${fp}`);
    await p.getByRole("button", { name: "Connect" }).waitFor();
    await connected(p, `third tab ${i}, before pairing`);
    await p.getByRole("button", { name: "Connect" }).click();
    await connected(p, `third tab ${i}, paired again`);
    if (i === 4) await shot(p, "3-paired-again");
    await p.close();
  }
  const after = (await clients()).map((d) => d.id);
  check(after.length === 1 && after[0] === before[0], `still the one device after pairing 4 times (${before.length} before, ${after.length} after)`);
  await look(a);
  await connected(a, "first tab after pairing");
  await look(b);
  await connected(b, "second tab after pairing");
  await shot(a, "4-first-tab-after-pairing");

  // The admin area: two tabs, opened at once, again and again.
  const admin = await open("/admin/");
  await admin.waitForSelector("input[type=email]");
  await admin.fill("input[type=email]", MAIL);
  await admin.keyboard.press("Enter");
  await admin.waitForSelector("text=Overview");
  for (let i = 0; i < 3; i++) {
    const two = await Promise.all([open("/admin/"), open("/admin/")]);
    const seen = await Promise.all(two.map((p) => p.waitForSelector("text=Overview", { timeout: 10_000 }).then(() => true, () => false)));
    check(seen.every(Boolean), `two admin tabs opened at once, round ${i + 1}`);
    await Promise.all(two.map((p) => p.close()));
  }

  // Somebody copied the token and uses it: when the browser comes with the same one, the sign-in ends
  // for both.
  const { refresh } = await a.evaluate(() => JSON.parse(localStorage.getItem("na-remote:account")));
  const thief = await post("/api/auth/refresh", { refresh });
  check(thief.http === 200, "a copied token works once");
  await restartRelay();
  await renewHost();
  await look(a);
  await connected(a, "then the first tab", false);
  await look(b);
  await connected(b, "the second tab", false);
  check((await post("/api/auth/refresh", { refresh: thief.refresh })).http === 401, "and the thief are signed out");
  check((await clients()).length === 0, "the device is off the list");
  await shot(a, "5-signed-out");
  for (const e of errors.filter((e) => !e.startsWith("console:"))) check(false, e);
} catch (e) {
  check(false, e.message.split("\n")[0]);
  for (const [i, t] of tabs.entries()) await shot(t, `error-${i}`).catch(() => {});
} finally {
  await browser?.close();
  relay?.kill("SIGTERM");
  rmSync(tmp, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : "two tabs: all good");
process.exit(failed ? 1 : 0);
