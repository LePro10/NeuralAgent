import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AGENT_MARKS, agentMarkId, agentMarkSvg, type MarkShape } from './agentMarks.ts';

/** Agents of the catalog that show the terminal symbol, each with its reason (no usable mark, not allowed, …). */
const WITHOUT: Record<string, string> = {};

const root = new URL('../../../../', import.meta.url);
const catalog = [...readFileSync(new URL('crates/na-daemon/src/catalog.rs', root), 'utf8').matchAll(/^ {8}id: "([^"]+)"/gm)].map((m) => m[1]!);

/** Contrast of two hex colours (WCAG). */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

test('every agent of the catalog has its mark, or a stated reason', () => {
  assert.ok(catalog.length >= 13, `read ${catalog.length} agents from catalog.rs`);
  for (const id of catalog) assert.ok(agentMarkId(id) || WITHOUT[id], `${id} has no mark (agentMarks.ts) and no reason (here)`);
  const used = catalog.map(agentMarkId);
  for (const id of Object.keys(AGENT_MARKS)) assert.ok(used.includes(id as never), `${id} belongs to no agent of the catalog`);
  assert.equal(new Set(used).size, used.length, 'two agents share a mark');
});

test('what is not an agent has no mark', () => {
  for (const id of [undefined, '', 'shell', 'custom', 'install', 'toString', 'constructor']) assert.equal(agentMarkId(id), null);
  assert.equal(agentMarkSvg('shell'), '');
});

test('brand colours are visible on the paper of both appearances', () => {
  for (const [id, mark] of Object.entries(AGENT_MARKS)) {
    for (const { brand } of mark.shapes as readonly MarkShape[]) {
      if (!brand) continue;
      const [light, dark] = typeof brand === 'string' ? [brand, brand] : brand;
      assert.ok(contrast(light, '#fbfbfc') >= 3, `${id}: ${light} on light paper`);
      assert.ok(contrast(dark, '#1b1b1e') >= 3, `${id}: ${dark} on dark paper`);
    }
  }
});

test('the SVG for plain HTML: ink in mono, own colours in brand', () => {
  assert.doesNotMatch(agentMarkSvg('claude'), /#/);
  assert.match(agentMarkSvg('claude', { tone: 'brand', size: 32 }), /width="32".*fill="#D97757"/);
  assert.match(agentMarkSvg('qwen', { tone: 'brand' }), /fill="light-dark\(#[0-9A-F]{6}, #[0-9A-F]{6}\)"/);
  assert.match(agentMarkSvg('codex'), /data-logo="openai"/);
});
