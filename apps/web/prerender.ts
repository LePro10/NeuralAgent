// The public pages are plain HTML: `<!--page:NAME-->` in an entry HTML is replaced by the markup of that page
// (src/site/render.tsx), in dev and in the build. The first view needs no script; what a page adds with one is small
// (src/site/client.ts, hours.ts) or is hydrated (download, changelog, 404).
import react from "@vitejs/plugin-react";
import { createServer, type Plugin, type ViteDevServer } from "vite";

const MARK = /<!--page:([a-z]+)-->/;

export function prerender(data: Plugin): Plugin {
  let own: Promise<ViteDevServer> | undefined;
  const server = () =>
    (own ??= createServer({
      root: import.meta.dirname,
      configFile: false,
      logLevel: "error",
      appType: "custom",
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [react(), data],
    }));
  return {
    name: "na-prerender",
    transformIndexHtml: {
      order: "pre", // before Vite looks for the pictures' addresses, so they are hashed like any other
      async handler(html, ctx) {
        const page = MARK.exec(html)?.[1];
        if (!page) return html;
        const { render, placeCss } = (await (ctx.server ?? (await server())).ssrLoadModule("/src/site/render.tsx")) as typeof import("./src/site/render");
        // The place (src/site/place.ts) stands in the head of every page: its colours are there before anything is loaded.
        return { html: html.replace(MARK, () => render(page)), tags: [{ tag: "style", children: placeCss(), injectTo: "head" }] };
      },
    },
    async closeBundle() {
      await (await own)?.close();
      own = undefined;
    },
  };
}
