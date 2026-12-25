import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clearCells } from "./clearCells.ts";

const DIM = 0x8000000;
const INVERSE = 0x4000000;
const P16 = 0x1000000;

class Rectangles {
  _themeService = { colors: { background: { rgba: 0xfcfcfc00 } } };
  _updateRectangle(v: { attributes: Float32Array }, offset: number) {
    v.attributes[offset + 7] = 1;
  }
}

describe("clearCells", () => {
  const r = new Rectangles();
  const alpha = (fg: number, bg: number) => {
    const v = { attributes: new Float32Array(16) };
    (r._updateRectangle as (...a: unknown[]) => void)(v, 8, fg, bg, 0, 1, 0);
    return v.attributes[15];
  };
  it("leaves only cells without a colour of their own clear", () => {
    assert.equal(clearCells({ _renderer: { _rectangleRenderer: { value: r } } }), true);
    assert.equal(clearCells({ _renderer: { _rectangleRenderer: { value: r } } }), true);
    assert.equal(alpha(0, DIM), 0);
    assert.equal(alpha(0, DIM | P16 | 4), 1);
    assert.equal(alpha(INVERSE, DIM), 1);
  });
  it("changes nothing when the renderer looks different", () => {
    assert.equal(clearCells({}), false);
    assert.equal(clearCells({ _renderer: { _rectangleRenderer: { value: {} } } }), false);
  });
});
