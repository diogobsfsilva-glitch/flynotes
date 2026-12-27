import test from 'node:test';
import assert from 'node:assert/strict';
import { movePages, nudgePages, pagePlan, parseRanges, partName, rangesLabel, turnPages, type PageRef } from '../src/lib/pdfPages.js';

const L = (s: string): PageRef[] => s.split('').map((k, page) => ({ key: k, doc: 0, page }));
const S = (l: PageRef[]) => l.map((p) => p.key).join('');

test('mover páginas mantém a ordem e não perde nenhuma', () => {
  assert.equal(S(movePages(L('abcde'), new Set(['d']), 0)), 'dabce');
  assert.equal(S(movePages(L('abcde'), new Set(['a', 'c']), 5)), 'bdeac');
  assert.equal(S(movePages(L('abcde'), new Set(['b', 'd']), 3)), 'acbde');
  assert.equal(S(nudgePages(L('abcde'), new Set(['c']), -1)), 'acbde');
  assert.equal(S(nudgePages(L('abcde'), new Set(['c']), 1)), 'abdce');
  assert.equal(S(nudgePages(L('abcde'), new Set(['a']), -1)), 'abcde');
  assert.equal(S(nudgePages(L('abcde'), new Set(['e']), 1)), 'abcde');
});

test('rodar dá a volta e só mexe nas escolhidas', () => {
  let l = L('ab');
  l = turnPages(l, new Set(['a']), -1);
  assert.deepEqual(l.map((p) => p.turn || 0), [270, 0]);
  l = turnPages(l, new Set(['a', 'b']), 1);
  assert.deepEqual(l.map((p) => p.turn || 0), [0, 90]);
});

test('intervalos', () => {
  assert.deepEqual(parseRanges('1-3, 5; 7-', 8), [[1, 2, 3], [5], [7, 8]]);
  assert.deepEqual(parseRanges('2 – 3', 3), [[2, 3]]);
  for (const bad of ['', 'abc', '0-2', '3-9', '4-2', '9']) assert.equal(typeof parseRanges(bad, 8), 'string', bad);
});

test('nomes', () => {
  assert.equal(rangesLabel([5, 1, 2, 3]), '1-3, 5');
  assert.equal(partName('contrato.PDF', [4]), 'contrato (pág. 4).pdf');
  assert.equal(partName('x.pdf', [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23]), 'x (12 páginas).pdf');
});

test('plano: páginas por ordem no documento, com a posição final de cada uma', () => {
  const list: PageRef[] = [{ key: '1', doc: 1, page: 2 }, { key: '2', doc: 0, page: 1 }, { key: '3', doc: 0, page: 0 }, { key: '4', doc: 1, page: 0 }];
  assert.deepEqual(pagePlan(list), [{ doc: 0, includePages: [0, 1], pageIndices: [2, 1] }, { doc: 1, includePages: [0, 2], pageIndices: [3, 0] }]);
});
