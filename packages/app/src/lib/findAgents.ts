// Agent CLIs somebody installs outside the app (a terminal, Homebrew, a vendor's installer) are found by
// themselves: the computer looks again when the window comes to the front, and every few seconds where a page
// says that there is none. A look costs a few file lookups (catalog.rs asks a CLI for its version once).
import type { CatalogEntry, DaemonClient } from "@neuralagent/protocol";
import { useEffect } from "react";
import { useClient, usePlatform } from "./store";

let at = 0;

/** Looks now; the names of the agents that were not known before. */
export async function findAgents(client: DaemonClient): Promise<string[]> {
  at = Date.now();
  const before = client.state?.catalog;
  return newOnes(before, await client.req<CatalogEntry[]>({ m: "catalog_refresh" }));
}

export const newOnes = (before: readonly CatalogEntry[] | undefined, now: readonly CatalogEntry[]): string[] =>
  now.filter((a) => a.installed && !before?.some((b) => b.id === a.id && b.installed)).map((a) => a.name);

const quietly = (client: DaemonClient, apart: number) => {
  if (document.visibilityState === "visible" && Date.now() - at >= apart) void findAgents(client).catch(() => {});
};

/** The computer's own window: looks whenever it comes to the front. */
export function useFindAgents(): void {
  const client = useClient();
  const desktop = usePlatform().kind === "desktop";
  useEffect(() => {
    if (!desktop) return;
    const front = () => quietly(client, 2000);
    window.addEventListener("focus", front);
    return () => window.removeEventListener("focus", front);
  }, [client, desktop]);
}

/** While a page says that there is no agent (`on`): looks as it opens and then every few seconds. */
export function useLookForAgents(on: boolean, every = 4000): void {
  const client = useClient();
  useEffect(() => {
    if (!on) return;
    quietly(client, 1000);
    const t = every ? setInterval(() => quietly(client, every - 500), every) : undefined;
    return () => clearInterval(t);
  }, [client, on, every]);
}
