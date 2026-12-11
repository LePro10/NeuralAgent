// /download entry on the Fluid Goo frame. Page: src/site/pages/download/.
import "./site/frame/boot";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Download } from "./site/pages/download/Download";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Download />
  </StrictMode>,
);
