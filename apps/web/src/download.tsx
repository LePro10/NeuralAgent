// Entry of /download/: the page is in the HTML (prerender.ts); React takes it over. Page: site/pages/download/.
import { hydrate } from "./site/hydrate";
import { Download } from "./site/pages/download/Download";

hydrate(<Download />);
