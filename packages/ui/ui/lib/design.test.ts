import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AI_LIGHT_DEFAULT, AI_LIGHT_OFF, AI_LIGHT_PHONE, FLUID_DEFAULTS, agentScreenLight, aiLightOf, aiLightSettings, fluidPrefs, prefsOf, setAiLight, setFluidPrefs } from './design.ts';

test('saved look preferences are made safe', () => {
  assert.deepEqual(prefsOf({}), FLUID_DEFAULTS);
  assert.deepEqual(prefsOf({ accent: 'teal', translucency: 2, tint: -1, light: { runBar: 'alerts', composer: false, window: 'off' } }), { accent: 'teal', translucency: 1, tint: 0, light: { runBar: 'plain', composer: false, window: 'off', chosen: true }, yes: 'right' });
  // Values of older versions (a design, a background, glass everywhere) are dropped.
  assert.deepEqual(prefsOf({ accent: 'violet', light: 'rainbow', ...{ design: 'neural', background: 'aurora', glass: true } }), FLUID_DEFAULTS);
});

test('the AI light: every place on its own; calm on the phone while agents work', () => {
  assert.equal(FLUID_DEFAULTS.light, null);
  assert.deepEqual(aiLightSettings(AI_LIGHT_DEFAULT), { composer: true, window: 'always', runBar: 'lit', pull: true, palette: 'spectrum' });
  assert.deepEqual([aiLightSettings(AI_LIGHT_PHONE).window, aiLightSettings(AI_LIGHT_PHONE).runBar], ['alerts', 'alerts']);
  const off = aiLightSettings(AI_LIGHT_OFF);
  assert.deepEqual([off.composer, off.window, off.runBar], [false, 'off', 'plain']);
});

test('an agent\'s screen on the phone: one place leads, and the three choices differ while it works', () => {
  const shown = (window: 'always' | 'alerts' | 'off', wants: boolean, composer = true) => {
    const l = agentScreenLight({ runBar: 'lit', composer, window }, wants);
    assert.equal(l.runBar, 'plain');
    // As the library decides (planLight): the edge is lit always, or only when the agent wants you.
    return [l.window === 'always' || (l.window === 'alerts' && wants) ? 'edge' : '', l.composer ? 'field' : ''].join('');
  };
  assert.deepEqual([shown('always', false), shown('alerts', false), shown('off', false)], ['edge', 'field', 'field']);
  assert.deepEqual([shown('always', true), shown('alerts', true), shown('off', true)], ['edge', 'edge', 'field']);
  assert.deepEqual([shown('always', false, false), shown('alerts', false, false), shown('off', true, false)], ['edge', '', '']);
});

test('a saved light of an older version carries over', () => {
  // One word until 2026-12-11: "alerts" was the default (no choice), "always" more light, "off" none.
  for (const none of ['alerts', 'always', undefined, 'rainbow']) assert.equal(aiLightOf(none), null);
  assert.deepEqual(aiLightOf('off'), { ...AI_LIGHT_OFF, chosen: true });
  // Until 2026-12-23 the default was saved along with any other preference: no choice, unless it was made since.
  assert.equal(aiLightOf({ ...AI_LIGHT_DEFAULT }), null);
  assert.deepEqual(aiLightOf({ ...AI_LIGHT_DEFAULT, chosen: true }), { ...AI_LIGHT_DEFAULT, chosen: true });
  // A part that is missing or unknown takes the default, the rest is kept.
  assert.deepEqual(aiLightOf({ runBar: 'hidden', composer: 'yes', window: 'alerts' }), { runBar: 'alerts', composer: true, window: 'alerts', chosen: true });
  // The island was a choice of its own: lit with everything else off, no setting could turn it off any more.
  assert.deepEqual(aiLightOf({ runBar: 'lit', composer: false, window: 'off', chosen: true }), { ...AI_LIGHT_OFF, chosen: true });
});

test('a change of one preference keeps the others', () => {
  setFluidPrefs({ accent: 'orange' });
  assert.equal(fluidPrefs().light, null, 'an accent is no choice of light');
  setAiLight(AI_LIGHT_DEFAULT);
  setFluidPrefs({ accent: 'teal' });
  assert.deepEqual(fluidPrefs(), { ...FLUID_DEFAULTS, light: { ...AI_LIGHT_DEFAULT, chosen: true }, accent: 'teal' });
  setFluidPrefs(FLUID_DEFAULTS);
});

test('the side of Allow: right unless "left" was chosen, and kept with the rest', () => {
  assert.equal(prefsOf({}).yes, 'right');
  for (const odd of ['middle', true, 1, null]) assert.equal(prefsOf({ yes: odd }).yes, 'right');
  setFluidPrefs({ yes: 'left' });
  setFluidPrefs({ accent: 'teal' });
  assert.equal(fluidPrefs().yes, 'left');
  setFluidPrefs(FLUID_DEFAULTS);
});
