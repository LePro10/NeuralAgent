// For the pages React takes over. What client.ts writes into the page comes after that, or React would find other words than its own.
import { useEffect, type ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { start } from "./client";

function Started() {
  useEffect(start, []);
  return null;
}

export const hydrate = (page: ReactNode) => hydrateRoot(document.getElementById("root")!, <>{page}<Started /></>);
