// 404 entry (404.html), on the Fluid Goo frame (src/site/frame/SiteFrame.tsx). Page: src/site/pages/notfound/.
import "./site/frame/boot";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { NotFound } from "./site/pages/notfound/NotFound";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <NotFound />
  </StrictMode>,
);
