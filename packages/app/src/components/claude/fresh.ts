// A chat that is built while Claude already works (a tab or workspace mounted again, a split, the
// phone opening an agent): its light and its composer are there in their final state at once.
// Nothing pours in from the send button, no pill pops (claude.css `.cc-view[data-fresh]`, R19).
// That lasts a moment after the mount, and ends at once when work starts or ends in this view,
// so a real send still pours.
import { useEffect, useRef, useState } from "react";

export const FRESH_MS = 1500;

export function useFresh(working: boolean): boolean {
  const [over, setOver] = useState(false);
  const atMount = useRef(working);
  const changed = useRef(false);
  if (working !== atMount.current) changed.current = true;
  useEffect(() => {
    const t = setTimeout(() => setOver(true), FRESH_MS);
    return () => clearTimeout(t);
  }, []);
  return !over && !changed.current;
}
