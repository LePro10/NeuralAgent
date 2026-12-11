import assert from "node:assert/strict";
import { test } from "node:test";
import { alertsFor, type NotifyScope } from "./notifyScope.ts";

const ME = "phone-1";

test("default: only agents this device drove", () => {
  assert.equal(alertsFor("mine", ME, ME, true), true);
  assert.equal(alertsFor("mine", "other-phone", ME, true), false);
  assert.equal(alertsFor("mine", undefined, ME, true), false, "driven at the computer");
  assert.equal(alertsFor("mine", ME, null, true), false, "this device's id is not known yet");
});

test("all and none ignore who drove it", () => {
  for (const by of [ME, "other-phone", undefined]) {
    assert.equal(alertsFor("all", by, ME, true), true);
    assert.equal(alertsFor("none", by, ME, true), false);
  }
});

test("an older computer that does not say who drove it: as before, except none", () => {
  for (const scope of ["mine", "all"] as NotifyScope[]) assert.equal(alertsFor(scope, undefined, ME, false), true);
  assert.equal(alertsFor("none", undefined, ME, false), false);
});
