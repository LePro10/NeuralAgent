import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { actionsFor, fillText, stepsOnScreen, tourFor, tourReady, tourRefs, TOURS, WELCOME, type TourDef } from "./tours.ts";
import { startMoment } from "./whatsNew.ts";

const DEMO: TourDef[] = [
  {
    id: "w",
    shell: "desktop",
    waitFor: "#ws",
    steps: [
      { target: "#a", before: "sidebar", title: "A", text: "Press {search} now." },
      { target: ["#b1", "#b2"], title: "B", text: "b" },
      { target: "#c", when: "#c-has-rows", before: "sidebar", title: "C", text: "c" },
      { target: "#d", before: "workspace", title: "D", text: "d" },
    ],
  },
  { id: "w", shell: "phone", steps: [{ target: "#tabs", before: "agents-tab", title: "T", text: "t" }] },
  { id: "news", since: "0.8.0", shell: "desktop", steps: [{ target: "#n", title: "N", text: "n" }] },
];
const on = (...present: string[]) => (sel: string) => present.includes(sel);

describe("tourFor", () => {
  it("picks the tour for the shell", () => {
    assert.equal(tourFor("w", "phone", DEMO)?.steps[0]?.title, "T");
    assert.equal(tourFor("w", "desktop", DEMO)?.steps.length, 4);
    assert.equal(tourFor("news", "phone", DEMO), null);
    assert.equal(tourFor("nope", "desktop", DEMO), null);
  });
});

describe("tourRefs", () => {
  it("lists each tour once, with its release", () => {
    assert.deepEqual(tourRefs(DEMO), [{ id: "w" }, { id: "news", since: "0.8.0" }]);
  });
});

describe("actionsFor", () => {
  it("runs each step's preparation once, in step order", () => {
    assert.deepEqual(actionsFor(DEMO[0]!), ["sidebar", "workspace"]);
    assert.deepEqual(actionsFor(DEMO[2]!), []);
  });
});

describe("tourReady", () => {
  it("waits for its anchor; a tour without one is always ready", () => {
    assert.equal(tourReady(DEMO[0]!, on()), false);
    assert.equal(tourReady(DEMO[0]!, on("#ws")), true);
    assert.equal(tourReady(DEMO[1]!, on()), true);
  });
});

describe("stepsOnScreen", () => {
  it("drops the steps whose target is not on screen and fills the texts", () => {
    const s = stepsOnScreen(DEMO[0]!, on("#a", "#d"), { search: "⌘K" });
    assert.deepEqual(s?.map((x) => x.title), ["A", "D"]);
    assert.equal(s?.[0]?.text, "Press ⌘K now.");
  });

  it("takes the first target of a list that is on screen", () => {
    assert.equal(stepsOnScreen(DEMO[0]!, on("#b2"))?.[0]?.target, "#b2");
    assert.equal(stepsOnScreen(DEMO[0]!, on("#b1", "#b2"))?.[0]?.target, "#b1");
    assert.deepEqual(stepsOnScreen(DEMO[0]!, on("#b2"))?.[0]?.targets, ["#b1", "#b2"]);
  });

  it("shows a step with `when` only while that is on screen too", () => {
    assert.equal(stepsOnScreen(DEMO[0]!, on("#c")), null);
    assert.deepEqual(stepsOnScreen(DEMO[0]!, on("#c", "#c-has-rows"))?.map((x) => x.title), ["C"]);
  });

  it("never returns an empty tour", () => {
    assert.equal(stepsOnScreen(DEMO[0]!, on()), null);
  });

  it("leaves unknown placeholders as they are", () => {
    assert.equal(fillText("{search} and {other}", { search: "Ctrl+K" }), "Ctrl+K and {other}");
  });
});

describe("the shipped tours", () => {
  it("have a welcome tour for each shell, short enough", () => {
    const desk = tourFor(WELCOME, "desktop");
    const phone = tourFor(WELCOME, "phone");
    assert.ok(desk && phone);
    assert.ok(desk.steps.length <= 6, "desktop: at most 6 steps");
    assert.ok(phone.steps.length <= 3, "phone: at most 3 steps");
    for (const s of [...desk.steps, ...phone.steps]) {
      assert.ok(s.title.length <= 32, `short title: ${s.title}`);
      assert.ok((s.text.match(/[.!?](\s|$)/g) ?? []).length <= 2, `one or two sentences: ${s.text}`);
    }
  });

  it("point only at data-tour targets (and the sidebar's Agents row)", () => {
    for (const t of TOURS)
      for (const s of t.steps)
        for (const sel of typeof s.target === "string" ? [s.target] : s.target) assert.match(sel, /^\[data-tour="[\w-]+"\]/);
  });

  it("make the welcome tour the one a first run gets", () => {
    assert.deepEqual(startMoment({ seen: null, current: "0.7.0", changelog: [], tours: tourRefs(), usedBefore: false }), { kind: "welcome" });
    assert.ok(tourRefs().some((r) => r.id === WELCOME && !r.since));
  });
});
