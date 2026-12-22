// Test helper (not shipped: only the tests import it): a protocol client on a world's transport.
import type { DemoView, DemoWorld } from "../api.ts";

export interface Probe {
  msgs: any[];
  req(m: string, p?: unknown, ms?: number): Promise<any>;
  until(pred: () => boolean, ms?: number): Promise<void>;
  close(): void;
}

/** Only says what hung. Never a measure of speed: 60 ms of work take seconds on a busy machine. */
const HUNG = 30_000;

const tick = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Open connections; each answers once everything sent to it so far has arrived. */
const probes = new Set<() => Promise<void>>();

/** Lets things happen, then waits until every connection has everything (messages arrive one by one). */
export async function settle(ms = 12): Promise<void> {
  await tick(ms);
  await Promise.all([...probes].map((arrived) => arrived()));
}

/** Open a connection, say hello, subscribe and wait for the snapshot. */
/** `drive`: virtual time moves on while a request waits (handlers that sleep on the world clock). */
export async function open(w: DemoWorld, view: DemoView = "desk", drive = false): Promise<Probe> {
  const tr = await w.connect(view);
  const msgs: any[] = [];
  const pending = new Map<number, (m: any) => void>();
  const pongs = new Map<number, () => void>();
  let id = 1;
  tr.onmessage = (t: string) => {
    const m = JSON.parse(t);
    if (m.t === "pong") return pongs.get(m.at)?.();
    msgs.push(m);
    if (m.t === "res") pending.get(m.id)?.(m);
  };
  const until = async (pred: () => boolean, ms = HUNG) => {
    const t0 = Date.now();
    while (!pred()) {
      if (Date.now() - t0 > ms) throw new Error("timed out waiting");
      await tick(4);
    }
  };
  const req = (m: string, p?: unknown, ms = HUNG) =>
    new Promise<any>((resolve, reject) => {
      const i = id++;
      const timer = setTimeout(() => {
        clearInterval(pump);
        reject(new Error(`no answer to ${m}`));
      }, ms);
      const pump = drive ? setInterval(() => void w.clock.advance(500), 8) : 0;
      pending.set(i, (r) => {
        clearTimeout(timer);
        clearInterval(pump);
        resolve(r);
      });
      tr.send(JSON.stringify({ t: "req", id: i, req: p === undefined ? { m } : { m, p } }));
    });
  tr.send(JSON.stringify({ t: "hello", v: 1, client: { kind: view === "desk" ? "desktop" : "web", name: "test" } }));
  tr.send(JSON.stringify({ t: "sub" }));
  await until(() => msgs.some((m) => m.t === "snapshot"));
  let pings = 0;
  const arrived = () =>
    new Promise<void>((done) => {
      const at = ++pings;
      pongs.set(at, done);
      tr.send(JSON.stringify({ t: "ping", at }));
    });
  probes.add(arrived);
  tr.onclose = () => probes.delete(arrived);
  const close = () => (probes.delete(arrived), tr.close());
  return { msgs, req, until, close };
}

export const snapshotOf = (p: Probe) => p.msgs.find((m) => m.t === "snapshot").state;
