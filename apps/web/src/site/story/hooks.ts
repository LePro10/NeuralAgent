import { useEffect, useState, useSyncExternalStore } from "react";
import type { Scheme } from "./shots";
import { pageScheme } from "./world";

/** The page's colour scheme as state: follows the kit's theme switch (data-fg-theme), so stills swap with it. */
export function useScheme(): Scheme {
  return useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-fg-theme"] });
      return () => mo.disconnect();
    },
    pageScheme,
    () => "light",
  );
}

/** `matchMedia` as state (the site renders on the client only). */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia !== "undefined" && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const run = () => setOn(m.matches);
    run();
    m.addEventListener("change", run);
    return () => m.removeEventListener("change", run);
  }, [query]);
  return on;
}
