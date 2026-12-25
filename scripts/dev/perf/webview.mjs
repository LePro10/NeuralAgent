// Starts perf/webview.swift (compiled on first use) and talks to it.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const SOURCE = new URL("./webview.swift", import.meta.url).pathname;
const BINARY = join(tmpdir(), "na-perf-webview");

const MB = { KB: 1 / 1024, MB: 1, GB: 1024 };
/** MB of a process: WebKit's own heap (DOM, styles, scripts) and all of it (its layers included). */
export function memoryOf(pid) {
  const text = execFileSync("footprint", [String(pid)], { encoding: "utf8" });
  const heap = /^\s*([\d.]+) (KB|MB|GB)\s.*WebKit Malloc/m.exec(text);
  const all = /Footprint:\s*([\d.]+)\s*(KB|MB|GB)/.exec(text);
  return { heap: heap ? heap[1] * MB[heap[2]] : 0, all: all ? all[1] * MB[all[2]] : NaN };
}

export async function openWebView(url, init) {
  if (!existsSync(BINARY) || statSync(BINARY).mtimeMs < statSync(SOURCE).mtimeMs) execFileSync("swiftc", ["-O", SOURCE, "-o", BINARY], { stdio: ["ignore", "ignore", "inherit"] });
  const dir = mkdtempSync(join(tmpdir(), "na-perf-"));
  const script = join(dir, "init.js");
  writeFileSync(script, init);
  const child = spawn(BINARY, [url, script], { stdio: ["pipe", "pipe", "ignore"] });
  const asked = [];
  let started;
  const pid = new Promise((ok) => (started = ok));
  createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("pid ")) return started(Number(line.slice(4)));
    if (line.startsWith("= ")) asked.shift()?.ok(line.slice(2));
    else if (line.startsWith("! ")) asked.shift()?.no(new Error(line.slice(2)));
  });
  child.on("exit", () => asked.splice(0).forEach((a) => a.no(new Error("the WebView is gone"))));
  return {
    pid: await pid,
    /** Runs the body of an async function in the page. */
    js: (body) => new Promise((ok, no) => (asked.push({ ok, no }), child.stdin.write(`${body.replace(/\s*\n\s*/g, " ")}\n`))),
    /** Collects the page's garbage, a few times (what one round lets go of frees more). False: it cannot. */
    gc: async () => {
      let can = "0";
      for (let i = 0; i < 4; i++) {
        can = await new Promise((ok, no) => (asked.push({ ok, no }), child.stdin.write("gc\n")));
        await new Promise((r) => setTimeout(r, 250));
      }
      return can === "1";
    },
    close: () => (child.kill(), rmSync(dir, { recursive: true, force: true })),
  };
}
