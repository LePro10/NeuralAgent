// What the app shows by itself after a start, one thing at a time: the launch screen lifts, then
// "What's new" (after an update with new features), then a tour (the welcome tour on a first run,
// or the one "Show me" asked for). Mounted once among App.tsx's shared overlays, so the desktop
// and the phone both get it. The decision is lib/whatsNew.ts (`startMoment`), the tours
// lib/tours.ts. Settings → About replays the welcome tour (`requestTour`, event `na:tour`).
//
// Nothing comes up over a dialog, a sheet, a menu or the update dialog, while the connection is
// down, while the window is hidden, or while the person is busy typing or clicking (auto only).
// The welcome tour also waits for its anchor: on the desktop a workspace on screen (the welcome
// screen "Add workspace" comes first), on the phone the tab bar.
import { inOrder, useLayoutMode } from "@neuralagent/ui";
import { useEffect, useRef, useState } from "react";
import { useLaunch } from "../../lib/launch";
import { TOUR_EVENT, useSettingsRoute } from "../../lib/settingsRoute";
import { useDaemon } from "../../lib/store";
import { tourFor, tourReady, tourRefs, WELCOME, type Shell, type TourDef } from "../../lib/tours";
import { loadChangelog, useUpdates } from "../../lib/updates";
import { markFirstRun, markTourSeen, markVersionSeen, needsNotes, readSeen, settles, startMoment, usedBefore } from "../../lib/whatsNew";
import type { ChangelogEntry } from "../../lib/platform";
import { ReleaseNotes } from "../ReleaseNotes";
import { AppTour, type TourEnd } from "./AppTour";
import { installFocusRings } from "./focusRings";
import { useStartMoment } from "./moments";
import { NotesSheet, type NotesAction } from "./NotesSheet";
import { modalUp, onScreen } from "./screen";

// Rings only after keyboard use, in both shells (this overlay is mounted once for both): the tour's
// "Next" and anything focused by itself after a click or a tap stay without one.
installFocusRings();

/** How often a waiting moment looks whether its time has come. */
const POLL_MS = 500;
/** A moment that comes by itself waits until the person has not typed or clicked for this long. */
const IDLE_MS = 1500;
/** The sheet's exit before the next thing may show. */
const EXIT_MS = 400;

interface News {
  notes: ChangelogEntry[];
  tour: string | null;
  /** The version seen before this update (marks the releases after it as new). */
  since: string | undefined;
}

interface TourRequest {
  id: string;
  /** Came by itself (first run): waits for its anchor and for a calm moment. */
  auto: boolean;
}

export function StartMoments() {
  const shell: Shell = useLayoutMode() === "phone" ? "phone" : "desktop";
  const u = useUpdates();
  const current = u.current;
  const hasState = useDaemon((c) => !!c.state);
  const connected = useDaemon((c) => c.status === "open");
  const launchGone = useLaunch().phase === "gone";
  const settingsOpen = useSettingsRoute((r) => r.open);

  const [news, setNews] = useState<News | null>(null);
  const [newsOpen, setNewsOpen] = useState(false);
  const [pendingNews, setPendingNews] = useState<News | null>(null);
  const [request, setRequest] = useState<TourRequest | null>(null);
  const [running, setRunning] = useState<(TourRequest & { def: TourDef }) | null>(null);
  const showMe = useRef(false);

  // ── decide, once per start ──
  const decided = useRef(false);
  useEffect(() => {
    if (decided.current || !current || !hasState) return;
    decided.current = true;
    const seen = readSeen();
    const args = { seen, current, tours: tourRefs(), usedBefore: usedBefore() };
    void (needsNotes(args) ? loadChangelog() : Promise.resolve<ChangelogEntry[]>([])).then((changelog) => {
      const m = startMoment({ ...args, changelog });
      if (m.kind === "welcome") {
        // Recorded now; the tour stays owed until it has run (it may wait for a first workspace).
        markFirstRun(current, WELCOME);
        setRequest({ id: WELCOME, auto: true });
      } else if (m.kind === "news") {
        setPendingNews({ notes: m.notes, tour: m.tour, since: seen?.version ?? undefined });
      } else if (settles(seen, current, changelog, args.usedBefore)) {
        // A bug-fix update (or the same version): nothing to show, recorded quietly. Notes that
        // could not be loaded settle nothing: the news come at the next start that has them.
        markVersionSeen(current);
      }
    });
  }, [current, hasState]);

  // ── replay from Settings → About ──
  useEffect(() => {
    const replay = () => setRequest({ id: WELCOME, auto: false });
    window.addEventListener(TOUR_EVENT, replay);
    return () => window.removeEventListener(TOUR_EVENT, replay);
  }, []);

  // ── the last input, for "do not interrupt" ──
  const lastInput = useRef(0);
  const waiting = !!pendingNews || !!request;
  useEffect(() => {
    if (!waiting) return;
    const mark = () => (lastInput.current = performance.now());
    window.addEventListener("pointerdown", mark, true);
    window.addEventListener("keydown", mark, true);
    return () => {
      window.removeEventListener("pointerdown", mark, true);
      window.removeEventListener("keydown", mark, true);
    };
  }, [waiting]);

  // ── one thing at a time ──
  const showing = news ? "news" : running ? "tour" : null;
  useEffect(() => useStartMoment.setState({ showing }), [showing]);

  const calm = launchGone && hasState && connected && !u.dialog && !settingsOpen;
  useEffect(() => {
    if (!waiting || showing || !calm) return;
    const check = () => {
      if (document.visibilityState !== "visible" || modalUp()) return;
      const idle = performance.now() - lastInput.current >= IDLE_MS;
      if (pendingNews) {
        if (!idle) return;
        setNews(pendingNews);
        setNewsOpen(true);
        setPendingNews(null);
        return;
      }
      if (!request) return;
      const def = tourFor(request.id, shell);
      if (!def) return setRequest(null);
      if (request.auto && (!idle || !tourReady(def, onScreen))) return;
      setRunning({ ...request, def });
      setRequest(null);
    };
    // Asked for: it starts in the frame the last dialog has gone.
    if (request && !request.auto) {
      let f = requestAnimationFrame(function look() {
        check();
        f = requestAnimationFrame(look);
      });
      return () => cancelAnimationFrame(f);
    }
    check();
    const t = setInterval(check, POLL_MS);
    return () => clearInterval(t);
  }, [waiting, showing, calm, pendingNews, request, shell]);

  // A window that turns into the phone layout (or back) mid-tour: the tour starts over for it.
  useEffect(() => {
    if (running && running.def.shell !== shell) {
      setRunning(null);
      setRequest({ id: running.id, auto: running.auto });
    }
  }, [running, shell]);

  const closeNews = () => {
    if (!news || !newsOpen) return;
    setNewsOpen(false);
    markVersionSeen(current);
    const tour = showMe.current ? news.tour : null;
    showMe.current = false;
    setTimeout(() => {
      setNews(null);
      if (tour) setRequest({ id: tour, auto: false });
    }, EXIT_MS);
  };

  const tourEnded = (how: TourEnd) => {
    const r = running;
    setRunning(null);
    // Nothing of it could show (yet): an owed tour stays owed.
    if (!r || how === "empty") return;
    // The version was recorded when the moment was decided (first run) or the notes closed; a
    // replay records nothing else, so news that could not load yet still come.
    markTourSeen(r.id);
  };

  return (
    <>
      {news && (
        <NotesSheet
          open={newsOpen}
          onOpenChange={(open) => !open && closeNews()}
          title="What’s new in NeuralAgent"
          actions={news.tour ? inOrder<NotesAction>({ label: "Show me", preferred: true, onClick: () => void (showMe.current = true) }, { label: "Done" }) : [{ label: "Done", preferred: true }]}
        >
          <ReleaseNotes entries={news.notes} seenVersion={news.since} />
        </NotesSheet>
      )}
      {running && <AppTour key={`${running.id}:${running.def.shell}`} tour={running.def} onEnd={tourEnded} />}
    </>
  );
}
