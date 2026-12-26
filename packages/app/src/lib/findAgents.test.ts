import assert from "node:assert/strict";
import { test } from "node:test";
import type { CatalogEntry } from "@neuralagent/protocol";
import { codingAgents, installable } from "./profiles.ts";

const entry = (id: string, installed: boolean, install?: string) => ({ id, name: id, installed, install }) as CatalogEntry;

test("a computer without a coding agent is known as one: the plain terminal is none, and before the first look nothing is said", () => {
  const shell = { id: "shell", engine: "shell" };
  const claude = { id: "claude", engine: "claude" };
  assert.equal(codingAgents([shell], [entry("claude", false)]), "none");
  assert.equal(codingAgents([shell], []), "unknown");
  assert.equal(codingAgents([shell], undefined), "unknown");
  assert.equal(codingAgents([claude, shell], [entry("claude", true)]), "some");
  // A profile of one's own counts, whatever the catalog says.
  assert.equal(codingAgents([{ id: "mine", engine: "custom" }, shell], [entry("claude", false)]), "some");
});

test("what is offered first is Claude Code, else the first that can be installed", () => {
  assert.equal(installable([entry("codex", false, "x"), entry("claude", false, "y")])?.id, "claude");
  assert.equal(installable([entry("claude", false), entry("codex", false, "x")])?.id, "codex");
  assert.equal(installable([entry("claude", true, "y")]), undefined);
  assert.equal(installable(undefined), undefined);
});
