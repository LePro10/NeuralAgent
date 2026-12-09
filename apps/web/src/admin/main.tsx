import "../styles.css";
import "./admin.css";
import { DesignRoot, Toaster } from "@neuralagent/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DesignRoot>
      <App />
      <Toaster />
    </DesignRoot>
  </StrictMode>,
);
