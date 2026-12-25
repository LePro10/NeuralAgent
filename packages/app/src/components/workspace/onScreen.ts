import { useWallShown } from "./wallShown";
import { useWindowState } from "./windowState";

/** Somebody can see this pane: its wall is the one in front and the window is on screen. */
export function useOnScreen(): boolean {
  const shown = useWallShown();
  return useWindowState().visible && shown;
}
