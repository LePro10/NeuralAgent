// What the page in a preview pane says to the app (apps/desktop/src-tauri/src/preview.js runs in it),
// and the way it went, for Back and Forward. The page is somebody else's: what comes from it is read
// here, once, and anything that is not one of these small messages is nothing.

export interface PageKey {
  code: string;
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}
export type PageSays = { url: string; how: "push" | "replace" | "pop" } | { loaded: true } | { press: true } | { key: PageKey };

export function pageSays(data: unknown): PageSays | null {
  if (!data || typeof data !== "object" || (data as { naPreview?: unknown }).naPreview !== 1) return null;
  const m = data as Record<string, unknown>;
  if (typeof m.url === "string" && /^https?:\/\//.test(m.url) && m.url.length < 8192) return { url: m.url, how: m.how === "replace" || m.how === "pop" ? m.how : "push" };
  if (m.loaded === true) return { loaded: true };
  if (m.press === true) return { press: true };
  const k = m.key as Record<string, unknown> | undefined;
  if (k && typeof k.code === "string" && typeof k.key === "string") return { key: { code: k.code, key: k.key, metaKey: k.metaKey === true, ctrlKey: k.ctrlKey === true, shiftKey: k.shiftKey === true, altKey: k.altKey === true } };
  return null;
}

/** The pages this frame has been on, and which of them it is on. */
export interface Way {
  list: string[];
  at: number;
}
export const wayFrom = (url: string): Way => ({ list: [url], at: 0 });

export function went(w: Way, url: string, how: "push" | "replace" | "pop"): Way {
  if (w.list[w.at] === url) return w;
  if (how === "replace") return { ...w, list: w.list.map((u, i) => (i === w.at ? url : u)) };
  if (how === "pop") {
    if (w.list[w.at - 1] === url) return { ...w, at: w.at - 1 };
    if (w.list[w.at + 1] === url) return { ...w, at: w.at + 1 };
  }
  return { list: [...w.list.slice(0, w.at + 1), url], at: w.at + 1 };
}

/** A page this computer serves itself, usually a dev server: it can be asked whether it runs. */
export const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(url);

/** `localhost:5173`, for a title and a message. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

/** Does a server answer there? Whatever it answers is fine. */
export const answers = (url: string, signal: AbortSignal): Promise<boolean> =>
  fetch(url, { method: "HEAD", mode: "no-cors", cache: "no-store", credentials: "omit", signal }).then(
    () => true,
    () => false,
  );
