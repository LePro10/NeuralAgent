// Page name → HTML (vite plugin prerender.ts). Runs in Node: nothing here may touch the window while it renders.
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { Landing } from "./landing/Landing";
import { Changelog } from "./pages/changelog/Changelog";
import { Download } from "./pages/download/Download";
import { Features } from "./pages/features/Features";
import { Legal } from "./pages/legal/Legal";
import { NotFound } from "./pages/notfound/NotFound";
import { Security } from "./pages/security/Security";

export function render(page: string): string {
  switch (page) {
    // Plain pages.
    case "landing": return renderToStaticMarkup(<Landing />);
    case "features": return renderToStaticMarkup(<Features />);
    case "security": return renderToStaticMarkup(<Security />);
    case "imprint": case "privacy": case "terms": return renderToStaticMarkup(<Legal page={page} />);
    // Pages React takes over in the browser (src/download.tsx, changelog.tsx, simple.tsx).
    case "download": return renderToString(<Download />);
    case "changelog": return renderToString(<Changelog />);
    case "notfound": return renderToString(<NotFound />);
  }
  throw new Error(`no page ${page}`);
}
