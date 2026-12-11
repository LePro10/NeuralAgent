// /features entry: the spec sheet on the Fluid Goo frame (src/site/frame/SiteFrame.tsx). Page: src/site/pages/features/.
import "./site/frame/boot";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Features } from "./site/pages/features/Features";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Features />
  </StrictMode>,
);
