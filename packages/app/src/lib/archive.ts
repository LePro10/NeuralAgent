// Shelved features (D98, the owner's call on 2026-12-09): Neural (the orchestrator's page),
// Autopilot and History are not part of the app any more. Their code stays where it is, nothing
// in the navigation, the palette, the phone's tabs or a link reaches it, and they were not
// redesigned. The daemon side has the same switch (`ARCHIVED` in crates/na-protocol): it no
// longer runs Neural's watcher or the autopilot and does not advertise them.
// To bring one back: set it to false here and in the daemon, then give it a place in lib/nav.tsx.
export const ARCHIVED = {
  neural: true,
  autopilot: true,
  history: true,
} as const;

export type ArchivedFeature = keyof typeof ARCHIVED;
export const isArchived = (f: ArchivedFeature): boolean => ARCHIVED[f];
