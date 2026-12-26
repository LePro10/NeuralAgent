import { Dialog as GooDialog, type DialogProps } from "fluid-goo";
import { useKeysAfter } from "../lib/keyboard";

/** The library's dialog; when it goes and nobody has the keyboard, the pane in front takes it. */
export function Dialog(props: DialogProps) {
  useKeysAfter(!!props.open);
  return <GooDialog {...props} />;
}
