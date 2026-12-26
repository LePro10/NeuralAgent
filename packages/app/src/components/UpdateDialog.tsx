// "Version X is ready": what changed since this version, Install now / Later (desktop) or Reload
// (web remote, Android shell), the download while it installs, and what went wrong. Also "What's
// new in <version>" for the running version (Settings → About, the version in the sidebar). State:
// lib/updates.ts. Frame and notes are shared with "What's new" after an update (components/tour/).
// It waits while a start moment (What's new, a tour) is on screen, then comes up by itself.
import { inOrder } from "@neuralagent/ui";
import { Banner, Button, Progress } from "fluid-goo";
import { useEffect, useRef } from "react";
import { usePlatform } from "../lib/store";
import { dialogNotes } from "../lib/changelog";
import { applyUpdate, closeUpdateDialog, loadChangelog, retryChangelog, useUpdates } from "../lib/updates";
import { CHANGELOG_URL, ReleaseNotes } from "./ReleaseNotes";
import { NotesSheet, type NotesAction } from "./tour/NotesSheet";
import { useStartMoment } from "./tour/moments";

export function UpdateDialog() {
  const platform = usePlatform();
  const u = useUpdates();
  const held = useStartMoment((s) => s.showing !== null);
  // The mode it opened in stays while it leaves (the dialog keeps its content on the way out).
  const last = useRef(u.dialog);
  if (u.dialog) last.current = u.dialog;
  const mode = u.dialog ?? last.current;
  useEffect(() => {
    if (u.dialog) void loadChangelog();
  }, [u.dialog]);
  const notes = dialogNotes(u, mode ?? "current");

  const web = u.kind === "web";
  const offer = mode === "offer" ? u.offer : null;
  const sameVersion = !!offer && offer.version === u.current;
  const svc = u.service;
  const serviceBehind = !!svc?.version && !!u.current && svc.version !== u.current;
  const progress = u.progress ?? 0;

  const title = offer ? (sameVersion ? "A new version is ready" : `Version ${offer.version} is ready`) : `What’s new in ${u.current || "NeuralAgent"}`;
  const description = offer
    ? web
      ? "Reload to use it. Your agents keep running."
      : "Installing restarts only this window. Your agents keep running."
    : u.offer
      ? `Version ${u.offer.version} is ready to install.`
      : undefined;

  const actions: NotesAction[] = offer
    ? inOrder<NotesAction>(
        {
          label: web ? "Reload" : u.installError ? "Try again" : "Install now",
          preferred: true,
          keepOpen: true,
          disabled: u.installing,
          onClick: () => applyUpdate(),
        },
        { label: "Later", disabled: u.installing },
      )
    : inOrder<NotesAction>({ label: "Done", preferred: true }, { label: "Changelog", keepOpen: true, onClick: () => platform.openExternal(CHANGELOG_URL) });

  // Above the notes, which scroll: how far it is, or that it did not work, is always in sight.
  const state =
    offer && u.installing ? (
      <Progress size="sm" value={Math.round(progress * 100)} label={progress >= 1 ? "Restarting…" : "Downloading the update"} showValue={progress < 1} />
    ) : offer && u.installError ? (
      <Banner tone="danger" size="sm" title="The update did not install">
        This version keeps working. The updater says: {u.installError}
      </Banner>
    ) : undefined;

  return (
    <NotesSheet open={!!u.dialog && !held} onOpenChange={(open) => !open && !u.installing && closeUpdateDialog()} title={title} description={description} actions={actions} state={state}>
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
          {svc.error ?? "It switches to this version by itself once nothing runs any more, or with “Finish the update” in the sidebar."}
        </Banner>
      )}
      {notes === "failed" ? (
        <Banner
          tone="neutral"
          size="sm"
          title="The release notes could not be loaded"
          actions={
            <Button size="sm" variant="soft" onClick={retryChangelog}>
              Try again
            </Button>
          }
        />
      ) : (
        <ReleaseNotes
          entries={notes}
          seenVersion={offer ? u.current || undefined : undefined}
          empty={sameVersion ? "Improvements to the web app since this page was loaded." : offer ? "No release notes for this update." : "No release notes for this version yet."}
        />
      )}
    </NotesSheet>
  );
}
