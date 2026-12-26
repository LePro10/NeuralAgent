import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { SECTION_IDS } from "../../lib/settingsRoute.ts";
import { GROUPS, ROWS, SECTIONS, awakeWaitingNote, matches, powerRowsMissing, searchSettings } from "./searchIndex.ts";

test("every section id has exactly one entry, in a known group", () => {
  assert.deepEqual([...SECTIONS.map((s) => s.id)].sort(), [...SECTION_IDS].sort());
  const groups = new Set(GROUPS.map((g) => g.id));
  for (const s of SECTIONS) assert.ok(groups.has(s.group), s.id);
});

test("every indexed row belongs to a section and has a unique anchor there", () => {
  const seen = new Set<string>();
  for (const r of ROWS) {
    assert.ok((SECTION_IDS as readonly string[]).includes(r.section), r.label);
    const key = `${r.section}/${r.anchor}`;
    assert.ok(!seen.has(key), key);
    seen.add(key);
  }
});

test("matching needs every word, in any case, and nothing matches an empty query", () => {
  assert.ok(matches("Keep AWAKE", "Keep the computer awake"));
  assert.ok(!matches("keep discord", "Keep the computer awake"));
  assert.ok(!matches("   ", "anything"));
  assert.ok(matches("what's new", "What’s new"));
});

test("search finds sections by title, keyword and group", () => {
  assert.deepEqual(searchSettings("discord").sections.map((s) => s.id), ["discord"]);
  assert.ok(searchSettings("zoom").sections.some((s) => s.id === "appearance"));
  assert.deepEqual(searchSettings("this computer").sections.map((s) => s.id), ["remote", "system", "discord"]);
  // Neural is shelved: nothing leads to what is not shown.
  assert.deepEqual(searchSettings("voice").sections.map((s) => s.id), ["voice"]);
  for (const q of ["hey neural", "wake word", "orchestrator", "earpiece"]) assert.deepEqual(searchSettings(q), { sections: [], rows: [] }, q);
});

test("search finds rows that live inside a section", () => {
  const hit = (q: string) => searchSettings(q).rows.map((r) => `${r.section}/${r.anchor}`);
  assert.ok(hit("keep awake").includes("system/keep-awake"));
  assert.ok(hit("terminal").includes("agents/claude-view"));
  assert.ok(hit("tour").includes("about/tour"));
  assert.ok(hit("glow").includes("appearance/light"));
  assert.ok(hit("ai light").includes("appearance/light"));
  assert.deepEqual(hit("deny"), ["appearance/allow-button"]);
  assert.ok(hit("button order").includes("appearance/allow-button"));
  assert.ok(hit("fingerprint").includes("remote/key"));
  assert.ok(hit("qr").includes("remote/pair"));
  assert.ok(hit("wallpaper").includes("appearance/wallpaper"));
  assert.ok(hit("alert sound").includes("notifications/sound"));
});

test("sections that are not on this device are left out", () => {
  const r = searchSettings("permissions", ["appearance", "about"]);
  assert.deepEqual(r.sections, []);
  assert.deepEqual(r.rows, []);
});

test("a row its section does not draw right now is not found", () => {
  const hit = (without?: string[]) => searchSettings("dictate", undefined, without).rows.map((r) => r.anchor);
  assert.ok(hit().includes("dictation"));
  assert.ok(!hit(["voice/dictation"]).includes("dictation"));
});

test("every indexed row is a row a section really draws (its anchor is in a panel's source)", () => {
  const dir = new URL(".", import.meta.url);
  const source = readdirSync(dir)
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => readFileSync(new URL(f, dir), "utf8"))
    .join("\n");
  for (const r of ROWS) {
    const drawn = source.includes(`data-setting="${r.anchor}"`) || source.includes(`anchor="${r.anchor}"`);
    assert.ok(drawn, `${r.section}/${r.anchor} ("${r.label}") is in the search index but no panel draws it`);
  }
});

test("screen corners are found where the screen has some", () => {
  const hit = (touch: boolean) => searchSettings("corner", undefined, undefined, touch).rows.map((r) => r.anchor);
  assert.deepEqual(hit(true), ["screen-corners"]);
  assert.deepEqual(hit(false), []);
});

test("search does not lead to a row of System that is not drawn", () => {
  const rows = (q: string, ...at: Parameters<typeof powerRowsMissing>) => searchSettings(q, undefined, powerRowsMissing(...at)).rows.map((r) => r.anchor);
  const settings = { keep_awake: "while_working", awake_waiting: true } as const;
  assert.ok(rows("waits for you", settings).includes("awake-waiting"));
  assert.ok(!rows("waits for you", { ...settings, keep_awake: "off" }).includes("awake-waiting"));
  assert.ok(!rows("waits for you", { keep_awake: "while_working" }).includes("awake-waiting"));
});

test("the row about a waiting agent says when it does nothing", () => {
  assert.match(awakeWaitingNote("while_working"), /paired phone.*battery below 20%/);
  assert.match(awakeWaitingNote("while_working_on_power"), /paired phone.*only on power/);
  assert.doesNotMatch(awakeWaitingNote("while_working_on_power"), /battery/);
});
