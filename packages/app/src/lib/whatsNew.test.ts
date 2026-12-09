import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChangelogEntry } from "./platform.ts";
import { hasFeatures, settles, startMoment, type TourRef } from "./whatsNew.ts";

const entry = (version: string, ...titles: string[]): ChangelogEntry => ({
  version,
  date: "2026-12-01",
  summary: "",
  groups: titles.map((title) => ({ title, items: ["one thing"] })),
});

const LOG = [entry("0.7.1", "Fixed"), entry("0.7.0", "New", "Fixed"), entry("0.6.1", "Improved"), entry("0.6.0", "New")];
const TOURS: TourRef[] = [{ id: "welcome" }, { id: "redesign", since: "0.7.0" }];
const ask = (seen: { version: string | null; tours: string[] } | null, current: string, more: Partial<Parameters<typeof startMoment>[0]> = {}) =>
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

describe("settles", () => {
  it("does not record an update whose notes could not be loaded", () => {
    assert.equal(settles({ version: "0.6.0", tours: [] }, "0.7.0", []), false);
    assert.equal(settles({ version: "0.6.0", tours: [] }, "0.7.0", LOG), true);
    assert.equal(settles(null, "0.7.0", []), true);
    assert.equal(settles({ version: "0.7.0", tours: [] }, "0.7.0", []), true);
  });
});
