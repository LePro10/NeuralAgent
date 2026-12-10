import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SOUND, isSound, SCORES, scoreLength, SOUNDS } from "./sounds.ts";

const KINDS = ["done", "waiting", "error"] as const;

test("three sets, each with a sound per kind, the neutral one by default", () => {
  assert.deepEqual(SOUNDS.map((s) => s.value), ["glass", "drop", "bell"]);
  assert.equal(DEFAULT_SOUND, "glass");
  assert.ok(isSound("drop") && !isSound("beep") && !isSound(null));
  for (const s of SOUNDS) for (const k of KINDS) assert.ok(SCORES[s.value][k].length > 0, `${s.value}/${k}`);
});

test("every sound is shorter than a second and cannot clip", () => {
  for (const s of SOUNDS)
    for (const k of KINDS) {
      const notes = SCORES[s.value][k];
      assert.ok(scoreLength(notes) < 1, `${s.value}/${k} lasts ${scoreLength(notes)} s`);
      // Worst case: every note at its peak at once (partials add at most 12 %).
      const sum = notes.reduce((a, n) => a + n.peak * 1.12, 0);
      assert.ok(sum < 0.9, `${s.value}/${k} could reach ${sum}`);
    }
});

test("the three kinds of a set do not sound alike", () => {
  for (const s of SOUNDS) {
    const keys = KINDS.map((k) => JSON.stringify(SCORES[s.value][k].map((n) => [n.at, n.f, n.to])));
    assert.equal(new Set(keys).size, 3, s.value);
    // Failed sits lowest.
    const low = (k: (typeof KINDS)[number]) => Math.min(...SCORES[s.value][k].map((n) => Math.min(n.f, n.to ?? n.f)));
    assert.ok(low("error") < low("done") && low("error") < low("waiting"), s.value);
  }
});
