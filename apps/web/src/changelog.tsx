// Entry of /changelog/: the page is in the HTML (prerender.ts); React takes it over. Page: site/pages/changelog/.
import { hydrate } from "./site/hydrate";
import { Changelog } from "./site/pages/changelog/Changelog";

hydrate(<Changelog />);
