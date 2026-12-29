import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findEmojis, type Emoji } from '../src/editor/emoji.ts';

const list: Emoji[] = JSON.parse(readFileSync(new URL('../src/editor/emojis.json', import.meta.url), 'utf8'));
const has = (q: string, e: string) => assert.ok(findEmojis(list, q).some((x) => x[0] === e), `${q} -> ${findEmojis(list, q).map((x) => x[0]).join(' ')}`);

test('emojis: palavras do dia a dia, sem acentos', () => {
  has('coracao', '❤️'); has('festa', '🎉'); has('hotel', '🏨'); has('telemovel', '📱'); has('comboio', '🚆'); has('obrigado', '🙏');
  has('café', '☕'); has('fixe', '👍'); has('portugal', '🇵🇹'); has('autocarro', '🚌'); has('aviso', '⚠️');
  assert.deepEqual(findEmojis(list, ''), []);
  assert.deepEqual(findEmojis(list, 'p'), []); // «:p» e «10:3» não abrem o menu
  assert.deepEqual(findEmojis(list, '30'), []);
});
