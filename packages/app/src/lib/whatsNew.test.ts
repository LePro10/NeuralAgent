import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChangelogEntry } from "./platform.ts";
import { firstRun, hasFeatures, needsNotes, parseSeen, settles, startMoment, tourDone, type Seen, type TourRef } from "./whatsNew.ts";

const entry = (version: string, ...titles: string[]): ChangelogEntry => ({
  version,
  date: "2026-12-01",
  summary: "",
  groups: titles.map((title) => ({ title, items: ["one thing"] })),
});

const LOG = [entry("0.7.1", "Fixed"), entry("0.7.0", "New", "Fixed"), entry("0.6.1", "Improved"), entry("0.6.0", "New")];
const TOURS: TourRef[] = [{ id: "welcome" }, { id: "redesign", since: "0.7.0" }];
const ask = (seen: Seen | null, current: string, more: Partial<Parameters<typeof startMoment>[0]> = {}) =>
  startMoment({ seen, current, changelog: LOG, tours: TOURS, usedBefore: false, ...more });

describe("hasFeatures", () => {
  it("is true only for a release with a New group that has items", () => {
    assert.equal(hasFeatures(entry("1.0.0", "New")), true);
    assert.equal(hasFeatures(entry("1.0.0", "Fixed", "Improved")), false);
    assert.equal(hasFeatures({ ...entry("1.0.0"), groups: [{ title: "New", items: [] }] }), false);
  });
});

describe("startMoment", () => {
  it("welcomes on a first run", () => {
    assert.deepEqual(ask(null, "0.7.0"), { kind: "welcome" });
  });

  it("shows the running version's news to someone who used the app before the record existed", () => {
    const m = ask(null, "0.7.0", { usedBefore: true });
    assert.equal(m.kind, "news");
    if (m.kind !== "news") return;
    assert.deepEqual(m.notes.map((n) => n.version), ["0.7.0"]);
    assert.equal(m.tour, "redesign");
  });

  it("offers the welcome tour to someone who used the app before when the release has no tour of its own", () => {
    const m = ask(null, "0.6.0", { usedBefore: true });
    assert.equal(m.kind === "news" && m.tour, "welcome");
  });

  it("stays quiet for someone who used the app before when the running version only has fixes", () => {
    assert.deepEqual(ask(null, "0.7.1", { usedBefore: true }), { kind: "none" });
  });

  it("shows nothing on the same version or after a downgrade", () => {
    assert.deepEqual(ask({ version: "0.7.0", tours: [] }, "0.7.0"), { kind: "none" });
    assert.deepEqual(ask({ version: "0.7.1", tours: [] }, "0.7.0"), { kind: "none" });
  });

  it("shows nothing after a bug-fix update", () => {
    assert.deepEqual(ask({ version: "0.7.0", tours: [] }, "0.7.1"), { kind: "none" });
    assert.deepEqual(ask({ version: "0.6.0", tours: [] }, "0.6.1"), { kind: "none" });
  });

  it("shows every release in between when one of them has features, newest first", () => {
    const m = ask({ version: "0.6.0", tours: [] }, "0.7.1");
    assert.equal(m.kind, "news");
    if (m.kind !== "news") return;
    assert.deepEqual(m.notes.map((n) => n.version), ["0.7.1", "0.7.0", "0.6.1"]);
    assert.equal(m.tour, "redesign");
  });

  it("does not offer a tour twice, nor one for a release the person already had", () => {
    const again = ask({ version: "0.6.0", tours: ["redesign"] }, "0.7.0");
    assert.equal(again.kind === "news" && again.tour, null);
    const later = startMoment({ seen: { version: "0.7.0", tours: [] }, current: "0.8.0", changelog: [entry("0.8.0", "New"), ...LOG], tours: TOURS, usedBefore: true });
    assert.equal(later.kind === "news" && later.tour, null);
  });

  it("shows nothing without a version or without notes", () => {
    assert.deepEqual(ask({ version: "0.6.0", tours: [] }, ""), { kind: "none" });
    assert.deepEqual(ask({ version: "0.6.0", tours: [] }, "0.7.0", { changelog: [] }), { kind: "none" });
  });
});

describe("the record across starts", () => {
  it("still owes the welcome tour after a first run that closed before the tour, never news", () => {
    // First start: the version is recorded, the tour waits for the first workspace; the app closes.
    const after = firstRun(null, "0.7.0", "welcome");
    // Second start: other keys exist by now (theme, usage notice), so the device looks used before.
    assert.deepEqual(ask(after, "0.7.0", { usedBefore: true }), { kind: "welcome" });
  });

  it("gives an owed welcome tour, and nothing else, when an update with features came in between", () => {
    assert.deepEqual(ask(firstRun(null, "0.6.0", "welcome"), "0.7.0", { usedBefore: true }), { kind: "welcome" });
  });

  it("never brings a finished or skipped tour back by itself", () => {
    const done = tourDone(firstRun(null, "0.7.0", "welcome"), "welcome");
    assert.deepEqual(done, { version: "0.7.0", tours: ["welcome"], owed: [] });
    assert.deepEqual(ask(done, "0.7.0", { usedBefore: true }), { kind: "none" });
    // Even a record that lost its version (an older build wrote only the tour).
    assert.deepEqual(ask({ version: null, tours: ["welcome"] }, "0.7.1"), { kind: "none" });
  });

  it("keeps what it knows when a tour is done before any version was recorded", () => {
    assert.deepEqual(tourDone(null, "redesign"), { version: null, tours: ["redesign"], owed: [] });
    assert.deepEqual(firstRun({ version: "0.6.0", tours: ["x"], owed: ["welcome"] }, "0.7.0", "welcome"), { version: "0.7.0", tours: ["x"], owed: ["welcome"] });
  });

  it("reads old, partial and broken records", () => {
    assert.equal(parseSeen(null), null);
    assert.equal(parseSeen("{oops"), null);
    assert.equal(parseSeen("null"), null);
    assert.deepEqual(parseSeen('{"version":"0.6.0","tours":["welcome",3]}'), { version: "0.6.0", tours: ["welcome"], owed: [] });
    assert.deepEqual(parseSeen('{"version":7,"owed":["welcome"]}'), { version: null, tours: [], owed: ["welcome"] });
  });
});

describe("needsNotes", () => {
  const needs = (seen: Seen | null, current: string, usedBefore = false) => needsNotes({ seen, current, tours: TOURS, usedBefore });
  it("does not fetch the notes for a first run, an owed tour or the same version", () => {
    assert.equal(needs(null, "0.7.0"), false);
    assert.equal(needs(firstRun(null, "0.6.0", "welcome"), "0.7.0", true), false);
    assert.equal(needs({ version: "0.7.0", tours: [] }, "0.7.0", true), false);
    assert.equal(needs({ version: "0.7.1", tours: [] }, "0.7.0", true), false);
  });

  it("fetches them after an update and for someone who used the app before the record existed", () => {
    assert.equal(needs({ version: "0.6.0", tours: [] }, "0.7.0"), true);
    assert.equal(needs(null, "0.7.0", true), true);
  });
});

describe("settles", () => {
  it("does not record an update whose notes could not be loaded", () => {
    assert.equal(settles({ version: "0.6.0", tours: [] }, "0.7.0", []), false);
    assert.equal(settles({ version: "0.6.0", tours: [] }, "0.7.0", LOG), true);
    assert.equal(settles(null, "0.7.0", []), true);
    assert.equal(settles({ version: "0.7.0", tours: [] }, "0.7.0", []), true);
  });

  it("does not record the update of someone who used the app before the record existed while the notes are out of reach", () => {
    // 0.6.0 had no record, only older keys: the first 0.7.0 start offline must leave the news for later.
    assert.equal(settles(null, "0.7.0", [], true), false);
    assert.equal(settles(null, "0.7.0", LOG, true), true);
  });
});
