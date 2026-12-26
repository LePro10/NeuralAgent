// The questions about an agent's own folder, one at a time: it is closed with work in it, that work
// would be lost, or it could not be merged. One place for the window and the phone (App.tsx).
import { inOrder, toast, useYesSide } from "@neuralagent/ui";
import type { DialogAction } from "fluid-goo";
import { useRef } from "react";
import { useClient, useDaemon } from "../../lib/store";
import { discardAsk, filesWords, isFinished, lossWords, mergeWords, solveWords, stateWords } from "../../lib/treeWords";
import { Dialog } from "../Dialog";
import { useBackCloses } from "../phone/overlay";
import { useTreeAnswers, useTreeAsk, type TreeAsk } from "./tree";

export function TreeQuestions() {
  const { ask, set } = useTreeAsk();
  const client = useClient();
  const { merge, discard, discardNow } = useTreeAnswers();
  const side = useYesSide();
  // The words stay while the dialog goes.
  const last = useRef<TreeAsk | null>(null);
  if (ask) last.current = ask;
  const a = ask ?? last.current;
  const shell = useDaemon((c) => a !== null && (c.state?.profiles.find((p) => p.id === a.session.profile_id)?.engine ?? "shell") === "shell");
  const close = () => set(null);
  useBackCloses(ask !== null, close);

  const q = a && question(a);
  function question(a: TreeAsk): { title: string; text: string; actions: DialogAction[] } {
    const s = a.session;
    if (a.kind === "close") {
      const w = a.work;
      const work = w.files > 0 || w.commits > 0;
      const actions: DialogAction[] = [
        { label: "Discard", variant: "destructive", keepOpen: true, onClick: () => discard(s, w, a.close) },
        // (What Return presses: closing never merges by accident.)
        { label: "Keep the folder", variant: "preferred", onClick: () => a.close() },
        ...(work
          ? [
              {
                label: mergeWords(w),
                variant: "default" as const,
                keepOpen: true,
                onClick: async () => {
                  // (Not merged: the reason stands in the place of this question.)
                  if (!(await merge(s, w.into))) return;
                  close();
                  await a.close();
                },
              },
            ]
          : []),
      ];
      const state = stateWords(w);
      // Every answer ends it.
      const busy = isFinished(s.status, s.alive) ? "" : "The agent is not finished. ";
      return {
        title: `Close “${s.title}”?`,
        text: work
          ? `${busy}Its own folder has ${filesWords(w)}${state ? ` (${state})` : ""} that ${w.into ?? "the project"} does not have. A folder you keep is in Settings, Workspaces.`
          : `${busy}Only its own folder has ${lossWords(w.only_here)}. A folder you keep is in Settings, Workspaces.`,
        // (The library turns a pair by itself, not three.)
        actions: side === "left" && actions.length > 2 ? actions.reverse() : actions,
      };
    }
    if (a.kind === "discard")
      return {
        title: `Discard the work of “${s.title}”?`,
        text: `${a.again ? "Something in it has changed just now. " : ""}${discardAsk(s, a.work)}`,
        actions: inOrder<DialogAction>(
          {
            label: "Discard",
            variant: "destructive",
            onClick: async () => {
              try {
                if (await discardNow(s, a.work, a.done)) await a.done?.();
              } catch (e) {
                toast((e as Error).message, { tone: "danger" });
              }
            },
          },
          { label: "Cancel" },
        ),
      };
    if (a.conflict && s.alive && !shell && a.into)
      return {
        title: "Not merged yet",
        text: `${a.message} The agent can solve it; then merge again.`,
        actions: inOrder<DialogAction>(
          {
            label: "Ask the agent",
            variant: "preferred",
            onClick: () => client.req({ m: "session_prompt", p: { id: s.id, text: solveWords(a.into!) } }).catch((e: Error) => void toast(e.message, { tone: "danger" })),
          },
          { label: "Not now" },
        ),
      };
    return { title: "Not merged", text: a.message, actions: [{ label: "OK", variant: "preferred" }] };
  }

  return <Dialog open={ask !== null} onOpenChange={(o) => !o && close()} size="sm" className="na-tree-ask" title={q?.title} description={q?.text} actions={q?.actions} />;
}
