#!/usr/bin/env node
// Click tests of the phone app: the web remote in WebKit (iPhone) and Chromium (Android), by finger, against a
// local relay, a test daemon and stand-in agents. Every fault that was found there once stays found.
//
//   pnpm --filter @neuralagent/web build              # or --build: only the remote, into /tmp/na-phone-dist
//   cargo build -p na-daemon && cargo build -p na-relay --features test-login
//   node scripts/dev/phone-check.mjs [--only "text|text"] [--engine webkit,chromium] [--size 393x852]
//                                    [--scheme dark] [--build] [--keep] [--port 8117]
//   node scripts/dev/phone-check.mjs up | down        # leave relay, daemon and stage running between runs
//   node scripts/dev/phone-check.mjs shots <dir>      # every surface as a picture
//
// The cases are in phone/checks.mjs, `{ name, size?, out?, allow?, run: async (p, t) => {} }`; `p` is the phone (phone/device.mjs),
// `t` has ok(), equal(), until(). A case starts on the Agents list and puts back what it changed. Exit code 1 when one
// fails; pictures of failures: /tmp/na-phone-failed/.
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { parseArgs } from "node:util";
import { launchBrowser, sleep } from "./lib.mjs";
import { cases } from "./phone/checks.mjs";
import { Phone } from "./phone/device.mjs";
import { buildRemote, down, HOME, up } from "./phone/env.mjs";
import { shots } from "./phone/shots.mjs";

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    only: { type: "string" },
    engine: { type: "string", default: "webkit,chromium" },
    size: { type: "string", default: "393x852" },
    scheme: { type: "string", default: "dark" },
    build: { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    port: { type: "string", default: "8117" },
  },
});
const [cmd, dir] = positionals;
if (cmd === "down") {
  await down();
  process.exit(0);
}
if (o.build) await buildRemote();
const was = existsSync(`${HOME}/phone-env.json`);
const env = await up(Number(o.port));
if (cmd === "up") {
  console.log(`running: ${env.relay}/app/ (test sign-in ${env.email}); \`phone-check.mjs down\` stops it`);
  process.exit(0);
}

const failed = "/tmp/na-phone-failed";
rmSync(failed, { recursive: true, force: true });
mkdirSync(failed, { recursive: true });

const t = {
  ok(value, message) {
    if (!value) throw new Error(message);
  },
  equal(got, want, message) {
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${message}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  },
  /** Waits until `fn` gives something true, and returns it. */
  async until(fn, message, ms = 8000) {
    for (const end = Date.now() + ms; ; await sleep(60)) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`${message} (waited ${ms} ms)`);
    }
  },
};

const size = (s) => {
  const [width, height] = s.split("x").map(Number);
  return { width, height };
};
let bad = 0;
let count = 0;
try {
  for (const engine of o.engine.split(",")) {
    const browser = await launchBrowser(engine, ["--force-device-scale-factor=2"]);
    try {
      if (cmd === "shots") {
        for (const s of o.size.split(",")) for (const scheme of o.scheme.split(",")) await shots(await Phone.open(browser, env, { size: size(s), scheme }), dir ?? "/tmp/na-phone-shots", `${engine}-${s}-${scheme}`);
        continue;
      }
      let phone;
      for (const c of cases) {
        if (c.engine && c.engine !== engine) continue;
        if (o.only && !o.only.toLowerCase().split("|").some((x) => c.name.toLowerCase().includes(x))) continue;
        count++;
        const t0 = Date.now();
        try {
          // (`out`: a phone nobody has signed in on yet, for this case alone.)
          if (c.out) {
            await phone?.close();
            phone = await Phone.open(browser, env, { size: size(c.size ?? o.size), scheme: o.scheme, signIn: false });
          } else {
            phone ??= await Phone.open(browser, env, { size: size(o.size), scheme: o.scheme });
            await phone.resize(size(c.size ?? o.size));
            await phone.home();
          }
          const before = phone.errors.length;
          await c.run(phone, t);
          const errors = phone.errors.slice(before).filter((e) => !(c.allow && c.allow.test(e)));
          t.ok(!errors.length, `errors in the page: ${errors.join(" | ").slice(0, 300)}`);
          console.log(`ok    ${engine}: ${c.name} (${Date.now() - t0} ms)`);
          if (c.out) phone = void (await phone.close());
        } catch (x) {
          bad++;
          const picture = `${failed}/${engine}-${c.name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.png`;
          await phone?.page.screenshot({ path: picture }).catch(() => {});
          console.log(`FAIL  ${engine}: ${c.name}\n      ${x.message.split("\n").slice(0, 3).join("\n      ")}\n      ${picture}`);
          // The next one starts on a phone that knows nothing of this.
          await phone?.close().catch(() => {});
          phone = undefined;
          await env.reset();
        }
      }
      await phone?.close();
    } finally {
      await browser.close();
    }
  }
} finally {
  env.close();
  if (!o.keep && !was) await down();
}
if (cmd !== "shots") console.log(`${count - bad} of ${count} hold`);
process.exit(bad || (!count && cmd !== "shots") ? 1 : 0);
