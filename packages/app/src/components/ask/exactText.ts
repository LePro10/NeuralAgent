/**
 * The text of a request as it is, with everything visible that a screen would hide: runs of blank
 * lines and spaces (they push the end out of view), control and zero-width characters, the ones
 * that turn the reading direction, and letters of another script inside a word (`сat` with a
 * Cyrillic с). Pure, so it is tested; `Exact.tsx` draws it.
 */
export type Piece =
  | { k: "text"; text: string }
  /** `n` blank lines or spaces in a row, said in words. */
  | { k: "gap"; n: number; of: "lines" | "spaces" }
  /** A character nobody would see: its code, `n` times in a row. */
  | { k: "hidden"; code: string; n: number }
  /** Letters that look like others. */
  | { k: "other"; text: string; script: string }
  /** Right-to-left letters: they keep to their own place, the text around them stays in order. */
  | { k: "rtl"; text: string };

/** Three blank lines may be somebody's style; more only push something away. */
const MANY_LINES = 3;
const MANY_SPACES = 24;

// Control characters (not tab and newline), soft hyphen, joiners, direction marks, variation
// selectors, odd spaces, line separators, the byte order mark, tags, unpaired surrogates.
const HIDDEN =
  /([\u0000-\u0008\u000b-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180f\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]|[\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]|\p{Surrogate})\1*/u;
const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]+/u;
/** An emoji keeps the invisible characters that belong to it. */
const EMOJI = /\p{Extended_Pictographic}\p{Emoji_Modifier}?(?:\ufe0f|\u200d(?=\p{Extended_Pictographic})\p{Extended_Pictographic})*/u;
const PARTS = new RegExp(`(?<emoji>${EMOJI.source})|(?<lines>\\n(?:[ \\t]*\\n){${MANY_LINES + 1},})|(?<spaces>[ \\t]{${MANY_SPACES + 1},})|(?<hidden>${HIDDEN.source.replace("\\1", "\\k<one>").replace("(", "(?<one>")})|(?<rtl>${RTL.source})|(?<word>\\p{L}+)`, "gu");

export const codeOf = (c: string): string => `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;

const SCRIPTS: [string, RegExp][] = [
  ["Cyrillic", /\p{Script=Cyrillic}/u],
  ["Greek", /\p{Script=Greek}/u],
  ["Armenian", /\p{Script=Armenian}/u],
  ["Cherokee", /\p{Script=Cherokee}/u],
  ["fullwidth", /[\uff01-\uff5e]/u],
  ["mathematical", /[\u{1d400}-\u{1d7ff}]/u],
];
const LATIN = /[A-Za-z]/;
/** Look-alike letters are "other" beside Latin ones; a whole Greek or Russian word is just a word. */
function wordOf(word: string): Piece[] {
  if (!LATIN.test(word) || /^[\p{Script=Latin}\p{M}]+$/u.test(word)) return [{ k: "text", text: word }];
  const out: Piece[] = [];
  for (const c of word) {
    const script = SCRIPTS.find(([, re]) => re.test(c))?.[0];
    const last = out[out.length - 1];
    if (script) last?.k === "other" && last.script === script ? (last.text += c) : out.push({ k: "other", text: c, script });
    else last?.k === "text" ? (last.text += c) : out.push({ k: "text", text: c });
  }
  return out;
}

/** `text` in pieces; one `text` piece when there is nothing to point out. */
export function exact(text: string): Piece[] {
  const src = text.replace(/\r\n/g, "\n");
  const out: Piece[] = [];
  const add = (p: Piece) => {
    const last = out[out.length - 1];
    if (p.k === "text" && last?.k === "text") last.text += p.text;
    else if (p.k !== "text" || p.text) out.push({ ...p });
  };
  let at = 0;
  for (const m of src.matchAll(PARTS)) {
    add({ k: "text", text: src.slice(at, m.index) });
    at = m.index + m[0].length;
    const g = m.groups!;
    if (g.emoji !== undefined) add({ k: "text", text: m[0] });
    else if (g.lines !== undefined) {
      add({ k: "text", text: "\n" });
      add({ k: "gap", n: m[0].split("\n").length - 2, of: "lines" });
      add({ k: "text", text: "\n" });
    } else if (g.spaces !== undefined) add({ k: "gap", n: m[0].length, of: "spaces" });
    else if (g.hidden !== undefined) add({ k: "hidden", code: codeOf(m[0]), n: [...m[0]].length });
    else if (g.rtl !== undefined) add({ k: "rtl", text: m[0] });
    else for (const p of wordOf(m[0])) add(p);
  }
  add({ k: "text", text: src.slice(at) });
  return out;
}

export const gapWords = (n: number, of: "lines" | "spaces"): string => `${n.toLocaleString("en-US")} ${of === "lines" ? "blank lines" : "spaces"}`;

/** The same in plain text, for places that draw a string themselves (a diff, a plan, a title). */
export const plainExact = (text: string): string =>
  exact(text)
    .map((p) => (p.k === "gap" ? `[${gapWords(p.n, p.of)}]` : p.k === "hidden" ? `[${p.code}${p.n > 1 ? ` ×${p.n}` : ""}]` : p.text))
    .join("");

/** Something in it would not be seen as it is. */
export const hides = (text: string): boolean => exact(text).some((p) => p.k !== "text" && p.k !== "rtl");

/** Markdown whose links say where they go (code is left as it is). */
export const openLinks = (md: string): string =>
  md
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/\[([^\]\n]+)\]\(\s*<?([^\s)>]+)>?[^)\n]*\)/g, (all, text: string, url: string) => (text.includes(url) ? all : `${all} (${url})`))))
    .join("");
