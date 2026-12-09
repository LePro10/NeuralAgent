import assert from "node:assert/strict";
import { test } from "node:test";
import {
  closeSettings,
  matchesQuery,
  MOVED_TO_SETTINGS,
  openSettings,
  requestSettingsSection,
  resolveSection,
  SECTION_IDS,
  SECTION_MOVED,
  takeSettingsAnchor,
  takeSettingsSection,
  useSettingsRoute,
} from "./settingsRoute.ts";

test("old Remote and MCP routes map to Settings sections", () => {
  assert.equal(MOVED_TO_SETTINGS.__remote, "remote");
  assert.equal(MOVED_TO_SETTINGS.__mcp, "mcp");
  assert.equal(MOVED_TO_SETTINGS.__history, undefined);
});

test("every section id of the old Settings still lands on a section", () => {
  // The section list before the regrouping (D71).
  const old = ["appearance", "notifications", "remote", "neural", "voice", "calls", "agents", "profiles", "mcp", "workspaces", "system", "discord", "advanced", "updates", "privacy", "about"];
  for (const id of old) {
    const to = resolveSection(id);
    assert.ok(to, id);
    assert.ok((SECTION_IDS as readonly string[]).includes(to.section), id);
  }
  assert.deepEqual(resolveSection("updates"), { section: "about", anchor: "updates" });
  assert.deepEqual(resolveSection("advanced"), { section: "system", anchor: "keep-awake" });
  assert.deepEqual(resolveSection("mcp"), { section: "mcp" });
  assert.deepEqual(resolveSection("__remote"), { section: "remote" });
});

test("an alias never shadows a real section, and always points at one", () => {
  for (const [from, to] of Object.entries(SECTION_MOVED)) {
    assert.ok(!(SECTION_IDS as readonly string[]).includes(from), from);
    assert.ok((SECTION_IDS as readonly string[]).includes(to.section), from);
  }
  assert.equal(resolveSection("nope"), null);
  assert.equal(resolveSection(null), null);
});

test("a section request is taken once", () => {
  assert.equal(takeSettingsSection(), null);
  requestSettingsSection("mcp");
  assert.equal(takeSettingsSection(), "mcp");
  assert.equal(takeSettingsSection(), null);
});

test("a request for a moved section asks for the new one and its row", () => {
  requestSettingsSection("updates");
  assert.equal(takeSettingsSection(), "about");
  assert.equal(takeSettingsAnchor(), "updates");
  assert.equal(takeSettingsAnchor(), null);
  requestSettingsSection("system", "service");
  assert.equal(takeSettingsSection(), "system");
  assert.equal(takeSettingsAnchor(), "service");
});

test("a request opens Settings; closing keeps nothing pending", () => {
  closeSettings();
  assert.equal(useSettingsRoute.getState().open, false);
  requestSettingsSection("privacy");
  assert.equal(useSettingsRoute.getState().open, true);
  takeSettingsSection();
  closeSettings();
  openSettings();
  assert.equal(useSettingsRoute.getState().open, true);
  assert.equal(takeSettingsSection(), null);
  closeSettings();
});

test("settings search matches every word, any case", () => {
  const discord = "Discord rich presence status tokens streak";
  assert.ok(matchesQuery("", discord));
  assert.ok(matchesQuery("  Rich  ", discord));
  assert.ok(matchesQuery("discord streak", discord));
  assert.ok(!matchesQuery("discord sleep", discord));
});
