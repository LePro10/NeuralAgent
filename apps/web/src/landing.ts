// Entry of `/`. The page is in the HTML already (prerender.ts, site/landing/Landing.tsx).
import { start } from "./site/client";
import { film } from "./site/landing/film";

start();
film();
