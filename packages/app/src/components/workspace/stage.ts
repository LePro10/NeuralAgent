// Which place is on screen (D114: arrive whole). A click moves the selection at once; the place it asks
// for is built behind the one that is there and takes the stage in one step, when nothing is missing in
// it. What was kept or made ready in time (KeptWorkspaces.tsx) changes in the same frame.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { changesNow, samePlace, type Place } from "./stageRule";

/** What can be missing in a wall: a chat's conversation, a terminal's screen, a folder's files. */
const MISSING = ".na-pane [data-loading]";

/** The wall of this tab stands in the page and nothing in it is on its way. */
export function isWhole(tab: string): boolean {
  const wall = document.querySelector(`[data-wall="${CSS.escape(tab)}"]`);
  return !!wall?.querySelector(".na-pane") && !wall.querySelector(MISSING);
}

/** The first place is on the stage: the launch screen may go (App.tsx). */
export const useOpened = create(() => false);

/**
 * The place to show for the one that is wanted; `next` is being built behind it. `on` is null until the
 * first place stands, `want` until it is known. `there`: whether a place still exists.
 */
export function useStage(want: Place | null, there: (p: Place) => boolean): { on: Place | null; next: Place | null } {
  const [stage, setStage] = useState<Place | null>(null);
  const since = useRef(0);
  const go = (waited: number) => !!want && changesNow(want, stage, { there, whole: isWhole, waited });
  let on = stage;
  // Settled while rendering: the frame that shows the click already shows what is ready.
  if (want && !(stage && samePlace(stage, want)) && go(0)) setStage((on = want));
  const waits = !!want && !(on && samePlace(on, want));
  const turn = useRef(go);
  turn.current = go;
  useEffect(() => {
    if (!waits) return void (since.current = 0);
    const from = since.current ||= performance.now();
    let raf = requestAnimationFrame(function look() {
      if (turn.current(performance.now() - from)) setStage(want);
      else raf = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(raf);
    // `want` as a value; another wish while one waits goes on with the same clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waits, want?.page, want?.tab]);
  useLayoutEffect(() => {
    if (on) useOpened.setState(true);
  }, [on]);
  return { on, next: waits ? want : null };
}
