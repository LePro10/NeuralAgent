/** Reserved ids in `useUi().workspace`; any other value is a workspace id. The pages themselves: nav.tsx. */
import { SETTINGS_PAGE } from "./settingsRoute.ts";

export const PAGE = {
  neural: "__neural",
  agents: "__agents",
  history: "__history",
  usage: "__usage",
  settings: SETTINGS_PAGE,
  /** Not a page: starts "Add workspace". */
  add: "__add",
} as const;
export type PageId = (typeof PAGE)[keyof typeof PAGE];
