import assert from "node:assert/strict";
import { test } from "node:test";
import { pxToRem } from "./containerUnits.ts";

test("lengths of a container query in rem, names and numbers left alone", () => {
  assert.equal(pxToRem("fg-settings (max-width: 440px)"), "fg-settings (max-width: 29.3334rem)");
  assert.equal(pxToRem("(max-width: 380px) or (max-height: 15px)"), "(max-width: 25.3334rem) or (max-height: 1rem)");
  assert.equal(pxToRem("not (width >= 899.5px)"), "not (width >= 59.9666rem)");
  assert.equal(pxToRem("(width <= 440px)"), "(width <= 29.3334rem)");
  assert.equal(pxToRem("na-12px scroll-state(stuck: top)"), "na-12px scroll-state(stuck: top)");
});
