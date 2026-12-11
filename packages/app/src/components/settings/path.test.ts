import assert from "node:assert/strict";
import { test } from "node:test";
import { pathPieces, tildePath } from "./path.ts";

test("the home folder reads as ~", () => {
  assert.equal(tildePath("/Users/ann/.local/bin/claude"), "~/.local/bin/claude");
  assert.equal(tildePath("/home/bob/code"), "~/code");
  assert.equal(tildePath("C:\\Users\\Cy\\bin\\codex.exe"), "~\\bin\\codex.exe");
  assert.equal(tildePath("/Users/ann"), "~");
  assert.equal(tildePath("/opt/Users/ann/x"), "/opt/Users/ann/x");
  assert.equal(tildePath("/private/tmp/ws"), "/private/tmp/ws");
});

test("a path breaks after a slash or a space, never inside a name", () => {
  assert.deepEqual(pathPieces("~/.local/bin/claude"), ["~/", ".local/", "bin/", "claude"]);
  assert.deepEqual(pathPieces("npx -y @scope/server"), ["npx ", "-y ", "@scope/", "server"]);
  assert.deepEqual(pathPieces("~\\bin\\codex.exe"), ["~\\", "bin\\", "codex.exe"]);
  assert.deepEqual(pathPieces("/"), ["/"]);
  assert.deepEqual(pathPieces(""), []);
  assert.equal(pathPieces("/a b/c//d").join(""), "/a b/c//d");
});
