// What the app shows by itself right after a start: the welcome tour on a first run, and
// "What's new" after an update that brought features (never for a bug-fix release). The decision
// is pure (`startMoment`, tested in whatsNew.test.ts); the record of what a person has seen is one
// localStorage key per device. Tours themselves: lib/tours.ts. See docs/notes/redesign.md.
import { compareVersions, notesBetween } from "./changelog.ts";
import type { ChangelogEntry } from "./platform.ts";

const KEY = "neuralagent.seen";

/**
 * What this device has seen: the app version last started, the tours run to their end or skipped,
 * and the tours it is still owed (a first run records its version at once, but its welcome tour
 * waits for the first workspace; if the app closes before, the tour is still due next start).
 */
export interface Seen {
  version: string | null;
  tours: string[];
  owed?: string[];
}

/** A tour that belongs to a release: offered once, after the update to `since` or later. */
export interface TourRef {
  id: string;
  /** The version that brought what the tour shows; absent = the welcome tour. */
  since?: string;
}

export type StartMoment =
  /** Nothing to show. */
  | { kind: "none" }
  /** First start on this device: the welcome tour. */
  | { kind: "welcome" }
  /** Updated to a version with new things: the notes, and a tour to offer ("Show me") if one exists. */
  | { kind: "news"; notes: ChangelogEntry[]; tour: string | null };

/** Does a release bring something new, not only fixes and polish? */
export function hasFeatures(entry: ChangelogEntry): boolean {
  return entry.groups.some((g) => /^new\b/i.test(g.title.trim()) && g.items.length > 0);
}

/**
 * Decides what to show after a start.
 * - `seen` null: nothing recorded. A device that already used the app (`usedBefore`) updated into
 *   the first version with this feature: show that version's news. Otherwise it is a first run.
 * - Same version, or an older one (a downgrade): nothing.
 * - Newer version: the releases in between, but only if at least one of them has features.
 * `changelog` may be empty (offline): then an update shows nothing and is not recorded as seen
 * by the caller, so the news come up at the next start that can load them.
 */
export function startMoment(args: { seen: Seen | null; current: string; changelog: ChangelogEntry[]; tours: TourRef[]; usedBefore: boolean }): StartMoment {
  const { seen, current, changelog, tours, usedBefore } = args;
  if (!current) return { kind: "none" };
  // A first run whose welcome tour never got its moment: it comes first, before any news (to
  // someone who has not seen the app yet, everything in it is new).
  if (seen && owesWelcome(seen, tours)) return { kind: "welcome" };
  if (!seen || seen.version === null) {
    const welcomeDone = !!seen && seen.tours.some((id) => tours.some((t) => t.id === id && !t.since));
    if (!usedBefore && !welcomeDone) return { kind: "welcome" };
    const own = changelog.filter((e) => !e.unreleased && compareVersions(e.version, current) === 0);
    if (!own.some(hasFeatures)) return { kind: "none" };
    // Someone who knows the old app and sees this one for the first time: the tour of this release,
    // else the welcome tour (everything is new to them).
    const done = seen?.tours ?? [];
    const welcome = tours.find((t) => !t.since && !done.includes(t.id))?.id ?? null;
    return { kind: "news", notes: own, tour: tourFor(tours, null, current, done) ?? welcome };
  }
  if (compareVersions(current, seen.version) <= 0) return { kind: "none" };
  const notes = notesBetween(changelog, seen.version, current);
  if (!notes.some(hasFeatures)) return { kind: "none" };
  return { kind: "news", notes, tour: tourFor(tours, seen.version, current, seen.tours) };
}

/**
 * Does this start's decision depend on the release notes? Not on a first run, for an owed tour or
 * on the version seen last (the usual start): then the notes need not be fetched at all.
 */
export function needsNotes(args: { seen: Seen | null; current: string; tours: TourRef[]; usedBefore: boolean }): boolean {
  const { seen, current, usedBefore } = args;
  if (!current || startMoment({ ...args, changelog: [] }).kind === "welcome") return false;
  if (!seen || seen.version === null) return usedBefore;
  return compareVersions(current, seen.version) > 0;
}

/** Is the welcome tour (the one without `since`) still owed to this device and not run yet? */
function owesWelcome(seen: Seen, tours: TourRef[]): boolean {
  const welcome = tours.find((t) => !t.since)?.id;
  return !!welcome && (seen.owed ?? []).includes(welcome) && !seen.tours.includes(welcome);
}

/** The newest tour for a release after `from` up to `to` that was not run yet. */
function tourFor(tours: TourRef[], from: string | null, to: string, done: string[]): string | null {
  const fit = tours
    .filter((t): t is TourRef & { since: string } => !!t.since && !done.includes(t.id))
    .filter((t) => compareVersions(t.since, to) <= 0 && (from === null ? compareVersions(t.since, to) === 0 : compareVersions(t.since, from) > 0))
    .sort((a, b) => compareVersions(b.since, a.since));
  return fit[0]?.id ?? null;
}

/**
 * Should the start record `current` as seen although nothing was shown? Yes when the changelog
 * was there to decide (or it is a first run or the same version); no when an update could not be
 * judged because the notes did not load (also for a device that used the app before the record
 * existed: `usedBefore`).
 */
export function settles(seen: Seen | null, current: string, changelog: ChangelogEntry[], usedBefore = false): boolean {
  // No record on a device that used the app before: an update into this feature, judged by notes.
  if (!seen || seen.version === null) return !usedBefore || changelog.length > 0;
  if (compareVersions(current, seen.version) <= 0) return true;
  return changelog.length > 0;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);

/** The record as stored (`raw`), tolerant of older and broken values. */
export function parseSeen(raw: string | null): Seen | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Seen, unknown>> | null;
    if (!v || typeof v !== "object") return null;
    return { version: typeof v.version === "string" ? v.version : null, tours: strings(v.tours), owed: strings(v.owed) };
  } catch {
    return null;
  }
}

/** The record after a first run: this version is seen, the welcome tour `tour` is owed until it runs. */
export function firstRun(seen: Seen | null, version: string, tour: string): Seen {
  const owed = seen?.owed ?? [];
  return { version, tours: seen?.tours ?? [], owed: owed.includes(tour) ? owed : [...owed, tour] };
}

/** The record after a tour ran to its end or was skipped: done, and no longer owed. */
export function tourDone(seen: Seen | null, id: string): Seen {
  const tours = seen?.tours ?? [];
  return { version: seen?.version ?? null, tours: tours.includes(id) ? tours : [...tours, id], owed: (seen?.owed ?? []).filter((t) => t !== id) };
}

export function readSeen(): Seen | null {
  try {
    return parseSeen(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function write(seen: Seen) {
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    /* private mode: the tour then shows again, which is harmless */
  }
}

/** Records the running version as seen (keeps the tours). */
export function markVersionSeen(version: string) {
  write({ tours: [], owed: [], ...readSeen(), version });
}

/** Records a first run: the version is seen, the welcome tour `tour` is owed until it runs. */
export function markFirstRun(version: string, tour: string) {
  write(firstRun(readSeen(), version, tour));
}

/** Records a tour as done (finished or skipped: it is not offered again by itself). */
export function markTourSeen(id: string) {
  write(tourDone(readSeen(), id));
}

/**
 * Has this device used the app before this feature existed? (One of our older keys is there.)
 * Read once when the module loads, before this start writes any key itself.
 */
const USED_BEFORE = (() => {
  try {
    return ["neuralagent.theme", "neuralagent.design", "na-usage-notice"].some((k) => localStorage.getItem(k) !== null);
  } catch {
    return false;
  }
})();

export function usedBefore(): boolean {
  return USED_BEFORE;
}
