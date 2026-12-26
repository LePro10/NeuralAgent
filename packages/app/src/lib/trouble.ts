// Something went wrong with what the computer keeps for you (its saved state could not be read, or
// cannot be saved): the service says so in one sentence (`State.trouble`), and it is shown as a note
// that stays until you press OK. Once per device: the same sentence does not come back with every start.
import { toast, type ToastHandle } from "@neuralagent/ui";
import { useEffect, useRef } from "react";
import { useDaemon } from "./store";
import { inTwo } from "./troubleWords";

const KEY = "na.trouble";

const told = {
  get: () => {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set: (text: string | null) => {
    try {
      if (text === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, text);
    } catch {
      /* no storage: it is shown again with the next start */
    }
  },
};

export function useTrouble() {
  // undefined: not connected yet. null: nothing is wrong.
  const trouble = useDaemon((c) => (c.state ? (c.state.trouble ?? null) : undefined));
  const shown = useRef<ToastHandle | null>(null);
  useEffect(() => {
    if (trouble === undefined) return;
    shown.current?.dismiss();
    shown.current = null;
    if (trouble === null) return told.set(null);
    if (told.get() === trouble) return;
    const [title, detail] = inTwo(trouble);
    shown.current = toast(title, { detail, tone: "danger", actionLabel: "OK", undo: () => told.set(trouble), duration: Infinity });
  }, [trouble]);
}
