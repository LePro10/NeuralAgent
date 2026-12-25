// The desktop UI built once into a folder, for tools that serve it themselves (perf.mjs, chat-scroll.mjs).
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "../lib.mjs";

export async function buildUi(dir, minify = true) {
  const desktop = join(ROOT, "apps/desktop");
  const vite = await import(pathToFileURL(createRequire(join(desktop, "package.json")).resolve("vite")).href);
  await vite.build({ root: desktop, configFile: join(desktop, "vite.config.ts"), logLevel: "error", build: { minify, outDir: dir, emptyOutDir: true, rollupOptions: { input: { dev: join(desktop, "dev.html") } } } });
  return dir;
}
