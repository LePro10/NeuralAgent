// Where the yes stands is one switch, `YES_FIRST` in packages/ui (D125): a habit must not hit the wrong
// button. Read from the source, so a new dialog is held to it as well.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { inOrder, putYesFirst, YES_FIRST } from "../../../ui/ui/lib/yesFirst.ts";

const root = new URL("../../../../", import.meta.url);
const files = ["packages/app/src", "packages/ui/ui", "apps/web/src", "apps/desktop/src"].flatMap((dir) =>
  readdirSync(new URL(dir, root), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
);
const OUT = "(?:Cancel|Not now|Later|Keep editing|Deny|Skip)";
const byHand = [
  // actions={[{ label: "Cancel" }, { label: "Delete" … }]}, in either order. (After a list spread in it is no pair.)
  new RegExp(String.raw`\[\s*\{\s*label: (?:["']${OUT}["']|cancelLabel)[^}]*\},\s*[^\s\]]`, "g"),
  new RegExp(String.raw`\[\s*\{(?:(?!\]\s*[};)]|inOrder)[\s\S]){1,600}?\{\s*label: (?:["']${OUT}["']|cancelLabel)[^}]*\},?\s*\]`, "g"),
  // Fluid Goo's own has a fixed order and no prop for it: ours stands in packages/ui.
  /import \{[^}]*\bPromptDialog\b[^}]*\} from ["']fluid-goo["']/g,
  // <Button>Cancel</Button><Button>Save</Button>, in either order
  new RegExp(String.raw`>\s*${OUT}\s*</Button>\s*(?:\{[^{}]*&&\s*\(?\s*)?<Button(?! className="na-set-actions__end")`, "g"),
  new RegExp(String.raw`</Button>\s*(?:\)\}\s*)?(?:\{[^{}]*&&\s*\(?\s*)?<Button(?:(?!fullWidth|</?Button)[\s\S])*>\s*${OUT}\s*</Button>`, "g"),
];

/** A row of answers, as little of an element as `putYesFirst` needs. */
function row(...names: string[]) {
  const kids = names.map((name) => ({
    name,
    matches: () => name === "always",
    get nextElementSibling() {
      return kids[kids.indexOf(this) + 1] ?? null;
    },
    before(k: { name: string }) {
      const [moved] = kids.splice(kids.findIndex((x) => x === k), 1);
      kids.splice(kids.indexOf(this), 0, moved!);
    },
  })) as { name: string; matches: () => boolean; nextElementSibling: unknown; before: (k: { name: string }) => void }[];
  const el = {
    matches: () => true,
    get firstElementChild() {
      return kids[0];
    },
    querySelector: (what: string) => kids.find((k) => (what.includes("data-ask-own") ? k.name === "end" : k.name === "allow")) ?? null,
  };
  return { el: el as unknown as Element, order: () => kids.map((k) => k.name) };
}

test("both values of the switch", () => {
  assert.deepEqual(inOrder("yes", "out", false), ["out", "yes"]);
  assert.deepEqual(inOrder("yes", "out", true), ["yes", "out"]);
  assert.deepEqual(inOrder("yes", "out"), inOrder("yes", "out", YES_FIRST));
  for (const [yesFirst, want] of [[false, ["deny", "allow"]], [true, ["allow", "deny"]]] as const) {
    const r = row("deny", "allow");
    putYesFirst(r.el, yesFirst);
    putYesFirst(r.el, yesFirst); // after every render
    assert.deepEqual(r.order(), want);
  }
  // "Show the end" stands where the yes will be.
  const r = row("deny", "allow", "end");
  putYesFirst(r.el, true);
  assert.deepEqual(r.order(), ["end", "allow", "deny"]);
  // "Always allow …" is read before either answer.
  const w = row("always", "deny", "allow");
  putYesFirst(w.el, true);
  putYesFirst(w.el, true);
  assert.deepEqual(w.order(), ["always", "allow", "deny"]);
});

test("no dialog or form sets the order by hand", () => {
  assert.ok(files.length > 100);
  const found = files.flatMap((f) => {
    const src = readFileSync(new URL(f, root), "utf8");
    return byHand.flatMap((re) => [...src.matchAll(re)].map((m) => `${f}:${src.slice(0, m.index).split("\n").length}`));
  });
  assert.deepEqual([...new Set(found)], []);
});
