import { Dialog as GooDialog, type DialogProps } from "fluid-goo";
import { useKeysAfter, useOwnClass } from "../lib/keyboard";

/** "Nowhere": a point instead of a button. The library takes one from a press, its type only knows elements. */
export const NOWHERE = { current: { x: 0, y: 0 } as unknown as HTMLElement };

/**
 * The library's dialog, moving once (styles/overlays.css): it comes up where it stands. Its own way out of the
 * button that opened it is not played in the window, and that button would be missing on the page for as long as
 * the dialog is open. On a phone the library's movement stays.
 */
export function Dialog(props: DialogProps) {
  const own = useOwnClass();
  useKeysAfter(!!props.open, `.${own}`);
  const desktop = document.documentElement.dataset.shell === "desktop";
  return <GooDialog {...props} className={props.className ? `${own} ${props.className}` : own} originRef={desktop ? NOWHERE : props.originRef} />;
}
