/** Changes sent and not yet answered, per computer. */
const coming = new WeakMap<object, object>();

/**
 * Sends `patch` in the whole record, which is how the computer takes its settings. A change still on its way is not
 * in `now` yet: it goes along, or this one would undo it.
 */
export async function sendPatch<T extends object>(to: object, now: T, patch: Partial<T>, send: (all: T) => Promise<unknown>): Promise<void> {
  const on = { ...coming.get(to), ...patch };
  coming.set(to, on);
  try {
    await send({ ...now, ...on });
  } finally {
    if (coming.get(to) === on) coming.delete(to);
  }
}
