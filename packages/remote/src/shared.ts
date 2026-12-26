// What the tabs of one browser share: small values in localStorage, and taking turns with them.

/** Small string storage (localStorage on the web, memory in tests). */
export interface Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<void>;
  /** `get` for the tab whose turn it is: what the tab before it wrote, even if that is only just arriving here. */
  latest?(key: string): Promise<string | null>;
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs `f` while no other tab (nor this one) runs something under the same name. Every browser that can
 * make this app's keys has Web Locks; anything else only gets the order within this one tab.
 */
export function exclusive<T>(name: string, f: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (locks) return locks.request(name, f) as Promise<T>;
  const turn = queue.then(f, f);
  queue = turn.catch(() => {});
  return turn;
}

/**
 * localStorage. Each tab may have its own process with its own copy of it, and a value can reach the next tab
 * after the lock does (seen in WebKit). IndexedDB has no such delay, so every write leaves a note there: a
 * fingerprint of the value, which `latest` waits for.
 */
export function localStore(prefix = "na-remote:"): Store {
  const get = async (k: string) => localStorage.getItem(prefix + k);
  return {
    get,
    set: async (k, v) => {
      if (v === null) localStorage.removeItem(prefix + k);
      else localStorage.setItem(prefix + k, v);
      await note(prefix + k, await print(v));
    },
    latest: async (k) => {
      const noted = await note(prefix + k);
      let v = await get(k);
      if (noted === undefined) return v;
      for (const end = Date.now() + ARRIVES_WITHIN; Date.now() < end; v = await get(k)) {
        if ((await print(v)) === noted) return v;
        await new Promise((r) => setTimeout(r, 10));
      }
      // Written without a note, by an older version of this page: that is the value then.
      await note(prefix + k, await print(v));
      return v;
    },
  };
}

const ARRIVES_WITHIN = 2_000;

async function print(v: string | null): Promise<string> {
  if (v === null) return "";
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v)));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/** Reads the note on a key, or writes it. Undefined: there is none, or no (working) IndexedDB. */
function note(key: string, value?: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const done = (v?: string) => (clearTimeout(hangs), resolve(v));
    // Some browsers let it hang now and then; nobody may wait for that with the lock in hand.
    const hangs = setTimeout(done, 2_000);
    try {
      const open = indexedDB.open("neuralagent-shared", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("notes");
      open.onerror = () => done();
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("notes", value === undefined ? "readonly" : "readwrite");
        const r = value === undefined ? tx.objectStore("notes").get(key) : tx.objectStore("notes").put(value, key);
        tx.oncomplete = () => (db.close(), done(value ?? (r.result as string | undefined)));
        tx.onabort = tx.onerror = () => (db.close(), done());
      };
    } catch {
      done();
    }
  });
}
