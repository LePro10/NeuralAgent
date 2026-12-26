import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { defineConfig, type Plugin } from "vite";
import { CHANGELOG, readChangelog } from "../../scripts/changelog.mjs";
import { prerender } from "./prerender";
import { launchFrame } from "../../packages/app/src/lib/launchFrame";

// One version for everything: the Cargo workspace's (scripts/set-version.mjs).
const version = readFileSync(new URL("../../Cargo.toml", import.meta.url), "utf8").match(/\[workspace\.package\][^[]*?\nversion = "([^"]+)"/)![1]!;
// Changes with every build: the web remote compares it with the relay's /version.json and offers a reload.
const build = `${version}+${Date.now().toString(36)}`;

/**
 * Release data for the pages and clients:
 * - `/version.json` {version, build, built}: the deployed web build (polled by the web remote and the Android shell).
 * - `/changelog.json` {versions}: CHANGELOG.md parsed (the desktop update dialog fetches it from the relay).
 * - `virtual:changelog`: the same data bundled into the /changelog page.
 */
function releaseData(): Plugin {
  return {
    name: "na-release-data",
    resolveId: (id) => (id === "virtual:changelog" ? "\0virtual:changelog" : null),
    load(id) {
      if (id !== "\0virtual:changelog") return null;
      this.addWatchFile(CHANGELOG);
      return `export default ${JSON.stringify(readChangelog())};`;
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version, build, built: new Date().toISOString() }) });
      this.emitFile({ type: "asset", fileName: "changelog.json", source: JSON.stringify({ versions: readChangelog() }) });
    },
  };
}

/** `x.js.br` and `x.js.gz` next to every text file of the build: the relay sends those (na-relay web.rs). */
function packed(): Plugin {
  let out = "";
  return {
    name: "na-packed",
    apply: "build",
    configResolved: (c) => void (out = resolve(c.root, c.build.outDir)),
    closeBundle: {
      order: "post",
      sequential: true,
      async handler() {
        for (const f of await readdir(out, { recursive: true })) {
          if (!/\.(js|css|html|json|svg|txt|webmanifest|xml)$/.test(f)) continue;
          const path = join(out, f);
          const raw = await readFile(path);
          if (raw.length < 1024) continue;
          await writeFile(`${path}.br`, brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }));
          await writeFile(`${path}.gz`, gzipSync(raw, { level: 9 }));
        }
      },
    },
  };
}

// Multi-page build. The relay serves dist/ as-is: `/`, `/admin/*`, `/app/*`, `/imprint`, … (see na-relay web.rs).
export default defineConfig({
  base: "/",
  plugins: [prerender(releaseData()), react(), tailwindcss(), releaseData(), launchFrame(), packed()],
  define: { __NA_WEB__: JSON.stringify({ version, build }) },
  // `pnpm dev` talks to a local relay for the API and the OAuth redirects.
  server: {
    port: 5180,
    proxy: { "/api": "http://localhost:8080", "/auth": "http://localhost:8080" },
  },
  build: {
    target: "safari16",
    chunkSizeWarningLimit: 1500,
    // Audio worklets must stay real files: inlined as data: URLs, the CSP (script-src 'self') blocks them.
    // The place (site/place.ts) is the same few pictures in every slab of glass on every page: one file each, not many copies in the HTML.
    assetsInlineLimit: (file: string) => (file.endsWith("worklet.js") || /\/hour-[^/]+\.webp$/.test(file) ? false : undefined),
    rollupOptions: {
      input: {
        main: "index.html",
        admin: "admin/index.html",
        app: "app/index.html",
        notFound: "404.html",
        imprint: "imprint/index.html",
        privacy: "privacy/index.html",
        terms: "terms/index.html",
        download: "download/index.html",
        changelog: "changelog/index.html",
        features: "features/index.html",
        security: "security/index.html",
        demo: "demo/index.html",
      },
    },
  },
});
