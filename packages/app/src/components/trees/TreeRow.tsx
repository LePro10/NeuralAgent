// A finished agent has work in its own folder: one calm row over the prompt bar, with what is in it
// (a press on it opens the changes) and the three answers. Styles: trees.css.
import type { Session } from "@neuralagent/protocol";
import { useYesSide } from "@neuralagent/ui";
import { ArrowTriangleBranchIcon, Button } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { filesWords, mergeWords, stateWords, stillRuns } from "../../lib/treeWords";
import { useChanges } from "../../lib/store";
import { useTreeAnswers, useTreeWork } from "./tree";
import "./trees.css";

/** It comes where something else was a moment ago: a press meant for that does not count (D104). */
const SETTLE_MS = 500;

/** `done`: after Merge or Discard, when the agent is gone. */
export function useTreeRow(session: Session | undefined, touch = false, done?: () => unknown) {
  const work = useTreeWork(session);
  return work && session ? <TreeRow key={session.id} session={session} work={work} touch={touch} done={done} /> : null;
}

function TreeRow({ session, work, touch, done }: { session: Session; work: NonNullable<ReturnType<typeof useTreeWork>>; touch: boolean; done?: () => unknown }) {
  const { merge, discard, keep } = useTreeAnswers();
  const side = useYesSide();
  const show = useChanges((c) => c.show);
  const [busy, setBusy] = useState(false);
  const came = useRef(0);
  useEffect(() => void (came.current = performance.now()), []);
  const meant = (f: () => unknown) => () => performance.now() - came.current > SETTLE_MS && void f();
  const size = touch ? "md" : "sm";
  const runs = stillRuns(session);
  // (No tooltip on a phone.)
  const state = [stateWords(work), runs && `${runs} still running`, touch && "merging closes the agent"].filter(Boolean).join(", ");
  const answers = [
    <Button key="discard" size={size} variant="plain" disabled={busy} onClick={meant(() => discard(session, work, done))}>
      Discard
    </Button>,
    <Button key="keep" size={size} variant="plain" disabled={busy} onClick={meant(() => keep(session, work))}>
      Keep
    </Button>,
    <Button
      key="merge"
      size={size}
      variant="soft"
      loading={busy}
      title="The agent closes once its work is merged"
      onClick={meant(async () => {
        setBusy(true);
        if (await merge(session, work.into)) await done?.();
        else setBusy(false);
      })}
    >
      {mergeWords(work)}
    </Button>,
  ];
  return (
    <div className="na-tree" role="group" aria-label={`Work of ${session.title}`} data-touch={touch || undefined}>
      <button type="button" className="na-tree__what" title="Show the changes" onClick={() => show(session.workspace_id, session.id)}>
        <ArrowTriangleBranchIcon size={15} aria-hidden />
        <span className="na-tree__text">
          <span className="na-tree__files">
            {filesWords(work)}
            {work.additions > 0 && <span className="na-tree__plus"> +{work.additions}</span>}
            {work.deletions > 0 && <span className="na-tree__minus"> −{work.deletions}</span>}
          </span>
          <span className="na-tree__state">{work.into_gone ? `${work.into_gone}, where it began, is gone` : state}</span>
        </span>
      </button>
      <span className="na-tree__answers">{side === "left" ? answers.reverse() : answers}</span>
    </div>
  );
}
