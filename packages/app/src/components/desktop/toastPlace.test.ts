import assert from "node:assert/strict";
import { test } from "node:test";
import { placeToasts, type Scene } from "./toastPlace.ts";

const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h });
const base = (more: Partial<Scene> = {}): Scene => ({
  vw: 1440,
  vh: 900,
  sidebar: { panel: box(8, 8, 240, 884), rowsEnd: 333, footTop: 832 },
  toolbarBottom: 60,
  headBottom: 100,
  overlays: [],
  toast: { w: 353, h: 50, cardH: 104 },
  ...more,
});

test("the sidebar's empty foot first, above the account row", () => {
  const p = placeToasts(base());
  assert.equal(p.place, "sidebar");
  assert.deepEqual(p.vars, { "--na-toast-left": "16px", "--na-toast-width": "224px", "--na-toast-bottom": "76px" });
});

test("a full sidebar or none: the top trailing corner under the pane's header", () => {
  assert.deepEqual(placeToasts(base({ sidebar: { panel: box(8, 8, 240, 884), rowsEnd: 800, footTop: 832 } })), { place: "trail", vars: { "--na-toast-top": "108px" } });
  assert.deepEqual(placeToasts(base({ sidebar: undefined, headBottom: undefined })), { place: "trail", vars: { "--na-toast-top": "68px" } });
});

test("a menu over the sidebar's foot sends it to the corner", () => {
  assert.equal(placeToasts(base({ overlays: [box(40, 450, 260, 330)] })).place, "trail");
});

test("a big dialog: the room above it, else below, else beside", () => {
  const settings = box(200, 70, 1040, 760);
  assert.deepEqual(placeToasts(base({ overlays: [settings] })), { place: "above", vars: { "--na-toast-top": "10px" } });
  const tall = box(200, 40, 1040, 780);
  assert.deepEqual(placeToasts(base({ overlays: [tall] })), { place: "below", vars: { "--na-toast-top": "835px" } });
  const full = box(100, 20, 1040, 860);
  assert.equal(placeToasts(base({ overlays: [full] })).place, "beside");
});

test("a drawer at the trailing edge, as tall as the window: before it, never over its title", () => {
  const p = placeToasts(base({ vw: 1000, vh: 700, sidebar: undefined, overlays: [box(390, 8, 602, 684)] }));
  assert.deepEqual(p, { place: "beside", vars: { "--na-toast-top": "108px", "--na-toast-width": "353px", "--na-toast-left": "29px" } });
  const wide = placeToasts(base({ vw: 860, vh: 600, sidebar: undefined, overlays: [box(250, 8, 602, 584)] }));
  assert.deepEqual([wide.place, wide.vars["--na-toast-left"], wide.vars["--na-toast-width"]], ["beside", "8px", "234px"]);
  assert.equal(placeToasts(base({ vw: 760, vh: 600, sidebar: undefined, overlays: [box(150, 8, 602, 584)] })).place, "above");
});

test("a small dialog in the middle leaves the corner free", () => {
  assert.equal(placeToasts(base({ sidebar: undefined, overlays: [box(490, 300, 460, 220)] })).place, "trail");
});
