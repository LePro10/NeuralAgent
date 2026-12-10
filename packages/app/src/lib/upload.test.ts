import assert from "node:assert/strict";
import { test } from "node:test";
import { UploadStopped, isLost, sendInPieces, uploadWords, type Piece } from "../components/files/upload.ts";

const blob = (n: number) => new Blob([new Uint8Array(n).map((_, i) => i % 251)]);
const lost = () => new Error("The connection to the computer was lost. Try again.");
const conflict = () => Object.assign(new Error("The upload lost a piece; try again"), { code: "conflict" });
/** A fake clock: `sleep` moves it; nothing really waits. */
function clock() {
  let t = 0;
  const slept: number[] = [];
  return { now: () => t, sleep: async (ms: number) => void (slept.push(ms), (t += ms)), slept };
}

test("sends every piece in order, the last one marked, with progress", async () => {
  const got: Piece[] = [];
  const seen: number[] = [];
  const c = clock();
  const r = await sendInPieces(blob(2500), async (p) => (got.push(p), p.offset), { chunk: 1000, ...c, onProgress: (d) => seen.push(d) });
  assert.deepEqual(got.map((p) => [p.offset, p.last]), [[0, false], [1000, false], [2000, true]]);
  assert.equal(Buffer.from(got[2]!.data, "base64").length, 500);
  assert.deepEqual(seen, [1000, 2000, 2500]);
  assert.equal(r, 2000);
});

test("an empty file is one empty, last piece", async () => {
  const got: Piece[] = [];
  await sendInPieces(blob(0), async (p) => void got.push(p), clock());
  assert.deepEqual(got, [{ offset: 0, data: "", last: true }]);
});

test("keeps a steady pace: the file takes size / rate", async () => {
  const c = clock();
  await sendInPieces(blob(10_000), async () => null, { chunk: 1000, rate: 1000, ...c });
  // Ten pieces of 1000 B at 1000 B/s: the tenth leaves at 9 s.
  assert.equal(c.now(), 9000);
});

test("a lost connection sends the same piece again", async () => {
  const got: number[] = [];
  let fail = true;
  await sendInPieces(blob(3000), async (p) => {
    got.push(p.offset);
    if (p.offset === 1000 && fail) {
      fail = false;
      throw lost();
    }
  }, { chunk: 1000, ...clock() });
  assert.deepEqual(got, [0, 1000, 1000, 2000]);
});

test("a piece that arrived before the answer was lost goes on with the next one", async () => {
  const got: number[] = [];
  let have = 0;
  await sendInPieces(blob(3000), async (p) => {
    got.push(p.offset);
    if (p.offset !== have) throw conflict();
    have += Buffer.from(p.data, "base64").length;
    if (p.offset === 1000 && got.filter((o) => o === 1000).length === 1) throw lost();
  }, { chunk: 1000, ...clock() });
  assert.deepEqual(got, [0, 1000, 1000, 2000]);
  assert.equal(have, 3000);
});

test("out of order without a lost connection is an error", async () => {
  await assert.rejects(sendInPieces(blob(3000), async (p) => {
    if (p.offset === 1000) throw conflict();
  }, { chunk: 1000, ...clock() }), /lost a piece/);
});

test("the computer's own refusal is not retried", async () => {
  let n = 0;
  const tooBig = Object.assign(new Error("This file is too big (1 GB at most)"), { code: "bad_request" });
  await assert.rejects(sendInPieces(blob(3000), async () => {
    n++;
    throw tooBig;
  }, { chunk: 1000, ...clock() }), /too big/);
  assert.equal(n, 1);
});

test("gives up after the connection stays away", async () => {
  let n = 0;
  await assert.rejects(sendInPieces(blob(10), async () => {
    n++;
    throw lost();
  }, clock()), /connection/);
  assert.equal(n, 7);
});

test("Stop ends it between pieces", async () => {
  const stop = new AbortController();
  const got: number[] = [];
  await assert.rejects(
    sendInPieces(blob(3000), async (p) => {
      got.push(p.offset);
      if (p.offset === 1000) stop.abort();
    }, { chunk: 1000, signal: stop.signal, ...clock() }),
    UploadStopped,
  );
  assert.deepEqual(got, [0, 1000]);
  assert.equal(isLost(new UploadStopped()), false);
});

test("progress words", () => {
  assert.equal(uploadWords(0, 0), "0 B of 0 B · 100%");
  assert.match(uploadWords(150 * 1024 * 1024, 300 * 1024 * 1024), /^150(\.0)? MB of 300(\.0)? MB · 50%$/);
});
