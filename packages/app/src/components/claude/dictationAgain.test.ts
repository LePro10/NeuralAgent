import assert from "node:assert/strict";
import { test } from "node:test";
import { writeDown } from "./useDictation.ts";

test("a recording that could not be written down is sent again as it was", async () => {
  const sent: string[] = [];
  let up = false;
  const client = {
    req: (async (r: { p: { audio: string } }) => {
      sent.push(r.p.audio);
      if (!up) throw new Error("The connection was lost");
      return { text: " Fix the build " };
    }) as never,
  };
  const words: string[] = [];
  const failed: string[] = [];
  let again: (() => Promise<void>) | undefined;
  await writeDown(client, "AAAA", (w) => words.push(w), (m, a) => (failed.push(m), (again = a)));
  assert.deepEqual([words, failed], [[], ["The connection was lost"]]);
  await again!(); // (still down: it can be tried once more)
  assert.equal(failed.length, 2);
  up = true;
  await again!();
  assert.deepEqual(words, ["Fix the build"]);
  assert.deepEqual(sent, ["AAAA", "AAAA", "AAAA"]);
});
