// The arithmetic of slide.ts, on its own so that it can be tested without a page.

/**
 * The way each part travels in its own parent: what it moves in the window, less what the moving part
 * around it already carries it. Outer parts
 * come first (document order).
 */
export function travel<T extends { left: number; width: number }>(list: { was: T; is: T }[], inside: (inner: T, outer: T) => boolean): { dx: number; dw: number }[] {
  return list.map(({ was, is }, i) => {
    let carried = 0;
    for (let k = i - 1; k >= 0; k--)
      if (inside(is, list[k]!.is)) {
        carried = list[k]!.was.left - list[k]!.is.left;
        break;
      }
    return { dx: was.left - is.left - carried, dw: was.width - is.width };
  });
}
