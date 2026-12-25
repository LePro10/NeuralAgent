import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkspaceLayout } from "@neuralagent/protocol";
import { deskPlaceOf, phonePlaceOf } from "./handover.ts";
import { PAGE } from "./pages.ts";

const layout: WorkspaceLayout = {
  active_tab: "t2",
  tabs: [
    { id: "t1", title: "A", focused: "p0", root: { type: "pane", id: "p0", content: { kind: "terminal", session: "s0" } } },
    {
      id: "t2",
      title: "B",
      focused: "p2",
      root: {
        type: "split",
        id: "x",
        dir: "row",
        sizes: [0.4, 0.3, 0.3],
        children: [
          { type: "pane", id: "p1", content: { kind: "terminal", session: "s1" } },
          { type: "pane", id: "p2", content: { kind: "terminal", session: "s2" } },
          { type: "pane", id: "p3", content: { kind: "empty" } },
        ],
      },
    },
  ],
};
const focus = (id: string): WorkspaceLayout => ({ ...layout, tabs: layout.tabs.map((t) => (t.id === "t2" ? { ...t, focused: id } : t)) });

test("made narrow: the agent with the keyboard stays on screen", () => {
  assert.deepEqual(phonePlaceOf({ page: "w1", layout }), { tab: "agents", stack: [{ k: "agent", sid: "s2" }] });
  assert.deepEqual(phonePlaceOf({ page: "w1", layout: focus("p1") }).stack, [{ k: "agent", sid: "s1" }]);
});

test("made narrow: a pane without an agent is its project, a page its page", () => {
  assert.deepEqual(phonePlaceOf({ page: "w1", layout: focus("p3") }), { tab: "projects", stack: [{ k: "project", id: "w1" }] });
  assert.deepEqual(phonePlaceOf({ page: "w1" }), { tab: "projects", stack: [{ k: "project", id: "w1" }] });
  assert.deepEqual(phonePlaceOf({ page: PAGE.usage }), { tab: "settings", stack: [{ k: "usage" }] });
  assert.deepEqual(phonePlaceOf({ page: null }), { tab: "agents", stack: [] });
  assert.deepEqual(phonePlaceOf({ page: PAGE.agents }), { tab: "agents", stack: [] });
});

test("Settings lies over the page: it is what one looks at", () => {
  assert.deepEqual(phonePlaceOf({ page: "w1", layout, settings: "voice" }), { tab: "settings", stack: [{ k: "section", id: "voice" }] });
});

test("made wide: the way back", () => {
  for (const place of [
    { page: "w1", layout },
    { page: "w1", layout: focus("p3") },
    { page: PAGE.usage },
    { page: PAGE.agents },
    { page: "w1", settings: "voice" },
  ]) {
    const back = deskPlaceOf(phonePlaceOf(place));
    if (place.settings) assert.deepEqual(back, { settings: "voice" });
    else if (place.layout === layout) assert.deepEqual(back, { agent: "s2" });
    else assert.deepEqual(back, { page: place.page });
  }
  assert.deepEqual(deskPlaceOf({ tab: "projects", stack: [{ k: "project", id: "w1" }, { k: "files", ws: "w1", path: "/x" }] }), { page: "w1" });
  assert.deepEqual(deskPlaceOf({ tab: "settings", stack: [] }), { settings: null });
  assert.equal(deskPlaceOf({ tab: "projects", stack: [] }), null);
  assert.equal(deskPlaceOf({ tab: "projects", stack: [{ k: "files", ws: "home" }] }), null);
});
