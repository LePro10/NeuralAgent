import assert from "node:assert/strict";
import { test } from "node:test";
import { contactOk, wholeReport } from "./reportDraft.ts";

test("an address nobody can answer to is refused before sending, none is fine", () => {
  for (const ok of ["", "  ", "me@example.com", " me@mail.example.com "]) assert.ok(contactOk(ok), ok);
  for (const bad of ["name.example.com", "me@", "@example.com", "me@example", "a b@example.com"]) assert.ok(!contactOk(bad), bad);
});

test("the preview holds what the person wrote and what the computer adds", () => {
  const r = JSON.parse(wholeReport({ summary: "It stops", details: "after a while", contact: " me@example.com " }, '{"os":"macos"}'));
  assert.deepEqual(r, { summary: "It stops", details: "after a while", contact: "me@example.com", diagnostics: { os: "macos" } });
  assert.equal(JSON.parse(wholeReport({ summary: "x", details: "", contact: "" }, "{}")).contact, null);
});
