import assert from "node:assert/strict";
import { test } from "node:test";
import type { DaemonClient, LayoutNode, Profile, Session, Workspace, WorkspaceLayout } from "@neuralagent/protocol";
import { agentNumbers, agentRows, attention, attentionLabel, canMove, failureKey, focusedAgent, moveWorkspace, nextWanting, rowMark, sortWorkspaces, visibleSessions } from "./attention.ts";

type State = NonNullable<DaemonClient["state"]>;

const profiles = [{ id: "claude", engine: "claude" }] as Profile[];

let n = 0;
const s = (status: Session["status"], extra: Partial<Session> = {}): Session =>
  ({ id: `s${++n}`, workspace_id: "w1", profile_id: "claude", title: `Agent ${n}`, status, status_since: n * 1000, started_at: n * 1000, alive: true, ...extra }) as Session;

const pane = (id: string, session: string) => ({ type: "pane", id, content: { kind: "terminal", session } }) as LayoutNode;
const split = (...children: LayoutNode[]) => ({ type: "split", id: "split", dir: "row", children, sizes: children.map(() => 1) }) as unknown as LayoutNode;
const layout = (tabs: { id: string; root: LayoutNode; zoomed?: string }[], active = tabs[0]!.id) => ({ active_tab: active, tabs }) as unknown as WorkspaceLayout;
const state = (sessions: Session[], layouts: Record<string, WorkspaceLayout> = {}) =>
  ({ sessions: Object.fromEntries(sessions.map((x) => [x.id, x])), profiles, layouts }) as unknown as State;
const ws = (id: string, order: number, pinned = false) => ({ id, name: id, order, pinned }) as Workspace;

test("a workspace row says its most urgent state", () => {
  assert.equal(rowMark([s("done"), s("working"), s("error", { alive: false }), s("waiting")], false), "needs");
  assert.equal(rowMark([s("done"), s("working"), s("error", { alive: false })], false), "failed");
  // Starting up is not working: no ring that comes and goes before the first message.
  assert.equal(rowMark([s("done"), s("starting")], false), "done");
  assert.equal(rowMark([s("starting")], false), undefined);
  assert.equal(rowMark([s("idle"), s("done")], false), "done");
  assert.equal(rowMark([s("idle")], false), undefined);
  assert.equal(rowMark([], false), undefined);
});

test("done only shows while the workspace was not looked at", () => {
  assert.equal(rowMark([s("done")], true), undefined);
  assert.equal(rowMark([s("done"), s("working")], true), "working");
});

test("a dead agent that still says waiting or working says nothing", () => {
  assert.equal(rowMark([s("waiting", { alive: false })], false), undefined);
  assert.equal(rowMark([s("working", { alive: false })], false), undefined);
});

test("pinned workspaces come first, then the given order", () => {
  assert.deepEqual(
    sortWorkspaces([ws("a", 0), ws("b", 1), ws("c", 2, true)]).map((w) => w.id),
    ["c", "a", "b"],
  );
  assert.deepEqual(sortWorkspaces(undefined), []);
});

test("visible sessions are the front tab's panes; a zoomed pane hides its neighbours", () => {
  const two = split(pane("p1", "a"), pane("p2", "b"));
  assert.deepEqual([...visibleSessions(layout([{ id: "t1", root: two }, { id: "t2", root: pane("p3", "c") }]))], ["a", "b"]);
  assert.deepEqual([...visibleSessions(layout([{ id: "t1", root: two }, { id: "t2", root: pane("p3", "c") }], "t2"))], ["c"]);
  assert.deepEqual([...visibleSessions(layout([{ id: "t1", root: two, zoomed: "p2" }]))], ["b"]);
  assert.deepEqual([...visibleSessions(undefined)], []);
});

test("the capsule counts only agents you cannot see", () => {
  const a = s("waiting", { workspace_id: "w1" });
  const b = s("waiting", { workspace_id: "w2" });
  const c = s("error", { workspace_id: "w2", alive: false });
  const d = s("working", { workspace_id: "w2" });
  const st = state([a, b, c, d], { w1: layout([{ id: "t", root: pane("p", a.id) }]), w2: layout([{ id: "t", root: split(pane("p1", b.id), pane("p2", c.id)) }]) });

  // On a page: everyone who wants you is away.
  const page = attention(st, undefined);
  assert.deepEqual(page.all.map((x) => x.id), [a.id, b.id, c.id]);
  assert.deepEqual([page.needs, page.failed], [2, 1]);

  // In w1 with a's pane in front: a is in front of you, so it does not count.
  const w1 = attention(st, "w1");
  assert.deepEqual(w1.away.map((x) => x.id), [b.id, c.id]);
  assert.deepEqual([w1.needs, w1.failed], [1, 1]);

  // In w2 both of its agents are on screen; only a is left.
  assert.deepEqual(attention(st, "w2").away.map((x) => x.id), [a.id]);

  // The Agents page lists them all: nothing is away, but the row still counts them.
  const agents = attention(st, undefined, { inFront: true });
  assert.equal(agents.away.length, 0);
  assert.equal(agents.all.length, 3);
});

test("an agent in a background tab of the shown workspace is still away", () => {
  const a = s("waiting");
  const b = s("idle");
  const st = state([a, b], { w1: layout([{ id: "t1", root: pane("p1", b.id) }, { id: "t2", root: pane("p2", a.id) }]) });
  assert.deepEqual(attention(st, "w1").away.map((x) => x.id), [a.id]);
});

test("waiting agents come before failures; a failure counts until it was seen once", () => {
  const failed = s("error", { alive: false, status_since: 1 });
  const waits = s("waiting", { status_since: 9 });
  const st = state([failed, waits]);
  assert.deepEqual(attention(st, undefined).away.map((x) => x.id), [waits.id, failed.id]);

  const seen = attention(st, undefined, { seenFailures: new Set([failureKey(failed)]) });
  assert.deepEqual(seen.away.map((x) => x.id), [waits.id]);
  assert.equal(seen.all.length, 2);

  // The same agent failing again later is a new failure.
  const again = { ...failed, status_since: 2 };
  assert.equal(attention(state([again]), undefined, { seenFailures: new Set([failureKey(failed)]) }).failed, 1);
  // A waiting agent is never "seen away": it waits until it is answered.
  assert.equal(attention(st, undefined, { seenFailures: new Set([failureKey(waits)]) }).needs, 1);
});

test("the next agent that wants you: every one of them, also two in one wall, then from the start", () => {
  const list = [s("waiting"), s("waiting"), s("waiting")];
  const [a, b, c] = list.map((x) => x.id) as [string, string, string];
  let here: string | undefined;
  assert.deepEqual(Array.from({ length: 7 }, () => (here = nextWanting(list, here)!.id)), [a, b, c, a, b, c, a]);
  // The one in the middle was answered: on to the one after it, not back to the first.
  assert.equal(nextWanting([list[0]!, list[2]!], b, [a, b, c])?.id, c);
  assert.equal(nextWanting([list[0]!, list[1]!], c, [a, b, c])?.id, a);
  assert.equal(nextWanting(list, "elsewhere", [a, b, c])?.id, a);
  // Never the one that one is with already.
  assert.equal(nextWanting([list[0]!], a), undefined);
  assert.equal(nextWanting([], undefined), undefined);
});

test("the capsule's words", () => {
  assert.equal(attentionLabel(1, 0), "1 needs you");
  assert.equal(attentionLabel(2, 0), "2 need you");
  assert.equal(attentionLabel(0, 1), "1 failed");
  assert.equal(attentionLabel(1, 2), "1 needs you · 2 failed");
  assert.equal(attentionLabel(0, 0), "");
});

test("moving a workspace swaps it with its neighbour of the same kind", () => {
  const list = sortWorkspaces([ws("pin", 0, true), ws("a", 1), ws("b", 2), ws("c", 3)]);
  assert.deepEqual(moveWorkspace(list, "b", -1), [{ id: "b", order: 1 }, { id: "a", order: 2 }]);
  assert.deepEqual(moveWorkspace(list, "b", 1), [{ id: "c", order: 2 }, { id: "b", order: 3 }]);
  // Not across the pinned border, and not past the ends.
  assert.deepEqual(moveWorkspace(list, "a", -1), []);
  assert.deepEqual(moveWorkspace(list, "c", 1), []);
  assert.deepEqual(moveWorkspace(list, "nope", 1), []);
  assert.equal(canMove(list, "a", -1), false);
  assert.equal(canMove(list, "a", 1), true);
  assert.equal(canMove(list, "pin", 1), false);
});

test("moving repairs orders that were not a clean 0..n", () => {
  const list = sortWorkspaces([ws("a", 5), ws("b", 5), ws("c", 9)]);
  const patches = moveWorkspace(list, "c", -1);
  const after = sortWorkspaces(list.map((w) => ({ ...w, order: patches.find((p) => p.id === w.id)?.order ?? w.order })));
  assert.deepEqual(after.map((w) => w.id), ["a", "c", "b"]);
});

test("the Agents row counts who waits; a failure is counted apart, and only until it was looked at", () => {
  const [wait, bad] = [s("waiting"), s("error", { alive: false })];
  const st = state([wait, bad, s("working")]);
  const a = attention(st, undefined);
  assert.deepEqual([a.waiting, a.broken], [1, 1]);
  const b = attention(st, undefined, { inFront: true, seenFailures: new Set([failureKey(bad)]) });
  assert.deepEqual([b.waiting, b.broken], [1, 0]);
});

test("a workspace's agents stand in reading order, those without a pane last", () => {
  const [a, b, c, gone] = [s("idle"), s("waiting"), s("done"), s("idle", { alive: false })];
  const l = layout([{ id: "t1", root: split(pane("p1", c.id), pane("p2", a.id)) }]);
  const rows = agentRows(l, [a, b, c, gone], new Set([c.id]));
  assert.deepEqual(rows.map((r) => r.id), [c.id, a.id, b.id]);
  assert.deepEqual(rows.map((r) => r.mark), [undefined, undefined, "needs"]);
  assert.deepEqual(agentRows(undefined, [], new Set()), []);
});

test("agents with one name are numbered through the workspace as they were started, wherever their panes stand", () => {
  const [a, b, c, other] = [s("idle", { title: "Codex" }), s("idle", { title: "codex" }), s("idle", { title: "Codex" }), s("idle", { title: "Codex", workspace_id: "w2" })];
  const l = layout([{ id: "t1", root: pane("p1", b.id) }, { id: "t2", root: split(pane("p2", c.id), pane("p3", a.id)) }]);
  const state = { sessions: Object.fromEntries([a, b, c, other].map((x) => [x.id, x])), layouts: { w1: l } };
  assert.deepEqual([...agentNumbers(state)], [[b.id, 2], [c.id, 3]]);
  assert.equal(agentNumbers(null).size, 0);
});

test("the focused agent is the one whose pane has the keyboard", () => {
  const l = { active_tab: "t1", tabs: [{ id: "t1", focused: "p2", root: split(pane("p1", "x"), pane("p2", "y")) }] } as unknown as WorkspaceLayout;
  assert.equal(focusedAgent(l), "y");
  const empty = { active_tab: "t1", tabs: [{ id: "t1", focused: "p1", root: { type: "pane", id: "p1", content: { kind: "empty" } } }] } as unknown as WorkspaceLayout;
  assert.equal(focusedAgent(empty), undefined);
  assert.equal(focusedAgent(undefined), undefined);
});
