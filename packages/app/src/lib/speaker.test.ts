import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { Speaker } from "./speaker.ts";

/** An audio context as WebKit has it: `suspend` needs 100 ms, and until then `resume` says "running" and does nothing. */
class WebKitContext {
  state: AudioContextState = "running";
  currentTime = 0;
  suspend = () =>
    new Promise<void>((ok) =>
      setTimeout(() => {
        this.state = "suspended";
        ok();
      }, 100),
    );
  resume = async () => {
    if (this.state !== "running") this.state = "running";
  };
}
/** Moves the clock and lets promises settle. */
const pass = async (ms: number) => {
  mock.timers.tick(ms);
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

test("a sound that comes while the context goes to rest is heard", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    for (const when of [0, 500, 1010, 1099, 1500, 5000]) {
      const c = new WebKitContext();
      const s = new Speaker(() => c as unknown as AudioContext);
      s.wake();
      await pass(Math.min(when, 1000));
      await pass(Math.max(0, when - 1000));
      let played = 0;
      s.play(() => (played++, 2));
      await pass(150);
      assert.deepEqual([played, c.state], [1, "running"], `${when} ms after the last one`);
      await pass(1500);
      assert.equal(c.state, "running", "not cut off");
      await pass(2000);
      await pass(200);
      assert.equal(c.state, "suspended", "at rest again");
    }
  } finally {
    mock.timers.reset();
  }
});
