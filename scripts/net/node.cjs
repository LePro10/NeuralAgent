// The part of the network guard inside Node: guard.mjs loads it into every Node process of a run
// (NODE_OPTIONS), also workers and children with an environment of their own. Only this computer can
// be reached; anything else fails at once and is written down, also when the code hides the error.
"use strict";
const net = require("node:net"), dns = require("node:dns"), dgram = require("node:dgram"), cp = require("node:child_process"), fs = require("node:fs"), path = require("node:path");
const { syncBuiltinESMExports } = require("node:module");
const { promisify } = require("node:util");

const HOLD = JSON.parse(process.env.NA_NET_ENV ?? "[]");
const LOAD = `--require=${JSON.stringify(__filename)}`;

/** Does the name or address mean this computer? Without one Node takes localhost. */
function here(host) {
  const h = String(host ?? "").toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "").replace(/^::ffff:(?=\d+\.)/, "");
  return ["", "localhost", "::1", "::", "0.0.0.0"].includes(h) || h.endsWith(".localhost") || (net.isIPv4(h) && h.startsWith("127."));
}
function refused(what, code = "ENETUNREACH") {
  const at = (new Error().stack ?? "").split("\n").slice(3).filter((l) => !/node:|node_modules|<anonymous>/.test(l)).slice(0, 2).map((l) => l.trim()).join(" < ");
  fs.appendFileSync(process.env.NA_NET_LOG, `${what} (${path.basename(process.argv[1] ?? "node")}${at ? `, ${at}` : ""})\n`);
  return Object.assign(new Error(`Network guard: ${what}`), { code });
}

function guardSockets() {
  // net, tls, http, http2, fetch and WebSocket all go through this one door.
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...a) {
    const [first, second] = Array.isArray(a[0]) ? a[0] : a;
    const o = first && typeof first === "object" ? first : typeof first === "string" && !/^\d+$/.test(first) ? { path: first } : { port: first, host: typeof second === "string" ? second : undefined };
    if (o.path || here(o.host)) return connect.apply(this, a);
    const e = refused(`connection to ${o.host}:${o.port}`);
    process.nextTick(() => this.destroy(e));
    return this;
  };
  const { send, connect: bind } = dgram.Socket.prototype;
  const fail = (socket, cb, e) => process.nextTick(() => (cb ? cb(e) : socket.emit("error", e)));
  dgram.Socket.prototype.send = function (...a) {
    // send(message, [offset, length,] port, address, cb): the address is the last text after the message.
    const host = a.slice(1).filter((x) => typeof x === "string").at(-1);
    return here(host) ? send.apply(this, a) : fail(this, a.find((x) => typeof x === "function"), refused(`packet to ${host}`));
  };
  dgram.Socket.prototype.connect = function (port, host, cb) {
    return typeof host !== "string" || here(host) ? bind.call(this, port, host, cb) : fail(this, cb, refused(`packet to ${host}:${port}`));
  };
}

function guardNames() {
  const wrap = (target, promises) => {
    for (const n of Object.getOwnPropertyNames(target)) {
      const real = target[n];
      if (!/^(lookup|lookupService|reverse|resolve\w*)$/.test(n) || typeof real !== "function") continue;
      target[n] = function (name, ...rest) {
        // Looking up an address, or this computer, asks nobody.
        if (n.startsWith("lookup") && (here(name) || (n === "lookup" && net.isIP(String(name))))) return real.call(this, name, ...rest);
        const e = refused(`name ${name}`, "ENOTFOUND");
        if (promises) return Promise.reject(e);
        process.nextTick(rest.at(-1), e);
      };
      // `promisify(dns.lookup)` gives an object with address and family.
      if (!promises && n.startsWith("lookup")) target[n][promisify.custom] = (...x) => dns.promises[n](...x);
    }
  };
  wrap(dns, false);
  wrap(dns.promises, true);
  wrap(dns.Resolver.prototype, false);
  wrap(dns.promises.Resolver.prototype, true);
}

/** Children with an environment of their own get the guard all the same; what a test sets itself stays. */
function guardChildren() {
  const add = (env) => {
    const out = { ...env };
    for (const k of HOLD) if (out[k] === undefined && process.env[k] !== undefined) out[k] = process.env[k];
    if (!out.NODE_OPTIONS.includes(__filename)) out.NODE_OPTIONS += ` ${LOAD}`;
    return out;
  };
  const spawn = cp.ChildProcess.prototype.spawn;
  cp.ChildProcess.prototype.spawn = function (o) {
    if (o.envPairs) o.envPairs = Object.entries(add(Object.fromEntries(o.envPairs.map((x) => [x.slice(0, x.indexOf("=", 1)), x.slice(x.indexOf("=", 1) + 1)])))).map(([k, v]) => `${k}=${v}`);
    // A browser does not read the proxy everywhere from the environment, and resolves names itself. Chrome
    // asks Google for its own accounts at every start: that goes nowhere, but a page's visit there counts.
    if (/chrom|headless_shell|msedge/i.test(path.basename(String(o.file ?? ""))) && Array.isArray(o.args))
      o.args.splice(1, 0, `--proxy-server=${process.env.NA_NET_PROXY}`, "--gaia-url=http://127.0.0.1:9", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp");
    return spawn.call(this, o);
  };
  for (const n of ["spawnSync", "execFileSync", "execSync"]) {
    const real = cp[n];
    cp[n] = function (...a) {
      const i = a.findIndex((x, j) => j > 0 && x && typeof x === "object" && !Array.isArray(x));
      if (i > 0 && a[i].env) a[i] = { ...a[i], env: add(a[i].env) };
      return real.apply(this, a);
    };
  }
}

const ON = Symbol.for("neuralagent.net-guard");
if (!globalThis[ON]) {
  globalThis[ON] = true;
  guardSockets();
  guardNames();
  guardChildren();
  syncBuiltinESMExports(); // also for `import { lookup } from "node:dns"`
}
