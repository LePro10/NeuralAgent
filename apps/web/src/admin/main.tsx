import "fluid-goo/styles.css";
import "./admin.css";
import { FluidApp } from "fluid-goo";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

// Dev only (stripped from the build): `?mock` fills the screens with sample data, no relay needed.
if (import.meta.env.DEV && new URLSearchParams(location.search).has("mock")) await import("./dev/mock");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FluidApp theme="system" storageKey={false} toaster={{ position: "top" }}>
      <App />
    </FluidApp>
  </StrictMode>,
);
