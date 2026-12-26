import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holdPresses } from './holdPresses.ts';

/** A click as the window hears it: `inside` a dialog or not, by hand (detail 1) or by a key (0). */
function heard(on: EventTarget, inside: boolean, detail = 1) {
  let got = false;
  const listen = () => (got = true);
  on.addEventListener('click', listen);
  const e = new Event('click', { cancelable: true });
  Object.defineProperties(e, { detail: { value: detail }, target: { value: { closest: () => (inside ? {} : null) } } });
  on.dispatchEvent(e);
  on.removeEventListener('click', listen);
  return got && !e.defaultPrevented;
}

test('a click in a dialog does not count just after its buttons changed sides', () => {
  const page = new EventTarget();
  const end = holdPresses(page, 10_000);
  assert.equal(heard(page, true), false);
  assert.equal(heard(page, false), true, 'the page around it goes on');
  assert.equal(heard(page, true, 0), true, 'the keyboard stayed on its button');
  end();
  assert.equal(heard(page, true), true);
});

test('it lets go by itself', async () => {
  const page = new EventTarget();
  holdPresses(page, 5);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(heard(page, true), true);
});
