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
  /([\u0000-\u0008\u000b-\u001f\u007f-\u00a0\u00ad\u034f\u061c\u115f\u1160\u1680\u17b4\u17b5\u180b-\u180f\u2000-\u200f\u2028-\u202f\u205f-\u206f\u2800\u3000\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\uffff]|[\u{1d159}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]|\p{Surrogate})\1*/u;
const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]+/u;
/** An emoji keeps the invisible characters that belong to it. */
const EMOJI = /\p{Extended_Pictographic}\p{Emoji_Modifier}?(?:\ufe0f|\u200d(?=\p{Extended_Pictographic})\p{Extended_Pictographic})*/u;
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** Signs that pass for one a command is made of: slashes, colons, dots, dashes, quotes, the full-width forms. */
const SIGNS = /[\u2044\u2215\u29f8\u29f5\u2571\u2572\ufe68\u2010-\u2012\u2015\u2212\u02d7\u06d4\u037e\u0589\u05c3\u2236\ua789\u02d0\u2024\ufe52\u201a\u02c8\u02b9\u2032\uff01-\uff0f\uff1a-\uff20\uff3b-\uff40\uff5b-\uff5e\uff10-\uff19]+/u;
const PARTS = new RegExp(`(?<emoji>${EMOJI.source})|(?<lines>\\n(?:[ \\t]*\\n){${MANY_LINES + 1},})|(?<spaces>[ \\t]{${MANY_SPACES + 1},})|(?<hidden>${HIDDEN.source.replace("\\1", "\\k<one>").replace("(", "(?<one>")})|(?<rtl>${RTL.source})|(?<sign>${SIGNS.source})|(?<word>\\p{L}+)`, "gu");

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
/** Letters that a Latin one is mistaken for: a word made of nothing else reads as a Latin word (`аррӏе`). */
const TWINS = /^[асеорхуіїјѕԁԛԝһӏүѵАВЕЅІЇЈКМНОРСТХУҮԌԚԜѴΑΒΕΖΗΙΚΜΝΟΡΤΥΧοαυνρικϲϳ]+$/u;
/** Latin letters that pass for the plain one: no dot, another a, g or l, a long s, half an fi. */
const ODD_LATIN = /[ıȷɑɡɩʟɪʜɴʀʏᴀ-ᴢǃǀſﬀ-ﬆ]/u;
/** Look-alike letters are "other" beside Latin ones, and where a whole word passes for a Latin one; any other Greek or Russian word is just a word. */
function wordOf(word: string): Piece[] {
  const latin = LATIN.test(word);
  if ((!latin && !TWINS.test(word) && !ODD_LATIN.test(word) && !/[\uff01-\uff5e\u{1d400}-\u{1d7ff}]/u.test(word)) || (/^[\p{Script=Latin}\p{M}]+$/u.test(word) && !ODD_LATIN.test(word) && !/[\uff01-\uff5e]/.test(word))) return [{ k: "text", text: word }];
  const out: Piece[] = [];
  for (const c of word) {
    const script = SCRIPTS.find(([, re]) => re.test(c))?.[0] ?? (ODD_LATIN.test(c) ? "odd" : undefined);
    const last = out[out.length - 1];
    if (script) last?.k === "other" && last.script === script ? (last.text += c) : out.push({ k: "other", text: c, script });
    else last?.k === "text" ? (last.text += c) : out.push({ k: "text", text: c });
  }
  return out;
}

/**
 * In a command, a path or an address: every character of a word that is otherwise plain ASCII and is
 * a letter, a number or a mark, but not an ASCII one. No list of scripts: there is always another
 * one that looks like Latin. Where they stand in `src`.
 */
const FOREIGN = /(?![\x00-\x7f])[\p{L}\p{N}\p{M}\u3002\uff61]/gu;
function foreignAt(src: string): Set<number> {
  const at = new Set<number>();
  for (const t of src.matchAll(/\S+/g)) {
    if (!/[A-Za-z0-9]/.test(t[0])) continue;
    for (const m of t[0].matchAll(FOREIGN)) at.add(t.index + m.index);
  }
  return at;
}

/** `text` in pieces; one `text` piece when there is nothing to point out. `code`: it is a command. */
export function exact(text: string, code = false): Piece[] {
  const src = text.replace(/\r\n/g, "\n");
  const out: Piece[] = [];
  const add = (p: Piece) => {
    const last = out[out.length - 1];
    if (p.k === "text" && last?.k === "text") last.text += p.text;
    else if (p.k !== "text" || p.text) out.push({ ...p });
  };
  const foreign = code ? foreignAt(src) : null;
  /** Plain text from `from` to `to`, with what does not belong in a command marked. */
  const plain = (from: number, to: number, sign = false) => {
    if (!foreign?.size) return add({ k: "text", text: src.slice(from, to) });
    for (let i = from; i < to; ) {
      const c = String.fromCodePoint(src.codePointAt(i)!);
      // A mark lies on the letter before it (a slash through it): only its code shows it.
      if (!foreign.has(i)) add({ k: "text", text: c });
      else if (/\p{M}/u.test(c)) add({ k: "hidden", code: codeOf(c), n: 1 });
      else {
        const script = SCRIPTS.find(([, re]) => re.test(c))?.[0] ?? (sign || /[\u3002\uff61]/.test(c) ? "sign" : ODD_LATIN.test(c) ? "odd" : "foreign");
        const last = out[out.length - 1];
        if (last?.k === "other" && last.script === script) last.text += c;
        else add({ k: "other", text: c, script });
      }
      i += c.length;
    }
  };
  let at = 0;
  for (const m of src.matchAll(PARTS)) {
    plain(at, m.index);
    at = m.index + m[0].length;
    if (foreign && (m.groups!.word !== undefined || m.groups!.sign !== undefined)) {
      // (A sign that is not a letter is marked as before, but next to CJK too.)
      if (m.groups!.sign !== undefined && /[A-Za-z0-9]/.test((src.slice(0, m.index).match(/\S*$/)![0] + src.slice(m.index).match(/^\S*/)![0]))) add({ k: "other", text: m[0], script: "sign" });
      else if (m.groups!.word !== undefined && [...foreign].some((i) => i >= m.index && i < at)) plain(m.index, at);
      else if (m.groups!.word !== undefined) for (const p of wordOf(m[0])) add(p);
      else add({ k: "text", text: m[0] });
      continue;
    }
    const g = m.groups!;
    if (g.emoji !== undefined) add({ k: "text", text: m[0] });
    else if (g.lines !== undefined) {
      add({ k: "text", text: "\n" });
      add({ k: "gap", n: m[0].split("\n").length - 2, of: "lines" });
      add({ k: "text", text: "\n" });
    } else if (g.spaces !== undefined) add({ k: "gap", n: m[0].length, of: "spaces" });
    else if (g.hidden !== undefined) add({ k: "hidden", code: codeOf(m[0]), n: [...m[0]].length });
    else if (g.rtl !== undefined) add({ k: "rtl", text: m[0] });
    else if (g.sign !== undefined) add(CJK.test(src.slice(Math.max(0, m.index - 1), m.index) + src.slice(at, at + 1)) ? { k: "text", text: m[0] } : { k: "other", text: m[0], script: "sign" });
    else for (const p of wordOf(m[0])) add(p);
  }
  plain(at, src.length);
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
