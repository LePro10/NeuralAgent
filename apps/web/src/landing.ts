// Entry of `/`. The page is in the HTML already (prerender.ts, site/landing/Landing.tsx); the script moves the light on, screen by screen.
import { start } from "./site/client";
import { hours } from "./site/hours";

start();
hours();
