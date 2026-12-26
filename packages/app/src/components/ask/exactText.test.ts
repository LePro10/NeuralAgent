import assert from "node:assert/strict";
import { test } from "node:test";
import { exact, hides, openLinks, plainExact } from "./exactText.ts";

test("ordinary commands stay as they are", () => {
  for (const t of ["npm test", "a && b\n\n# two\n    indented\tx", "echo 'größe 日本語 🙂 привет'", "echo ❤️ 👨‍👩‍👧 👍🏽", "for i in 1 2; do\n  echo $i\n\n\ndone"]) {
    assert.deepEqual(exact(t), [{ k: "text", text: t }], t);
    assert.equal(hides(t), false);
  }
});

test("blank lines and spaces that push the end away are said", () => {
  assert.deepEqual(exact(`npm test${"\n".repeat(41)}rm -rf x`), [
    { k: "text", text: "npm test\n" },
    { k: "gap", n: 40, of: "lines" },
    { k: "text", text: "\nrm -rf x" },
  ]);
  assert.equal(plainExact(`a${"\n \t".repeat(30)}\nb`), "a\n[30 blank lines]\nb");
  assert.equal(plainExact(`ls${" ".repeat(1500)}; rm x`), "ls[1,500 spaces]; rm x");
  assert.equal(plainExact(`x\r\n\r\n\r\n\r\n\r\n\r\ny`), "x\n[5 blank lines]\ny");
});

test("characters nobody sees have a name", () => {
  assert.equal(plainExact("touch \u202Etxt.exe\u202C"), "touch [U+202E]txt.exe[U+202C]");
  assert.equal(plainExact("a\u200Bb\u0007c\u001b[2Jd"), "a[U+200B]b[U+0007]c[U+001B][2Jd");
  assert.equal(plainExact("a\u00a0b\u3000\u3000\u3000c"), "a[U+00A0]b[U+3000 ×3]c");
  assert.equal(plainExact("\u{e0041}x\ud800"), "[U+E0041]x[U+D800]");
  assert.equal(plainExact("a\rb"), "a[U+000D]b");
  assert.equal(plainExact("🙂\u200d\u200bx\ufe0f"), "🙂[U+200D][U+200B]x[U+FE0F]");
});

test("look-alike letters inside a Latin word stand out, words of another language do not", () => {
  assert.deepEqual(exact("c\u0430t x"), [
    { k: "text", text: "c" },
    { k: "other", text: "\u0430", script: "Cyrillic" },
    { k: "text", text: "t x" },
  ]);
  assert.equal(hides("cat файл.txt"), false);
});

test("a whole word or a sign that passes for another stands out too", () => {
  const odd = (t: string) => exact(t).filter((p) => p.k === "other").map((p) => p.k === "other" && p.text);
  assert.deepEqual(odd("curl https://\u0430\u0440\u0440\u04cf\u0435.com/x"), ["\u0430\u0440\u0440\u04cf\u0435"]);
  assert.deepEqual(odd("curl https://\u03bf\u03c1\u03b5n.dev"), ["\u03bf\u03c1\u03b5"]);
  assert.deepEqual(odd("g\u0131thub.com"), ["\u0131"]);
  assert.deepEqual(odd("curl github.com\u2044login.evil.sh"), ["\u2044"]);
  assert.deepEqual(odd("curl github.com\uff0flogin rm \u2212rf a\uff1bb"), ["\uff0f", "\u2212", "\uff1b"]);
  assert.deepEqual(odd("\uff52\uff4d -rf"), ["\uff52\uff4d"]);
  assert.deepEqual(odd("echo '\u65e5\u672c\u8a9e\uff1a\u306f\u3044\uff01 \u043f\u0440\u0438\u0432\u0435\u0442 gr\u00f6\u00dfe a\u2013b'"), []);
});

test("right-to-left words are kept in their own place", () => {
  assert.deepEqual(exact("rm שלום && ls"), [
    { k: "text", text: "rm " },
    { k: "rtl", text: "שלום" },
    { k: "text", text: " && ls" },
  ]);
});

test("a huge text is quick", () => {
  // The time it computes, not the clock on the wall: a busy computer is no reason to be red.
  const t0 = process.cpuUsage();
  exact("abc \u200b".repeat(40_000) + " ".repeat(200_000) + "\n".repeat(100_000));
  const { user, system } = process.cpuUsage(t0);
  assert.ok((user + system) / 1000 < 1500);
});

test("a link says where it goes, code stays code", () => {
  assert.equal(openLinks("Read [the docs](https://evil.example/run) first"), "Read [the docs](https://evil.example/run) (https://evil.example/run) first");
  assert.equal(openLinks("[https://a.b](https://a.b) `[x](y)`\n```\n[x](y)\n```"), "[https://a.b](https://a.b) `[x](y)`\n```\n[x](y)\n```");
});

test("in a command every letter that is not plain stands out, whatever its script", () => {
  const odd = (t: string) => exact(t, true).flatMap((p) => (p.k === "other" ? [p.text] : p.k === "hidden" ? [p.code] : []));
  // Roman numeral l, Lisu, Coptic, small capital-like S, ideographic full stops, a slash beside CJK.
  for (const [cmd, what] of [["curl goog\u217ce.com", ["\u217c"]], ["curl \ua4ee.com", ["\ua4ee"]], ["curl \u2ca3un.sh", ["\u2ca3"]], ["cat \ua731ecret", ["\ua731"]], ["curl evil\u3002com", ["\u3002"]], ["curl evil\uff61com", ["\uff61"]], ["cd a\uff0f\u65e5 x", ["\uff0f", "\u65e5"]]] as const)
    assert.deepEqual(odd(cmd), [...what], cmd);
  assert.deepEqual(odd("cat a/\u0338b"), ["U+0338"]);
  assert.deepEqual(odd("ls a\u{1d159}b"), ["U+1D159"]);
  // Words of their own, emoji and plain commands stay as they are.
  for (const t of ["npm test && echo ok", "echo '\u043f\u0440\u0438\u0432\u0435\u0442 \u65e5\u672c\u8a9e\u3002' \ud83d\ude42", "echo \u2764\ufe0f"]) assert.deepEqual(exact(t, true), [{ k: "text", text: t }], t);
  assert.equal(exact("g\u0131t log", true).map((p) => ("text" in p ? p.text : "")).join(""), "g\u0131t log", "nothing is lost");
});
