// Release notes from CHANGELOG.md (lib/changelog.ts) on Fluid Goo's `Changelog`: "What's new" after
// an update (components/tour/StartMoments.tsx), the update offer and "What's new in <version>"
// (UpdateDialog.tsx). Newest first; in each release the new things come first.
import { Changelog, Skeleton, type ChangelogKindDef, type ChangelogRelease } from "fluid-goo";
import { inlineParts } from "../lib/changelog";
import type { ChangelogEntry } from "../lib/platform";
import { usePlatform } from "../lib/store";

export const CHANGELOG_URL = "https://agent.neuralhub.dev/changelog/";

/** CHANGELOG.md's groups as the library's kinds; any other title becomes a kind of its own. */
const KIND: Record<string, string> = { new: "new", improved: "improved", fixed: "fixed", removed: "removed", security: "security" };
// Orange says "needs you" in this app and nothing else: fixes get the quiet gray.
const KINDS: Record<string, Partial<ChangelogKindDef>> = { fixed: { color: "gray" } };

const kindOf = (title: string) => KIND[title.trim().toLowerCase()] ?? title.trim().toLowerCase().replace(/\W+/g, "-");

/** `**bold**`, `` `code` `` and links inside an entry (the library takes nodes, not Markdown). */
function Inline({ text }: { text: string }) {
  const openExternal = usePlatform().openExternal;
  return (
    <>
      {inlineParts(text).map((p, i) =>
        p.t === "b" ? (
          <strong key={i}>{p.s}</strong>
        ) : p.t === "code" ? (
          <code key={i}>{p.s}</code>
        ) : p.t === "link" ? (
          <a key={i} href={p.href} onClick={(e) => (e.preventDefault(), openExternal(p.href))}>
            {p.s}
          </a>
        ) : (
          p.s
        ),
      )}
    </>
  );
}

/** Our entries as the library's releases, plus the kinds for group titles it does not know. */
export function toReleases(entries: ChangelogEntry[]): { releases: ChangelogRelease[]; kinds: Record<string, Partial<ChangelogKindDef>> } {
  const kinds: Record<string, Partial<ChangelogKindDef>> = { ...KINDS };
  const releases = entries.map((e) => ({
    id: e.version,
    version: e.version,
    date: e.date ?? undefined,
    summary: e.summary ? <Inline text={e.summary} /> : undefined,
    changes: e.groups.flatMap((g) => {
      const kind = kindOf(g.title);
      if (!Object.values(KIND).includes(kind)) kinds[kind] = { label: g.title.trim() };
      return g.items.map((it) => ({ kind, text: <Inline text={it} /> }));
    }),
  }));
  return { releases, kinds };
}

/**
 * One or more versions. `entries` null = still loading; empty = nothing to show. `seenVersion`
 * marks the releases after it as new to this reader.
 */
export function ReleaseNotes({ entries, seenVersion, empty = "No release notes for this version." }: { entries: ChangelogEntry[] | null; seenVersion?: string; empty?: string }) {
  if (entries === null) {
    return (
      <div className="na-notes__loading" aria-label="Loading release notes">
        <Skeleton width="30%" height={18} />
        <Skeleton lines={3} />
      </div>
    );
  }
  if (!entries.length) return <p className="na-notes__empty">{empty}</p>;
  const { releases, kinds } = toReleases(entries);
  return <Changelog releases={releases} kinds={kinds} anchors={false} seenVersion={seenVersion} aria-label="Release notes" />;
}
