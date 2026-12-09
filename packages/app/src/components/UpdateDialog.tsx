// "Version X is ready": what changed since this version, Install now / Later (desktop) or Reload
// (web remote, Android shell), the download while it installs, and what went wrong. Also "What's
// new in <version>" for the running version (Settings → About, the version in the sidebar). State:
// lib/updates.ts. Frame and notes are shared with "What's new" after an update (components/tour/).
// It waits while a start moment (What's new, a tour) is on screen, then comes up by itself.
import { Banner, Button, Progress } from "fluid-goo";
import { useEffect, useState } from "react";
import type { ChangelogEntry } from "../lib/platform";
import { usePlatform } from "../lib/store";
import { applyUpdate, closeUpdateDialog, loadChangelog, notesFor, useUpdates } from "../lib/updates";
import { CHANGELOG_URL, ReleaseNotes } from "./ReleaseNotes";
import { NotesSheet, type NotesAction } from "./tour/NotesSheet";
import { useStartMoment } from "./tour/moments";

/** Notes for the dialog: the versions between this one and the offer, or this version's own. */
function useDialogNotes(): ChangelogEntry[] | null {
  const { dialog, offer, current } = useUpdates();
  const [notes, setNotes] = useState<ChangelogEntry[] | null>(null);
  useEffect(() => {
    if (!dialog) return;
    let live = true;
    setNotes(null);
    const load =
      dialog === "offer" && offer
        ? notesFor(current, offer.version, offer.notes)
        : loadChangelog().then((all) => all.filter((e) => e.version === current));
    void load.then((n) => live && setNotes(n));
    return () => {
      live = false;
    };
  }, [dialog, offer, current]);
  return notes;
}

export function UpdateDialog() {
  const platform = usePlatform();
  const u = useUpdates();
  const notes = useDialogNotes();
  const held = useStartMoment((s) => s.showing !== null);
  // The mode it opened in stays while it leaves (the dialog keeps its content on the way out).
  const [mode, setMode] = useState(u.dialog);
  useEffect(() => void (u.dialog && setMode(u.dialog)), [u.dialog]);

  const web = u.kind === "web";
  const offer = mode === "offer" ? u.offer : null;
  const sameVersion = !!offer && offer.version === u.current;
  const svc = u.service;
  const serviceBehind = !!svc?.version && !!u.current && svc.version !== u.current;
  const progress = u.progress ?? 0;

  const title = offer ? (sameVersion ? "A new version is ready" : `Version ${offer.version} is ready`) : `What’s new in ${u.current || "NeuralAgent"}`;
  const description = offer
    ? web
      ? "Reload to use it. Your agents keep running on your computer."
      : `You have ${u.current || "an older version"}. Installing restarts only this window; your agents keep running.`
    : u.offer
      ? `Version ${u.offer.version} is ready to install.`
      : undefined;

  const actions: NotesAction[] = offer
    ? [
        { label: "Later", disabled: u.installing },
        {
          label: web ? "Reload" : u.error ? "Try again" : "Install now",
          preferred: true,
          keepOpen: true,
          disabled: u.installing,
          onClick: () => applyUpdate(),
        },
      ]
    : [{ label: "Full changelog", keepOpen: true, onClick: () => platform.openExternal(CHANGELOG_URL) }, { label: "Done", preferred: true }];

  return (
    <NotesSheet open={!!u.dialog && !held} onOpenChange={(open) => !open && !u.installing && closeUpdateDialog()} title={title} description={description} actions={actions}>
      {offer && u.installing && (
        <Progress
          className="na-notes__progress"
          size="sm"
          value={Math.round(progress * 100)}
          label={progress >= 1 ? "Restarting…" : "Downloading the update"}
          showValue={progress < 1}
        />
      )}
      {offer && !u.installing && u.error && (
        <Banner tone="danger" size="sm" title="The update did not install">
          {u.error}
        </Banner>
      )}
      {!(sameVersion && notes?.length === 0) && (
        <ReleaseNotes entries={notes} seenVersion={offer ? u.current || undefined : undefined} empty={offer ? "No release notes for this update." : "No release notes for this version yet."} />
      )}
      {sameVersion && notes?.length === 0 && <p className="na-notes__empty">Improvements to the web app since this page was loaded.</p>}
      {!offer && serviceBehind && svc && (
        <Banner
          tone={svc.error ? "danger" : "neutral"}
          size="sm"
          title={svc.error ? "The background service did not switch" : `The background service still runs ${svc.version}`}
          actions={
            svc.error ? (
              <Button size="sm" variant="soft" onClick={() => platform.updates?.service?.retry()}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {svc.error ?? "It switches to this version by itself as soon as no agent or terminal is running."}
        </Banner>
      )}
    </NotesSheet>
  );
}
