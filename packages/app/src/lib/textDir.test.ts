import assert from "node:assert/strict";
import { test } from "node:test";
import { textDir } from "./textDir.ts";

test("a text starts on the side of its first letter, code does not count", () => {
  assert.equal(textDir("The client"), undefined);
  assert.equal(textDir("العربية: client"), "rtl");
  assert.equal(textDir("1. `socket.ts` שומר חיבור"), "rtl");
  assert.equal(textDir("```ts\nconst a = 1;\n```\n\nהסבר"), "rtl");
  assert.equal(textDir("12 🎉"), undefined);
});
