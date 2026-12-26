// Entry of 404.html: the page is in the HTML (prerender.ts); React takes it over. Page: site/pages/notfound/.
import { hydrate } from "./site/hydrate";
import { NotFound } from "./site/pages/notfound/NotFound";

hydrate(<NotFound />);
