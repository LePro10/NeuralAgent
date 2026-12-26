// Two admin tabs share one sign-in and renew it without the relay taking one of them for a thief.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const storage = new Map<string, string>();
let current = "r0";
let stolen = false;
let n = 0;
const access = new Set<string>();

(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k),
};
/** The relay's rule: the current token renews, any other one ends the sign-in. */
(globalThis as any).fetch = async (path: string, o: any) => {
  await new Promise((r) => setTimeout(r, Math.random() * 10));
  if (path === "/api/auth/refresh") {
    if (stolen || JSON.parse(o.body).refresh !== current) {
      stolen = true;
      return Response.json({ error: "sign in again" }, { status: 401 });
    }
    current = `r${++n}`;
    access.add(`a${n}`);
    return Response.json({ access: `a${n}`, refresh: current, expires_in: 900, device_id: "d", user: {} });
  }
  if (!access.has(o.headers.authorization.slice(7))) return Response.json({ error: "sign in again" }, { status: 401 });
  if (path === "/api/auth/logout") (access.clear(), (stolen = true));
  return Response.json({ user: { id: "u" } });
};

type Api = typeof import("./api.ts");
let tabs = 0;
const tab = () => import(`./api.ts?tab=${++tabs}`) as Promise<Api>;

beforeEach(() => {
  current = "r0";
  stolen = false;
  access.clear();
  storage.set("na-admin", JSON.stringify({ refresh: "r0", device_id: "d" }));
});

test("two admin tabs opened at the same moment stay signed in", async () => {
  const [a, b] = [await tab(), await tab()];
  for (let i = 0; i < 3; i++) await Promise.all([a.restore(), b.restore()]);
  await Promise.all([a.api.session(), b.api.session()]);
  assert.equal(stolen, false);
});

test("signing out in one tab signs the other one out when it next asks", async () => {
  const [a, b] = [await tab(), await tab()];
  await a.restore();
  await b.restore();
  let out = false;
  b.onSignedOut(() => (out = true));
  await a.signOut();
  assert.equal(access.size, 0, "the relay heard it");
  await assert.rejects(b.api.session(), { status: 401 });
  assert.ok(out);
});
