/**
 * The page's audio output, open only around a sound (tested in `speaker.test.ts`). Between two sounds it
 * is suspended: a running context keeps the computer's audio device busy, day and night, for silence.
 *
 * Suspending takes a moment, and in that moment the context still says "running". WebKit answers a
 * `resume()` then with "it runs already" and suspends all the same, and the sound is lost. So whoever
 * wants to play while it goes to rest waits for that to be over, and wakes it up after.
 */
type Ctx = Pick<AudioContext, "state" | "currentTime" | "resume" | "suspend">;

export class Speaker<C extends Ctx = AudioContext> {
  private ctx: C | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Going to rest; null when it is not. */
  private resting: Promise<unknown> | null = null;
  private create: () => C;

  constructor(create: () => C) {
    this.create = create;
  }

  get open(): boolean {
    return this.ctx !== null;
  }

  /** Opens it, or wakes it up. Synchronous when it can be: phones allow it only inside the touch. */
  wake(): C | null {
    try {
      this.ctx ??= this.create();
      const c = this.ctx;
      if (this.resting) void this.resting.then(() => this.resume(c));
      else this.resume(c);
      this.restIn(1);
      return c;
    } catch {
      return null;
    }
  }

  /** `sound` plays (it returns when it ends, on the context's clock). */
  play(sound: (c: C) => number) {
    const c = this.wake();
    if (!c) return;
    // The context's clock stands still while it wakes up, so the sound is not cut off at its start.
    const go = () => this.restIn(sound(c) - c.currentTime + 1);
    if (this.resting) void this.resting.then(go);
    else go();
  }

  private resume(c: C) {
    if (c.state !== "running") void c.resume().catch(() => {});
  }

  private restIn(seconds: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const over = () => void (this.resting = null);
      // (Never for ever, should an engine not answer.)
      const late = new Promise((ok) => setTimeout(ok, 1000));
      this.resting = this.ctx ? Promise.race([this.ctx.suspend(), late]).then(over, over) : null;
    }, seconds * 1000);
  }
}
