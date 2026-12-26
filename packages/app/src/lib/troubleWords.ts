/** The first sentence, and the rest as the quieter line under it. */
export function inTwo(text: string): [string, string | undefined] {
  const end = text.search(/\. (?=\p{Lu})/u);
  return end < 0 ? [text, undefined] : [text.slice(0, end + 1), text.slice(end + 2)];
}
