// An agent's two faces, its chat and its terminal. The chat stays while its terminal draws its first screen (else
// the pane is empty for that long), then lies behind it, not drawn (onScreen.ts), and is there again as it was left:
// the same line, the same steps open, the same words in its field.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PATIENCE } from "./stageRule.ts";
import { WallFlag } from "./wallShown.ts";

export interface FaceState {
  sid: string | null;
  /** The chat is what one sees. */
  chat: boolean;
  /** It is built, seen or not. */
  kept: boolean;
}

/** What is seen once `chat` is asked for (or its terminal): a chat at once, a terminal not before it is `drawn`. */
export function faceOf(was: FaceState | null, sid: string | null, chat: boolean, drawn = false): FaceState {
  const on = chat && sid !== null;
  if (!was || was.sid !== sid) return { sid, chat: on, kept: on };
  if (on ? was.chat : !was.chat || !drawn) return was;
  return { sid, chat: on, kept: was.kept || on };
}

export interface Face extends FaceState {
  /** The terminal has its first screen. */
  drawn: () => void;
  /** Whether the chat is on screen, for all in it that asks (wallShown.ts). */
  flag: WallFlag;
}

/** `chat`: the chat is asked for, not the terminal; `shown`: the pane's wall is the one on screen. */
export function useFace(sid: string | null, chat: boolean, shown: boolean): Face {
  const [face, set] = useState(() => faceOf(null, sid, chat));
  const now = faceOf(face, sid, chat);
  if (now !== face) set(now);
  const asked = useRef(chat);
  asked.current = chat;
  const drawn = useCallback(() => set((was) => faceOf(was, was.sid, asked.current, true)), []);
  // (A terminal that does not come, a computer that is out of reach: not for ever.)
  const gives = now.chat && !chat;
  useEffect(() => {
    if (!gives) return;
    const t = setTimeout(drawn, PATIENCE);
    return () => clearTimeout(t);
  }, [gives, drawn]);
  const [flag] = useState(() => new WallFlag(shown && now.chat));
  useLayoutEffect(() => flag.set(shown && now.chat), [flag, shown, now.chat]);
  return useMemo(() => ({ ...now, drawn, flag }), [now, drawn, flag]);
}
