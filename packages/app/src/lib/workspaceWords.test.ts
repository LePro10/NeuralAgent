import assert from "node:assert/strict";
import { test } from "node:test";
import { removalText } from "./workspaceWords.ts";

test("removing a workspace says how many running agents end", () => {
  assert.equal(removalText(0), "The folder and its files stay on the computer.");
  assert.match(removalText(1), /^Its running agent ends\./);
  assert.match(removalText(4), /^Its 4 running agents end\. The folder/);
});
