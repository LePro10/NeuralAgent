import { describe, expect, it } from "vitest";
import { clearCells } from "./clearCells";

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
    expect(clearCells({ _renderer: { _rectangleRenderer: { value: r } } })).toBe(true);
    expect(clearCells({ _renderer: { _rectangleRenderer: { value: r } } })).toBe(true);
    expect(alpha(0, DIM)).toBe(0);
    expect(alpha(0, DIM | P16 | 4)).toBe(1);
    expect(alpha(INVERSE, DIM)).toBe(1);
  });
  it("changes nothing when the renderer looks different", () => {
    expect(clearCells({})).toBe(false);
    expect(clearCells({ _renderer: { _rectangleRenderer: { value: {} } } })).toBe(false);
  });
});
