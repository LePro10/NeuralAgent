import assert from "node:assert/strict";
import { test } from "node:test";
import { diskMoved, foldCrumbs, formatSize, linesText, linkedPath, linkedPlace, moveBetween, pathFrom, relativeLinks } from "./model.ts";

test("a folder change knows which way it goes", () => {
  assert.equal(moveBetween("/a", "/a/src"), "in");
  assert.equal(moveBetween("/a/src/routes", "/a"), "out");
  assert.equal(moveBetween("/a/src", "/a/docs"), undefined);
  assert.equal(moveBetween("/a/src", "/a/srcx"), undefined);
  assert.equal(moveBetween(undefined, "/a"), undefined);
});

test("the path folds its middle first, then the project, never its end", () => {
  const w = [100, 60, 60, 60, 90];
  assert.deepEqual(foldCrumbs(w, 370, 40), [0, 0]);
  assert.deepEqual(foldCrumbs(w, 360, 40), [1, 2], "the outermost folder goes first");
  assert.deepEqual(foldCrumbs(w, 300, 40), [1, 3]);
  assert.deepEqual(foldCrumbs(w, 230, 40), [1, 4]);
  assert.deepEqual(foldCrumbs(w, 120, 40), [0, 4], "only where you are");
  assert.deepEqual(foldCrumbs([100, 300], 200, 40), [0, 1]);
  assert.deepEqual(foldCrumbs([400], 200, 40), [0, 0]);
});

test("sizes and lines read as in Finder", () => {
  assert.equal(formatSize(1), "1 byte");
  assert.equal(formatSize(914), "914 bytes");
  assert.equal(formatSize(8_700_000), "8.7 MB");
  assert.equal(formatSize(999_600), "1.0 MB");
  assert.equal(linesText(1), "1 line");
  assert.equal(linesText(12), "12 lines");
});

test("links in a file lead to files beside it, never to the web", () => {
  assert.equal(linkedPath("/p/docs/a.md", "../img/x%20y.png"), "/p/img/x y.png");
  assert.equal(linkedPath("/p/docs/a.md", "./b.md#part"), "/p/docs/b.md");
  assert.equal(linkedPath("/p/docs/a.md", "/etc/hosts"), "/etc/hosts");
  for (const href of ["https://x.dev/a.png", "//x.dev/a.png", "javascript:alert(1)", "data:image/png;base64,x", "#top", ""]) assert.equal(linkedPath("/p/a.md", href), null, href);
});

test("a link in a chat is a file or a folder of the agent's project", () => {
  const file = (path: string, file: string) => ({ path, file });
  assert.deepEqual(linkedPlace("/p", "./src/a.ts"), file("/p/src", "/p/src/a.ts"));
  assert.deepEqual(linkedPlace("/p/", "README.md"), file("/p", "/p/README.md"));
  assert.deepEqual(linkedPlace("/p", "./src/a.ts:42"), file("/p/src", "/p/src/a.ts"));
  assert.deepEqual(linkedPlace("/p", "./src/a.ts:42:7"), file("/p/src", "/p/src/a.ts"));
  assert.deepEqual(linkedPlace("/p", "/p/src/a.ts#L42-L50"), file("/p/src", "/p/src/a.ts"));
  assert.deepEqual(linkedPlace("/p", "../other/b.md"), file("/other", "/other/b.md"));
  assert.deepEqual(linkedPlace("/p", "./docs/"), { path: "/p/docs" });
  assert.deepEqual(linkedPlace("/p", ".."), { path: "/" });
  for (const href of ["https://x.dev/a.ts", "//x.dev", "file:///etc/hosts", "javascript:alert(1)", "mailto:x@y.z", "#top"]) assert.equal(linkedPlace("/p", href), null, href);
});

test("only links to files beside it are touched, and never code", () => {
  assert.equal(relativeLinks("[a](src/a.ts) [b](https://x.dev) [c](#top) [d](../d.md) [e](mailto:x@y.z)"), "[a](./src/a.ts) [b](https://x.dev) [c](#top) [d](../d.md) [e](mailto:x@y.z)");
  assert.equal(relativeLinks("`[a](b)` ![p](p.png)\n```\n[a](b)\n```\n[a](b)"), "`[a](b)` ![p](p.png)\n```\n[a](b)\n```\n[a](./b)");
});

test("an open file is read again when another one is on the computer", () => {
  const shown = { mtime: 10, size: 5 };
  const newer = { mtime: 11, size: 6 };
  assert.equal(diskMoved(shown, shown, null, true), false);
  assert.equal(diskMoved(shown, newer, null, true), true);
  // Changed back to an older version (git checkout): another one all the same.
  assert.equal(diskMoved(shown, { mtime: 9, size: 5 }, null, true), true);
  assert.equal(diskMoved(shown, "gone", null, true), false);
  // A picture that is still being written waits until it is the same in two looks.
  assert.equal(diskMoved(shown, newer, null, false), false);
  assert.equal(diskMoved(shown, { mtime: 12, size: 9 }, newer, false), false);
  assert.equal(diskMoved(shown, newer, "gone", false), false);
  assert.equal(diskMoved(shown, newer, { ...newer }, false), true);
});

test("an agent is told of a file from its own folder", () => {
  assert.equal(pathFrom("/Users/me/shop", "/Users/me/shop/src/a.ts"), "src/a.ts");
  assert.equal(pathFrom("/tmp/shop", "/private/tmp/shop/a.ts"), "a.ts");
  assert.equal(pathFrom("/Users/me/shop", "/Users/me/shop-old/a.ts"), "/Users/me/shop-old/a.ts");
  assert.equal(pathFrom(undefined, "/a/b"), "/a/b");
});
