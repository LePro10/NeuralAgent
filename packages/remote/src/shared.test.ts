// The tab whose turn it is sees what the tab before it wrote, also when localStorage is late.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { localStore } from "./shared.ts";

const values = new Map<string, string>();
const notes = new Map<string, string>();
const store = localStore("t:");

/** Just enough IndexedDB for one key-value store. */
const indexedDB = {
  open() {
    const later = (f: () => void) => setTimeout(f, 1);
    const db = {
      close() {},
      transaction() {
        const tx: any = {
          objectStore: () => ({
            get: (k: string) => ({ result: notes.get(k) }),
            put: (v: string, k: string) => (notes.set(k, v), {}),
          }),
        };
        later(() => tx.oncomplete());
        return tx;
      },
    };
    const r: any = { result: db };
    later(() => r.onsuccess());
    return r;
  },
};

beforeEach(() => {
  values.clear();
  notes.clear();
  Object.assign(globalThis, {
    indexedDB,
    localStorage: { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => void values.set(k, v), removeItem: (k: string) => void values.delete(k) },
  });
});

test("a value that is still on its way from another tab is waited for", async () => {
  await store.set("account", "old");
  await store.set("account", "new");
  values.set("t:account", "old"); // what this tab's process still sees
  setTimeout(() => values.set("t:account", "new"), 60);
  assert.equal(await store.get("account"), "old");
  assert.equal(await store.latest!("account"), "new");
});

test("so is a sign-out", async () => {
  await store.set("account", "old");
  await store.set("account", null);
  values.set("t:account", "old");
  setTimeout(() => values.delete("t:account"), 60);
  assert.equal(await store.latest!("account"), null);
});

test("a value written without a note counts after a while, and is only waited for once", async () => {
  await store.set("account", "noted");
  values.set("t:account", "from an older page");
  assert.equal(await store.latest!("account"), "from an older page");
  const start = Date.now();
  assert.equal(await store.latest!("account"), "from an older page");
  assert.ok(Date.now() - start < 500);
});

test("a first start and a browser without IndexedDB take what is there", async () => {
  values.set("t:account", "from the version before");
  assert.equal(await store.latest!("account"), "from the version before");
  Object.assign(globalThis, { indexedDB: undefined });
  await store.set("account", "x");
  assert.equal(await store.latest!("account"), "x");
});

test("the note does not carry the value", async () => {
  await store.set("account", "secret");
  assert.ok(![...notes.values()].some((n) => n.includes("secret")));
});
