// Page name → HTML (vite plugin prerender.ts). Runs in Node: nothing here may touch the window while it renders.
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { SiteHeader } from "./frame/SiteFrame";
import { Frost, Hours, View } from "./frame/Place";
import { Landing } from "./landing/Landing";
import { Changelog } from "./pages/changelog/Changelog";
import { Download } from "./pages/download/Download";
import { Features } from "./pages/features/Features";
import { Legal } from "./pages/legal/Legal";
import { NotFound } from "./pages/notfound/NotFound";
import { Security } from "./pages/security/Security";
import { PLACE } from "./place";

export { placeCss } from "./place";

export function render(page: string): string {
  switch (page) {
    // Plain pages.
    case "landing": return renderToStaticMarkup(<Landing />);
    case "features": return renderToStaticMarkup(<Features />);
    case "security": return renderToStaticMarkup(<Security />);
    case "imprint": case "privacy": case "terms": return renderToStaticMarkup(<Legal page={page} />);
    // The header of /demo/ and the view in its window; the rest of that page is made in the browser (src/demo/stage.tsx).
    case "demo": return renderToStaticMarkup(<Hours value={PLACE.pages["/demo/"]!}><SiteHeader current="/demo/" /><template id="glass"><View first sizes="100vw" /><div className="stage-frost"><Frost /></div><div className="scrim" /></template></Hours>);
    // Pages React takes over in the browser (src/download.tsx, changelog.tsx, simple.tsx).
    case "download": return renderToString(<Download />);
    case "changelog": return renderToString(<Changelog />);
    case "notfound": return renderToString(<NotFound />);
  }
  throw new Error(`no page ${page}`);
}
