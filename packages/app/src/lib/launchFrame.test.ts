import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FARBEN } from "../../../ui/ui/lib/neuralmarke.ts";
import { DESIGN_ACCENTS, LAUNCH_MARKER, LAUNCH_MARKUP, MARK_LAYERS, SCHEME_ACCENT, THEME_SCRIPT, launchFrame } from "./launchFrame.ts";

test("the inline theme script uses each scheme's own accent (lib/theme.ts SCHEMES)", () => {
  const theme = readFileSync(new URL("./theme.ts", import.meta.url), "utf8");
  const block = theme.slice(theme.indexOf("export const SCHEMES"), theme.indexOf("];", theme.indexOf("export const SCHEMES")));
  const pairs = Object.fromEntries([...block.matchAll(/id: "(\w+)"[^}]*accent: "(\w+)"/g)].map((m) => [m[1], m[2]]));
  assert.ok(Object.keys(pairs).length >= 4);
  // "ice" is the script's fallback, every other scheme accent must be listed.
  for (const [id, accent] of Object.entries(pairs)) assert.equal(SCHEME_ACCENT[id] ?? "ice", accent, id);
  assert.ok(THEME_SCRIPT.includes(JSON.stringify(SCHEME_ACCENT)));
});

test("the theme script sets the saved accent and tint, and nothing when none is saved", () => {
  const run = (design: string | null) => {
    const props: Record<string, string> = {};
    const h = { dataset: {} as Record<string, string>, classList: { add() {} }, style: { setProperty: (k: string, v: string) => void (props[k] = v) } };
    const env = { document: { documentElement: h }, localStorage: { getItem: (k: string) => (k === "neuralagent.design" ? design : null) }, matchMedia: () => ({ matches: false }) };
    new Function("document", "localStorage", "matchMedia", THEME_SCRIPT)(env.document, env.localStorage, env.matchMedia);
    return props;
  };
  // An unset accent must not become `var(--fg-system-undefined)`: that voids --fg-window.
  assert.deepEqual(run(null), {});
  assert.deepEqual(run(JSON.stringify({ accent: "teal", tint: 0.4 })), { "--fg-accent": "var(--fg-system-teal)", "--fg-tint": "0.4" });
  // Unknown accents (no --fg-system-* behind them) and odd tints are skipped.
  assert.deepEqual(run(JSON.stringify({ accent: "purple", tint: 7 })), {});
});

test("the theme script knows the same accents as the design settings", () => {
  const design = readFileSync(new URL("../../../ui/ui/lib/design.ts", import.meta.url), "utf8");
  const list = design.match(/FLUID_ACCENTS = \[([^\]]*)\]/)?.[1] ?? "";
  assert.deepEqual([...list.matchAll(/'(\w+)'/g)].map((m) => m[1]), DESIGN_ACCENTS);
});

test("the first frame has no inline styles (Tauri's CSP nonce would block all others)", () => {
  assert.doesNotMatch(LAUNCH_MARKUP, /style=|<style/);
  assert.doesNotMatch(LAUNCH_MARKUP, /class="nm-/);
});

test("the mark's dot is a layer of its own (the blink would show a second one under it)", () => {
  const [still, dot] = MARK_LAYERS;
  assert.ok(!still.includes(FARBEN.blau));
  assert.equal(dot.split(`fill="${FARBEN.blau}"`).length, 2);
});

test("the Android splash draws the same mark at the same size", () => {
  const xml = readFileSync(new URL("../../../../apps/android/android/app/src/main/res/drawable/launch_mark.xml", import.meta.url), "utf8");
  const mark = MARK_LAYERS.join("");
  // 288dp for 108 units: the 24-unit tile is 64dp.
  assert.match(xml, /scaleX="0\.5" android:scaleY="0\.5" android:translateX="42" android:translateY="42"/);
  for (const [, d] of mark.matchAll(/<path d="([^"]+)"/g)) assert.ok(xml.includes(`pathData="${d}"`), d);
  const circles = [...mark.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"/g)].map((m) => m.slice(1).map(Number) as [number, number, number]);
  assert.equal(xml.match(/0 1,0/g)?.length, 2 * circles.length);
  for (const [x, y, r] of circles) assert.ok(xml.includes(`"M${Number((x - r).toFixed(2))},${y}a${r},${r} 0 1,0`), `circle ${x},${y}`);
});

test("the plugin replaces the marker and leaves other pages alone", () => {
  const { transformIndexHtml } = launchFrame();
  const out = transformIndexHtml(`<body>${LAUNCH_MARKER}<div id="root"></div></body>`);
  assert.ok(out.includes(`<script>${THEME_SCRIPT}</script>${LAUNCH_MARKUP}<div id="root">`));
  assert.equal(transformIndexHtml("<body></body>"), "<body></body>");
});
