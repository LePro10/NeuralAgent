import assert from "node:assert/strict";
import { test } from "node:test";
import { draftKey, MOST_KEPT, outText, pathOfDraft, readKept, useDrafts, writeKept } from "./drafts.ts";

function storage(limit = Infinity) {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new Error("QuotaExceededError");
      m.set(k, v);
    },
  };
}
const key = draftKey("w1", "/p/a:b.md");

test("a draft outlasts a restart until it is saved or discarded", () => {
  const s = storage();
  s.setItem("something.else", "1");
  writeKept(s, key, { text: "mine", mtime: 5, crlf: true, dirty: true });
  assert.deepEqual(readKept(s), { [key]: { text: "mine", mtime: 5, crlf: true, dirty: true } });
  assert.equal(pathOfDraft(key), "/p/a:b.md");
  writeKept(s, key, undefined);
  assert.deepEqual(readKept(s), {});
});

test("editing without a change is nothing to keep", () => {
  const s = storage();
  writeKept(s, key, { text: "same", mtime: 5, dirty: false });
  assert.deepEqual(readKept(s), {});
});

test("one that is too big leaves the others, and no older version of itself", () => {
  const s = storage(200);
  writeKept(s, key, { text: "short", mtime: 5, dirty: true });
  writeKept(s, draftKey("w1", "/p/other"), { text: "o", mtime: 1, dirty: true });
  writeKept(s, key, { text: "x".repeat(500), mtime: 5, dirty: true });
  assert.deepEqual(Object.keys(readKept(s)), [draftKey("w1", "/p/other")]);
});

test("drafts leave room for what else the page keeps", () => {
  const s = storage();
  const half = "x".repeat(MOST_KEPT / 2 - 100);
  for (const n of [1, 2, 3]) writeKept(s, draftKey("w1", `/p/${n}`), { text: half, mtime: 1, dirty: true });
  assert.deepEqual(Object.keys(readKept(s)), [draftKey("w1", "/p/1"), draftKey("w1", "/p/2")]);
  // Written again, it is not counted twice.
  writeKept(s, draftKey("w1", "/p/2"), { text: `${half}y`, mtime: 1, dirty: true });
  assert.equal(readKept(s)[draftKey("w1", "/p/2")]?.text.length, half.length + 1);
});

test("what cannot be read is left out", () => {
  const s = storage();
  s.setItem("neuralagent.draft:w1:/x", "{half");
  assert.deepEqual(readKept(s), {});
});

test("line ends stay the file's own", () => {
  assert.equal(outText({ text: "a\nb\r\n", mtime: 0, crlf: true, dirty: true }), "a\r\nb\r\n");
  assert.equal(outText({ text: "a\nb", mtime: 0, dirty: true }), "a\nb");
});

test("the store holds one per file", () => {
  const { set } = useDrafts.getState();
  set(key, { text: "a", mtime: 1, dirty: true });
  set(draftKey("w1", "/p/2"), { text: "b", mtime: 1, dirty: true });
  set(key, undefined);
  assert.deepEqual(Object.keys(useDrafts.getState().all), [draftKey("w1", "/p/2")]);
});
