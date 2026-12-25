// "Send to my computer" for phone visitors (they cannot install the desktop app): the share sheet with the download address,
// else the clipboard. Announced to screen readers; when even copying is blocked, a read-only field shows the link.
import { useEffect, useRef, useState } from "react";
import { Button } from "fluid-goo";
import { SITE } from "../../content";
import "./send.css";

/** The canonical download address (with the slash: the bare form costs the receiving computer a redirect). */
const URL_TO_SEND = `${SITE}/download/`;

export function SendToComputer({ size = "lg", variant = "soft" }: { size?: "md" | "lg"; variant?: "primary" | "soft" | "glass" | "tinted" }) {
  const [done, setDone] = useState(false);
  const [manual, setManual] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 2600);
    return () => clearTimeout(t);
  }, [done]);
  useEffect(() => {
    if (manual) field.current?.select();
  }, [manual]);
  const send = async () => {
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "NeuralAgent", text: "NeuralAgent: coding agents side by side on your own computer.", url: URL_TO_SEND });
        return;
      }
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return; // the visitor closed the sheet
    }
    try {
      await navigator.clipboard.writeText(URL_TO_SEND);
      setManual(false);
      setDone(true);
    } catch {
      setManual(true);
    }
  };
  return (
    <>
      <Button variant={variant} size={size} onClick={send}>
        {done ? "Link copied" : "Send to my computer"}
      </Button>
      <span className="dl-sr" role="status">{done ? "Link copied to the clipboard" : ""}</span>
      {manual && <input ref={field} className="dl-field" readOnly value={URL_TO_SEND} aria-label="Link to open on your computer" onFocus={(e) => e.currentTarget.select()} />}
    </>
  );
}
