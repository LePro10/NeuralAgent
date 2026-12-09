// Sends `session_seen` for finished agents you have looked at (D97; the rules and timing are in
// seen.ts). An older daemon does not know the request and answers with an error: that is ignored,
// and the agent keeps saying "Done" there.
import type { DaemonClient, Session } from "@neuralagent/protocol";
import { useEffect, useRef, useState } from "react";
import { due, idOfKey, lookedAt, seenKey, track } from "./seen";
import { useWindowState } from "./windowState";

export function useSeen(client: DaemonClient, sessions: Record<string, Session | undefined> | undefined, inView: ReadonlySet<string>) {
  const win = useWindowState();
  const active = win.visible && win.focused;
  const sent = useRef(new Set<string>());
  const since = useRef(new Map<string, number>());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const now = Date.now();
    const list = lookedAt(Object.values(sessions ?? {}).filter((s): s is Session => !!s), inView, active, sent.current);
    since.current = track(since.current, list.map(seenKey), now);
    const { due: ready, wait } = due(since.current, now);
    for (const key of ready) {
      sent.current.add(key);
      since.current.delete(key);
      client.req({ m: "session_seen", p: { id: idOfKey(key) } }).catch(() => {});
    }
    if (wait === null) return;
    const t = setTimeout(() => setTick((n) => n + 1), wait + 20);
    return () => clearTimeout(t);
  }, [client, sessions, inView, active, tick]);
}
