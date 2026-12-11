// Paths and command lines in Settings rows (kit.tsx Path): pure, tested in path.test.ts.

/** The home folder as "~" (macOS, Linux and Windows hosts). */
export function tildePath(path: string): string {
  return path.replace(/^(?:\/(?:Users|home)\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)(?=[/\\]|$)/, "~");
}

/**
 * The pieces a path may break between: each ends after a "/", "\" or a space, so a line never
 * breaks inside a folder's name. (No lookbehind: older WebViews cannot parse one.)
 */
export function pathPieces(path: string): string[] {
  return path.match(/[^/\\ ]*(?:[/\\ ]|$)/g)?.filter(Boolean) ?? [];
}
