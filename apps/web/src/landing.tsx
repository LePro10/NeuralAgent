// Landing page entry (`/`) on the Fluid Goo frame (site/frame). The page itself: site/landing/Landing.tsx.
import "./site/frame/boot";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Landing } from "./site/landing/Landing";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
