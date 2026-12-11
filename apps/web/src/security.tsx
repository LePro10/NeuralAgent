// /security entry: the sealed-in-transit walkthrough on the Fluid Goo frame. Page: src/site/pages/security/.
import "./site/frame/boot";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Security } from "./site/pages/security/Security";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Security />
  </StrictMode>,
);
