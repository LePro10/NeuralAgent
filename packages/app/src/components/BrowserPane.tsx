// A page next to the agents, usually the dev server of the app an agent is building: Fluid Goo's
// BrowserFrame (Safari's address row, back and forward, reload, device sizes, the load line, its
// loading / error states) around a sandboxed frame. The page can run scripts and use its own
// origin, but cannot navigate the NeuralAgent window. On a phone or browser a page on the
// computer's localhost cannot be reached: the frame says so (its offline state).
// In a pane the address row is the pane's header (workspace/paneChrome.ts): one row, Safari's,
// with the pane's controls at its end; drag the pane by its empty space, double-click to zoom.
import { BrowserFrame } from "fluid-goo";
import type { MouseEvent, PointerEvent } from "react";
import { usePlatform } from "../lib/store";
import type { PaneChrome } from "./workspace/paneChrome";

const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads";
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(url);
const onToolbar = (e: { target: EventTarget }) => !!(e.target as Element).closest?.(".fg-browser__toolbar");

export function BrowserPane({ url, onNavigate, onFocus, chrome }: { url: string; onNavigate: (url: string) => void; onFocus: () => void; chrome?: PaneChrome }) {
  const platform = usePlatform();
  const offline = platform.kind !== "desktop" && isLocal(url);
  return (
    <div
      className="na-browser"
      data-in-pane={chrome ? "" : undefined}
      onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
        onFocus();
        if (chrome && onToolbar(e)) chrome.onMouseDown(e);
      }}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => chrome && onToolbar(e) && chrome.onPointerDown(e)}
      onDoubleClick={(e: MouseEvent<HTMLDivElement>) => chrome && onToolbar(e) && chrome.onDoubleClick(e)}
      onClickCapture={(e) => {
        // fluid-goo gap: BrowserFrame's "open" button has no callback; it would open a tab inside
        // the app's window, so its click goes to the platform (the system browser) instead.
        const open = (e.target as Element).closest?.(".fg-browser__open");
        if (!open) return;
        e.preventDefault();
        e.stopPropagation();
        platform.openExternal(url);
      }}
    >
      <BrowserFrame
        src={url}
        title="Preview"
        sandbox={SANDBOX}
        onNavigate={(u) => u !== url && onNavigate(u)}
        openLabel="Open in browser"
        state={offline ? "offline" : undefined}
        offlineTitle="Preview runs on the computer"
        offlineMessage="Open it there; showing it on this device comes with remote previews."
        toolbarExtra={chrome?.tools}
        className="na-browser__frame"
      />
    </div>
  );
}
