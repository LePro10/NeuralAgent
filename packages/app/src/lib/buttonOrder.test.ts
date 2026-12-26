// Where the yes stands is one choice of the person, "Allow button" (D125, D-next): a habit must not hit the wrong
// button. Read from the source, so a new dialog is held to it as well.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { inOrder, putInstead } from "../../../ui/ui/lib/yesFirst.ts";

const ROOT = new URL("../../../../", import.meta.url);
const files = ["packages/app/src", "packages/ui/ui", "apps/web/src", "apps/desktop/src"].flatMap((dir) =>
  readdirSync(new URL(dir, ROOT), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
);
const OUT = "(?:Cancel|Not now|Later|Keep editing|Deny|Skip)";
const byHand = [
  // actions={[{ label: "Cancel" }, { label: "Delete" … }]}, in either order. (After a list spread in it is no pair.)
  new RegExp(String.raw`\[\s*\{\s*label: (?:["']${OUT}["']|cancelLabel)[^}]*\},\s*[^\s\]]`, "g"),
  new RegExp(String.raw`\[\s*\{(?:(?!\]\s*[};)]|inOrder)[\s\S]){1,600}?\{\s*label: (?:["']${OUT}["']|cancelLabel)[^}]*\},?\s*\]`, "g"),
  // Ours stands in packages/ui: it says why a change failed.
  /import \{[^}]*\bPromptDialog\b[^}]*\} from ["']fluid-goo["']/g,
  // <Button>Cancel</Button><Button>Save</Button>, in either order
  new RegExp(String.raw`>\s*${OUT}\s*</Button>\s*(?:\{[^{}]*&&\s*\(?\s*)?<Button(?! className="na-set-actions__end")`, "g"),
  new RegExp(String.raw`</Button>\s*(?:\)\}\s*)?(?:\{[^{}]*&&\s*\(?\s*)?<Button(?:(?!fullWidth|</?Button)[\s\S])*>\s*${OUT}\s*</Button>`, "g"),
];

/** A row of answers, as little of an element as `putInstead` needs. */
function row(...names: string[]) {
  const put = (k: { name: string }, at: number) => {
    const from = kids.findIndex((x) => x === k);
    const [moved] = kids.splice(from, 1);
    kids.splice(from < at ? at - 1 : at, 0, moved!);
  };
  const kids = names.map((name) => ({
    name,
    matches: () => name === "always",
    get nextElementSibling() {
      return kids[kids.indexOf(this) + 1] ?? null;
    },
    before(k: { name: string }) {
      put(k, kids.indexOf(this));
    },
  })) as { name: string; matches: () => boolean; nextElementSibling: unknown; before: (k: { name: string }) => void }[];
  const el = {
    matches: () => true,
    get firstElementChild() {
      return kids[0];
    },
    get lastElementChild() {
      return kids.at(-1);
    },
    append: (k: { name: string }) => put(k, kids.length),
    querySelector: () => kids.find((k) => k.name === "end") ?? null,
  };
  return { el: el as unknown as Element, order: () => kids.map((k) => k.name) };
}

test("a pair is written with the way out first; the library turns it round", () => {
  assert.deepEqual(inOrder("yes", "out"), ["out", "yes"]);
  const root = readFileSync(new URL("packages/ui/ui/fluid/DesignRoot.tsx", ROOT), "utf8");
  assert.equal(root.match(/actionsOrder=\{actionsOrder\}/g)?.length, 2, "both roots give the library the choice");
});

test('"Show the end" stands where the yes will be, on either side, and changes sides with it', () => {
  // (Its row: the library's two in their order, then what was put in from outside.)
  const left = row("allow", "deny", "end");
  for (let render = 0; render < 2; render++) putInstead(left.el, "left");
  assert.deepEqual(left.order(), ["end", "allow", "deny"]);
  // "Always allow …" is read before either answer.
  const always = row("always", "allow", "deny", "end");
  for (let render = 0; render < 2; render++) putInstead(always.el, "left");
  assert.deepEqual(always.order(), ["always", "end", "allow", "deny"]);
  const right = row("always", "end", "deny", "allow");
  for (let render = 0; render < 2; render++) putInstead(right.el, "right");
  assert.deepEqual(right.order(), ["always", "deny", "allow", "end"]);
  // Nothing stands in for it: the row is the library's.
  const plain = row("deny", "allow");
  putInstead(plain.el, "left");
  assert.deepEqual(plain.order(), ["deny", "allow"]);
});

test("no dialog or form sets the order by hand", () => {
  assert.ok(files.length > 100);
  const found = files.flatMap((f) => {
    const src = readFileSync(new URL(f, ROOT), "utf8");
    return byHand.flatMap((re) => [...src.matchAll(re)].map((m) => `${f}:${src.slice(0, m.index).split("\n").length}`));
  });
  assert.deepEqual([...new Set(found)], []);
});
