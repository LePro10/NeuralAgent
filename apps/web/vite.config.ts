import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { CHANGELOG, readChangelog } from "../../scripts/changelog.mjs";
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

/**
 * The public pages get their own copy of the kit. `fluid-goo` is one module, so with one graph for all entries every page would
 * load whatever the app uses of it (790 kB of script on the landing). A second module id is shaken on its own: the pages load
 * only the pieces they render. (The app and the admin keep the plain one; no page ever holds both.)
 */
function kitForPages(): Plugin {
  const page = /\/src\/(site\/|(?:landing|features|security|download|changelog|legal|notfound)\.tsx|demo\/stage\.tsx)/;
  return {
    name: "na-kit-for-pages",
    enforce: "pre",
    apply: "build",
    async resolveId(source, importer) {
      // What a page takes from the app (the agents' marks) and the kit's own second file follow.
      const mine = importer && (page.test(importer) ? /^fluid-goo$|\/packages\/app\//.test(source) : importer.endsWith("?pages") && /^fluid-goo$|^\.\//.test(source));
      if (!mine) return null;
      const r = await this.resolve(source, importer, { skipSelf: true });
      return r && { ...r, id: `${r.id}?pages` };
    },
  };
}

// Multi-page build. The relay serves dist/ as-is: `/`, `/admin/*`, `/app/*`, `/imprint`, … (see na-relay web.rs).
export default defineConfig({
  base: "/",
  plugins: [kitForPages(), react(), tailwindcss(), releaseData(), launchFrame()],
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
    assetsInlineLimit: (file: string) => (file.endsWith("worklet.js") ? false : undefined),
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
