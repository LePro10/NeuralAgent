// WebGL contexts are limited per page. In a wall with more agents than that, the first ones in
// reading order keep WebGL and the rest draw with the DOM renderer, plain terminals before chats (a
// chat draws no terminal until it has to show the CLI's own screen). Decided per pane and never by
// the zoom: changing the renderer builds the terminal again, and a thirteenth pane that moved the
// whole wall to the DOM renderer made every zoom stall for two seconds.

/** This many mounted agents may draw with WebGL. */
export const WEBGL_MAX = 12;

/** The panes over the budget. `isChat`: shown as a chat now. */
export function overWebgl(agents: readonly string[], isChat: (pane: string) => boolean, max = WEBGL_MAX): string[] {
  if (agents.length <= max) return [];
  return [...agents.filter((p) => !isChat(p)), ...agents.filter(isChat)].slice(max);
}
