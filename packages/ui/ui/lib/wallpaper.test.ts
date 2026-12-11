import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WALLPAPERS, wallpaper, wallpaperOf } from './wallpaper.ts';

test('only known wallpapers are accepted, everything else means none', () => {
  assert.equal(wallpaperOf('prism'), 'prism');
  assert.equal(wallpaperOf('aurora'), null);
  assert.equal(wallpaperOf(null), null);
  assert.equal(wallpaperOf(3), null);
});

test('the default is none and the library has nine wallpapers', () => {
  assert.equal(wallpaper(), null);
  assert.equal(WALLPAPERS.length, 9);
});
