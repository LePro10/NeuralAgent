/**
 * xterm's WebGL renderer keeps the dim and italic flags in the same number as a cell's background,
 * and paints a solid box for every cell where that number is not 0. In a terminal without a
 * background of its own, dim and italic text then stand on black boxes. A cell that only has the
 * terminal's own background gets that background's alpha instead.
 *
 * It also blends alpha like a colour: half opaque text comes out a quarter opaque, which over
 * another surface is too pale. Alpha adds up here as on any premultiplied canvas.
 *
 * Reaches into addon-webgl 0.19; when its insides look different, nothing is changed.
 */
const INVERSE = 0x4000000;
const COLOR_MODE = 0x3000000;
/** Where a rectangle keeps its alpha (x, y, width, height, r, g, b, a). */
const ALPHA = 7;

interface Rectangles {
  _themeService: { colors: { background: { rgba: number } } };
  _updateRectangle(vertices: { attributes: Float32Array }, offset: number, fg: number, bg: number, ...rest: number[]): void;
}

const done = new WeakSet<object>();

export function clearCells(addon: object): boolean {
  const renderer = (addon as { _renderer?: { _gl?: WebGL2RenderingContext; _rectangleRenderer?: { value?: Rectangles } } })._renderer;
  const gl = renderer?._gl;
  if (typeof gl?.blendFuncSeparate === "function") {
    // Stays on the context, for the renderers it makes later.
    gl.blendFunc = (src, dst) => gl.blendFuncSeparate(src, dst, gl.ONE, dst);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  const own = renderer?._rectangleRenderer?.value;
  const proto = own && (Object.getPrototypeOf(own) as Rectangles);
  if (!proto || typeof proto._updateRectangle !== "function" || own._themeService?.colors?.background?.rgba === undefined) return false;
  if (done.has(proto)) return true;
  done.add(proto);
  const update = proto._updateRectangle;
  // On the prototype: the renderer makes a new one after a lost context.
  proto._updateRectangle = function (this: Rectangles, vertices, offset, fg, bg, ...rest) {
    update.call(this, vertices, offset, fg, bg, ...rest);
    if (!(fg & INVERSE) && !(bg & COLOR_MODE)) vertices.attributes[offset + ALPHA] = (this._themeService.colors.background.rgba & 0xff) / 255;
  };
  return true;
}
