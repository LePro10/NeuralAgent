// One tab at a time: what several tabs of a browser read, change and write back together.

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
