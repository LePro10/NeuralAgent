// A page next to the agents, usually the dev server of the app an agent is building: Fluid Goo's
// BrowserFrame (Safari's address row, back and forward, reload, device sizes, the load line, its
// loading / error states) around a sandboxed frame. The page can run scripts and use its own
// origin, but cannot navigate the NeuralAgent window. On a phone or browser a page on the
// computer's localhost cannot be reached: the frame says so (its offline state).
import { BrowserFrame } from "fluid-goo";
import { usePlatform } from "../lib/store";

const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads";
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/)/.test(url);

export function BrowserPane({ url, onNavigate, onFocus }: { url: string; onNavigate: (url: string) => void; onFocus: () => void }) {
  const platform = usePlatform();
  const offline = platform.kind !== "desktop" && isLocal(url);
  return (
    <div
      className="na-browser"
      onMouseDown={onFocus}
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
        className="na-browser__frame"
      />
    </div>
  );
}
