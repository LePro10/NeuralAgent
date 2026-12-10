// Sending a file to the computer in pieces: the Files explorer's uploads (api.ts `uploadInto`) and
// chat attachments once the computer takes them in pieces (claude/files.ts). Pure (the request is
// passed in), so it is tested without a daemon: lib/upload.test.ts.
//
// - Pieces of 512 KiB, each read from the file when it is sent (`File.slice`): a 1 GB file never
//   sits in memory, on the phone or on the way.
// - A steady pace. The relay closes a connection that sends more than 256 MiB within 10 s
//   (crates/na-relay/src/hub.rs, BURST_BYTES) and a piece travels as about 1.8 times its size
//   (base64 in JSON, sealed, base64 again), so about 14 MiB/s of file would trip it.
//   UPLOAD_RATE keeps well under that, whatever else the connection carries.
// - A lost connection (a phone switching networks) sends the piece again once it is back. When
//   the piece had arrived before the answer was lost, the computer refuses it as out of order
//   ("conflict"): the upload then goes on with the next piece. Older computers that do not know
//   repeated pieces resume the same way.
import { CHUNK, bytesToB64, chunksOf, formatSize } from "./model.ts";

/** "120 MB of 300 MB · 40%". */
export const uploadWords = (done: number, total: number) => `${formatSize(done)} of ${formatSize(total)} · ${total ? Math.floor((done / total) * 100) : 100}%`;

/** At most this many bytes of the file per second (about 150 MB per 10 s on the wire). */
export const UPLOAD_RATE = 8 * 1024 * 1024;
/** How often one piece is tried again after the connection was lost. */
const RETRIES = 6;

/** Thrown when an upload is stopped (Cancel). */
export class UploadStopped extends Error {
  constructor() {
    super("Upload stopped");
    this.name = "UploadStopped";
  }
}

/** The connection went away before the answer came (no answer from the computer at all). */
export const isLost = (e: unknown) => e instanceof Error && !(e instanceof UploadStopped) && !("code" in e);
const isConflict = (e: unknown) => !!e && typeof e === "object" && (e as { code?: unknown }).code === "conflict";

export interface Piece {
  offset: number;
  /** Base64. */
  data: string;
  last: boolean;
}

export interface SendOptions {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  /** Bytes of the file per second. @default UPLOAD_RATE */
  rate?: number;
  chunk?: number;
  /** For tests: a clock and a pause. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Sends `blob` piece by piece through `send` (one request per piece, in order) and resolves with
 * the last piece's answer.
 */
export async function sendInPieces<R>(blob: Blob, send: (p: Piece) => Promise<R>, opts: SendOptions = {}): Promise<R> {
  const { rate = UPLOAD_RATE, chunk = CHUNK, now = () => Date.now(), sleep = pause, signal, onProgress } = opts;
  const pieces = chunksOf(blob.size, chunk);
  if (pieces.length === 0) pieces.push([0, 0]);
  const t0 = now();
  let sent = 0;
  let answer: R | undefined;
  for (let i = 0; i < pieces.length; i++) {
    const [offset, len] = pieces[i]!;
    const last = i === pieces.length - 1;
    if (signal?.aborted) throw new UploadStopped();
    // The pace: this piece may leave once the ones before it would have at `rate`.
    const due = t0 + (sent / rate) * 1000;
    if (due > now()) await sleep(due - now());
    if (signal?.aborted) throw new UploadStopped();
    const data = bytesToB64(new Uint8Array(await blob.slice(offset, offset + len).arrayBuffer()));
    let resent = false;
    for (let attempt = 0; ; attempt++) {
      try {
        answer = await send({ offset, data, last });
        break;
      } catch (e) {
        if (signal?.aborted) throw new UploadStopped();
        // Sent again after a lost answer and refused as out of order: it had arrived. Go on
        // with the next piece (the last piece has nothing after it: its answer is needed).
        if (resent && isConflict(e) && !last) break;
        if (!isLost(e) || attempt >= RETRIES) throw e;
        resent = true;
        // The request itself waits for the connection to come back; a short breath first.
        await sleep(Math.min(8000, 500 * 2 ** attempt));
      }
    }
    sent += len;
    onProgress?.(offset + len, blob.size);
  }
  return answer as R;
}
