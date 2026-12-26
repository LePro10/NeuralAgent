import assert from "node:assert/strict";
import { test } from "node:test";
import { isLocal, pageSays, wayFrom, went } from "./previewBridge.ts";

test("only the few messages of the preview script are read, whatever a page sends", () => {
  assert.deepEqual(pageSays({ naPreview: 1, url: "http://localhost:3000/a", how: "push" }), { url: "http://localhost:3000/a", how: "push" });
  assert.deepEqual(pageSays({ naPreview: 1, press: true, more: 1 }), { press: true });
  assert.deepEqual(pageSays({ naPreview: 1, key: { code: "KeyK", key: "k", metaKey: true, ctrlKey: "yes" } }), { key: { code: "KeyK", key: "k", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false } });
  for (const x of [null, "x", 1, { url: "http://a.b" }, { naPreview: 1, url: "javascript:alert(1)" }, { naPreview: 1, url: 3 }, { naPreview: 1, key: {} }, { naPreview: 1 }]) assert.equal(pageSays(x), null);
});

test("Back and Forward follow the page, also through its own router", () => {
  let w = wayFrom("/");
  w = went(w, "/a", "push");
  w = went(w, "/b", "push");
  assert.deepEqual(w, { list: ["/", "/a", "/b"], at: 2 });
  w = went(w, "/a", "pop");
  assert.equal(w.at, 1);
  w = went(w, "/b", "pop");
  assert.equal(w.at, 2);
  w = went(w, "/a", "pop");
  // Somewhere else from the middle: what was ahead is gone.
  w = went(w, "/c", "push");
  assert.deepEqual(w, { list: ["/", "/a", "/c"], at: 2 });
  assert.deepEqual(went(w, "/c?x", "replace").list, ["/", "/a", "/c?x"]);
  assert.equal(went(w, "/c", "push"), w);
  // A click on a link to a place in the page comes as "pop" too, and is a new one.
  assert.deepEqual(went(wayFrom("/"), "/#there", "pop"), { list: ["/", "/#there"], at: 1 });
});

test("isLocal", () => {
  for (const u of ["http://localhost:3000/", "http://127.0.0.1/", "https://localhost", "http://[::1]:5173/x"]) assert.ok(isLocal(u), u);
  for (const u of ["http://localhost.example.com/", "https://example.com/", "about:blank"]) assert.ok(!isLocal(u), u);
});

test("a page can only pass on the app's shortcuts, whatever it sends", () => {
  const key = (code: string, mods: object) => pageSays({ naPreview: 1, key: { code, key: "x", ...mods } });
  assert.ok(key("KeyK", { metaKey: true }));
  assert.ok(key("KeyT", { ctrlKey: true, shiftKey: true }));
  assert.equal(key("Enter", {}), null);
  assert.equal(key("KeyY", { metaKey: true }), null);
  assert.equal(key("KeyW", { ctrlKey: true }), null);
});
