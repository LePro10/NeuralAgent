import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_LIGHTS, FLUID_DEFAULTS, aiLightSettings, fluidPrefs, prefsOf, setFluidPrefs } from './design.ts';

test('saved look preferences are made safe', () => {
  assert.deepEqual(prefsOf({}), FLUID_DEFAULTS);
  assert.deepEqual(prefsOf({ accent: 'teal', translucency: 2, tint: -1, light: 'always' }), { accent: 'teal', translucency: 1, tint: 0, light: 'always' });
  // Values of older versions (a design, a background, glass everywhere) are dropped.
  assert.deepEqual(prefsOf({ accent: 'violet', light: 'rainbow', ...{ design: 'neural', background: 'aurora', glass: true } }), FLUID_DEFAULTS);
});

test('the AI light is the library default (prompt bar + alerts) unless asked otherwise', () => {
  assert.equal(FLUID_DEFAULTS.light, 'alerts');
  assert.deepEqual(aiLightSettings('alerts'), { composer: true, window: 'alerts', runBar: 'lit', pull: true, palette: 'spectrum' });
  assert.equal(aiLightSettings('always').window, 'always');
  const off = aiLightSettings('off');
  assert.deepEqual([off.composer, off.window, off.runBar], [false, 'off', 'plain']);
  for (const l of AI_LIGHTS) assert.ok(aiLightSettings(l));
});

test('a change of one preference keeps the others', () => {
  setFluidPrefs({ light: 'off' });
  setFluidPrefs({ accent: 'orange' });
  assert.deepEqual(fluidPrefs(), { ...FLUID_DEFAULTS, light: 'off', accent: 'orange' });
  setFluidPrefs(FLUID_DEFAULTS);
});
