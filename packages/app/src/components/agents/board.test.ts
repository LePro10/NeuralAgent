import assert from "node:assert/strict";
import { test } from "node:test";
import type { Profile, Session, Workspace } from "@neuralagent/protocol";
import { buildInbox } from "../../lib/inbox.ts";
import { boardOf, fold, holdPlaces, projectsOf, shownProject } from "./board.ts";

const profiles = [{ id: "claude", engine: "claude" }] as Profile[];
const workspaces = [
  { id: "w1", name: "api", pinned: false, order: 1 },
  { id: "w2", name: "docs", pinned: false, order: 0 },
  { id: "w3", name: "site", pinned: true, order: 2 },
  { id: "w4", name: "empty", pinned: false, order: 3 },
] as Workspace[];

let n = 0;
const s = (status: Session["status"], extra: Partial<Session> = {}): Session =>
  ({ id: `s${++n}`, workspace_id: "w1", profile_id: "claude", title: `Agent ${n}`, status, status_since: n * 1000, alive: true, ...extra }) as Session;
const inboxOf = (list: Session[]) => buildInbox(Object.fromEntries(list.map((x) => [x.id, x])), profiles);
const ids = (items: { id: string }[]) => items.map((i) => i.id);

test("done splits into finished (not looked at) and the quiet rest", () => {
  const done = s("done");
  const idle = s("idle");
  const ended = s("exited", { alive: false });
  const doneDead = s("done", { alive: false });
  const b = boardOf(inboxOf([done, idle, ended, doneDead, s("working"), s("waiting")]));
  assert.deepEqual(ids(b.finished), [done.id]);
  assert.deepEqual(ids(b.others).sort(), [idle.id, ended.id, doneDead.id].sort());
  assert.equal(b.working.length, 1);
  assert.equal(b.needs.length, 1);
});

test("a project filter narrows everything but who needs you", () => {
  const waitingElsewhere = s("waiting", { workspace_id: "w2" });
  const failedElsewhere = s("error", { workspace_id: "w2", alive: false });
  const workingHere = s("working");
  const workingElsewhere = s("working", { workspace_id: "w2" });
  const doneElsewhere = s("done", { workspace_id: "w2" });
  const b = boardOf(inboxOf([waitingElsewhere, failedElsewhere, workingHere, workingElsewhere, doneElsewhere]), "w1");
  assert.deepEqual(ids(b.needs), [waitingElsewhere.id]);
  assert.deepEqual(ids(b.failed), [failedElsewhere.id]);
  assert.deepEqual(ids(b.working), [workingHere.id]);
  assert.equal(b.finished.length, 0);
});

test("projects with agents, pinned first, then in the sidebar's order", () => {
  const inbox = inboxOf([s("working"), s("idle"), s("done", { workspace_id: "w2" }), s("waiting", { workspace_id: "w3" })]);
  const p = projectsOf(inbox, workspaces);
  assert.deepEqual(
    p.map((x) => [x.name, x.agents]),
    [
      ["site", 1],
      ["docs", 1],
      ["api", 2],
    ],
  );
  assert.equal(shownProject("w2", p), "w2");
  // A project whose agents are all gone drops the filter.
  assert.equal(shownProject("w4", p), undefined);
  assert.equal(shownProject(undefined, p), undefined);
});

test("only a long list folds, and open shows it all", () => {
  const list = Array.from({ length: 12 }, (_, i) => i);
  assert.deepEqual(fold(list, false), { shown: [0, 1, 2, 3, 4], more: 7 });
  assert.deepEqual(fold(list, true), { shown: list, more: 0 });
  assert.deepEqual(fold(list.slice(0, 8), false), { shown: list.slice(0, 8), more: 0 });
});

test("under a resting mouse an answered row stays, and a new one comes at the end", () => {
  assert.deepEqual(holdPlaces(["a", "b", "c"], ["b", "c", "d"]), ["a", "b", "c", "d"]);
  // Asked again it is the newest that waits, and still stands where it stood.
  assert.deepEqual(holdPlaces(["a", "b"], ["b", "a"]), ["a", "b"]);
});
