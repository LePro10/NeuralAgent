// What you want to do stands left, the way out right, in every dialog and form (D108): a habit must
// not hit the wrong button. Read from the source, so a new dialog is held to it as well.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../../../../", import.meta.url);
const files = ["packages/app/src", "packages/ui/ui", "apps/web/src", "apps/desktop/src"].flatMap((dir) =>
  readdirSync(new URL(dir, root), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => `${dir}/${f.replaceAll("\\", "/")}`),
);
const OUT = "(?:Cancel|Not now|Later|Keep editing|Deny|Done)";
const wrong = [
  // actions={[{ label: "Cancel" }, { label: "Delete" … }]}, also as a variable and with a prop for the label
  new RegExp(String.raw`\[\s*\{\s*label: (?:["']${OUT}["']|cancelLabel)[^}]*\},\s*[^\s\]]`, "g"),
  // Fluid Goo's own has Cancel left and no prop for it: ours stands in packages/ui.
  /import \{[^}]*\bPromptDialog\b[^}]*\} from ["']fluid-goo["']/g,
  // <Button>Cancel</Button><Button>Save</Button>  (a delete button at the far end is no part of the pair)
  new RegExp(String.raw`>\s*${OUT}\s*</Button>\s*(?:\{[^{}]*&&\s*\(?\s*)?<Button(?! className="na-set-actions__end")`, "g"),
];

test("no dialog or form puts the way out first", () => {
  assert.ok(files.length > 100);
  const found = files.flatMap((f) => {
    const src = readFileSync(new URL(f, root), "utf8");
    return wrong.flatMap((re) => [...src.matchAll(re)].map((m) => `${f}:${src.slice(0, m.index).split("\n").length}`));
  });
  assert.deepEqual(found, []);
});
