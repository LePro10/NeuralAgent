import assert from "node:assert/strict";
import { test } from "node:test";
import { closesMenu } from "./menuScroll.ts";

const box = (...inside: unknown[]) => ({ contains: (o: unknown) => inside.includes(o) });

test("a right-click menu closes when you scroll its row away, not when a chat follows its text", () => {
  const row = box();
  const list = box(row);
  const chat = box();
  assert.equal(closesMenu(list, row, true), true);
  assert.equal(closesMenu(list, row, false), false);
  assert.equal(closesMenu(chat, row, false), false);
  assert.equal(closesMenu(chat, row, true), false);
  assert.equal(closesMenu(list, null, true), false);
});
