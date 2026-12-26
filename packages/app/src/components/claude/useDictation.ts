/** Speech to text: records on this device (16 kHz mono PCM), the host's local model transcribes. */
import type { DaemonClient, ModelInfo, TranscribeResult } from "@neuralagent/protocol";
import { useCallback, useEffect, useRef, useState } from "react";

const MAX_SECONDS = 110;
/** The model that writes speech down (`PARAKEET` in crates/na-voice/src/download.rs). */
const SPEECH_MODEL = "parakeet";

function b64(chunks: Int16Array[]): string {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const all = new Uint8Array(n * 2);
  let o = 0;
  for (const c of chunks) {
    all.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), o);
    o += c.byteLength;
  }
  let s = "";
  for (let i = 0; i < all.length; i += 0x8000) s += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Whether the computer can write speech down. Once it can, it is not asked again. */
const hears = new WeakSet<DaemonClient>();
async function canWriteDown(client: DaemonClient): Promise<boolean> {
  if (hears.has(client)) return true;
  // (A daemon that cannot say is asked with the recording itself, as before.)
  const models = await client.req<ModelInfo[]>({ m: "host_models" }).catch(() => null);
  const ready = models?.find((m) => m.id === SPEECH_MODEL)?.installed ?? true;
  if (ready && models) hears.add(client);
  return ready;
}

/**
 * Has a recording written down. When that fails (the line is gone, the service restarts), `failed` gets a way to
 * send the same recording once more: nobody has to say it all again.
 */
export async function writeDown(client: Pick<DaemonClient, "req">, audio: string, done: (words: string) => void, failed: (m: string, again: () => Promise<void>) => void): Promise<void> {
  let words: string;
  try {
    words = (await client.req<TranscribeResult>({ m: "transcribe", p: { audio } })).text.trim();
  } catch (e) {
    return failed((e as Error).message || "Transcription failed", () => writeDown(client, audio, done, failed));
  }
  done(words);
}

export interface DictationTo {
  onText: (t: string) => void;
  onError: (m: string) => void;
  /** The recording could not be written down. `again` sends it once more. */
  onFailed: (m: string, again: () => void) => void;
  /** The words of a recording whose view is gone (another tab, a session that ended). They are never dropped. */
  onLate: (t: string) => void;
  /** The speech model is not on the computer: nothing was recorded. */
  onNoModel: () => void;
}

/** `starting`: from the click until the microphone runs (a permission, a slow device). A click then takes it back. */
export type DictationPhase = "idle" | "starting" | "recording" | "writing";

/** One start: the microphone it opened is closed by whoever ends it, also before it was there. */
interface Take {
  over: boolean;
  stream?: MediaStream;
  ctx?: AudioContext;
  chunks: Int16Array[];
}
function close(take: Take): void {
  take.over = true;
  take.stream?.getTracks().forEach((t) => t.stop());
  if (take.ctx && take.ctx.state !== "closed") void take.ctx.close();
}

export function useDictation(client: DaemonClient, to: DictationTo) {
  const [phase, setPhase] = useState<DictationPhase>("idle");
  const take = useRef<Take | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const here = useRef(true);
  const say = useRef(to);
  say.current = to;
  /** Recordings being written down: one tried again may run beside a new one. */
  const writing = useRef(0);
  const rest = useCallback(() => {
    if (!take.current) setPhase(writing.current ? "writing" : "idle");
  }, []);

  const stop = useCallback(async () => {
    clearTimeout(timer.current);
    const mine = take.current;
    take.current = null;
    if (!mine) return;
    const heard = mine.ctx !== undefined && mine.ctx.state === "running";
    close(mine);
    // (Taken back before it ran: there is nothing to say about it.)
    if (!heard || !mine.chunks.length) return rest(), void (heard && here.current && say.current.onError("Nothing was recorded."));
    const busy = async (work: () => Promise<void>) => {
      writing.current++;
      rest();
      await work().finally(() => writing.current--);
      rest();
    };
    await busy(() =>
      writeDown(
        client,
        b64(mine.chunks),
        (words) => {
          if (words) (here.current ? say.current.onText : say.current.onLate)(words);
          else say.current.onError("Nothing was understood.");
        },
        (m, again) => say.current.onFailed(m, () => void busy(again)),
      ),
    );
  }, [client, rest]);

  const start = useCallback(async () => {
    const mine: Take = { over: false, chunks: [] };
    take.current = mine;
    // Said in the click itself: what follows may ask for a permission or wait for a device.
    setPhase("starting");
    const drop = () => {
      close(mine);
      if (take.current !== mine) return;
      take.current = null;
      rest();
    };
    try {
      if (!(await canWriteDown(client))) return drop(), say.current.onNoModel();
      if (mine.over) return;
      mine.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      if (mine.over) return close(mine);
      const ctx = (mine.ctx = new AudioContext({ latencyHint: "interactive" }));
      await ctx.audioWorklet.addModule(new URL("../../lib/mic-worklet.js", import.meta.url));
      if (mine.over) return;
      const node = new AudioWorkletNode(ctx, "neural-mic");
      node.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer }>) => void (mine.over || mine.chunks.push(new Int16Array(e.data.pcm)));
      ctx.createMediaStreamSource(mine.stream).connect(node);
      await ctx.resume();
      if (mine.over) return;
      setPhase("recording");
      timer.current = setTimeout(() => void stop(), MAX_SECONDS * 1000);
    } catch (e) {
      // (Taken back while it started: the error is that of a microphone nobody wants any more.)
      if (mine.over) return;
      drop();
      say.current.onError((e as Error).name === "NotAllowedError" ? "Microphone access was denied." : "No microphone available.");
    }
  }, [client, stop, rest]);

  const end = useRef(stop);
  end.current = stop;
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      void end.current();
    };
  }, []);

  return { phase, stop: () => void stop(), toggle: () => (phase === "idle" ? void start() : phase === "writing" ? undefined : void stop()) };
}
