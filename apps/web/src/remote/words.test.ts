import assert from "node:assert/strict";
import { test } from "node:test";
import { plain, waitWords } from "./words.ts";

test("too many devices says where to remove one", () => {
  assert.match(plain("too many devices: sign out an old one first"), /Settings → Remote access/);
});
test("what the server says is a sentence", () => {
  assert.equal(plain("this code was used already"), "This code was used already.");
  assert.equal(plain("Show a new code."), "Show a new code.");
});
test("no connection: whose fault, and that it goes on", () => {
  assert.equal(waitWords(false), "This device is not connected to the internet. NeuralAgent keeps trying by itself.");
  assert.match(waitWords(true), /server does not answer\. /);
});
