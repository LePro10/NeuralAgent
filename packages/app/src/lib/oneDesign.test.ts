/** There is one design (D96): nothing picks between two halves any more, and no twin file is left. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const root = new URL("../../../..", import.meta.url).pathname;
const sources = ["packages/ui/ui", "packages/app/src", "apps/web/src", "apps/desktop/src"].flatMap((d) =>
  readdirSync(join(root, d), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => join(root, d, f)),
);

test("no code picks a design", () => {
  assert.ok(sources.length > 300, "the sources are read");
  const left = sources
    .filter((f) => f !== import.meta.filename)
    .filter((f) => /\.fluid\.tsx?$/.test(f) || /\b(byDesign|useDesign|FLUID|DESIGN)\b/.test(readFileSync(f, "utf8")))
    .map((f) => relative(root, f));
  assert.deepEqual(left, []);
});
