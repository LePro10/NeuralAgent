import "./remote.css";
import { DesignRoot } from "@neuralagent/ui";
import { createRoot } from "react-dom/client";
import { Remote } from "./Remote";

createRoot(document.getElementById("root")!).render(
  <DesignRoot>
    <Remote />
  </DesignRoot>,
);
