import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcText, type CalcCell, type CalcDir, type CalcOp } from '../src/editor/calc.ts';

const h = (text: string): CalcCell => ({ text, header: true });
const x = (text: string): CalcCell => ({ text });
const k = (op: CalcOp, dir: CalcDir): CalcCell => ({ text: '', calc: { op, dir } });
const col = (op: CalcOp, ...v: string[]) => calcText([[h('2026')], ...v.map((t) => [x(t)])], v.length + 1, 0, { op, dir: 'col' }).replace(/\u00a0/g, ' ');

test('soma, média e outras contas com números portugueses', () => {
  assert.equal(col('soma', '1.200,50 €', '99,50 €', 'texto', ''), '1300,00 €');
  assert.equal(col('soma', '0,1', '0,2'), '0,3');
  assert.equal(col('soma', '12 000', '500'), '12 500');
  assert.equal(col('media', '10', '20', '25'), '18,33');
  assert.equal(col('media', '80%', '70 %'), '75 %');
  assert.equal(col('subtrair', '100 €', '30 €', '−20 €'), '90 €');
  assert.equal(col('dividir', '100 €', '8'), '12,50 €');
  assert.equal(col('dividir', '100 €', '50 €'), '2');
  assert.equal(col('dividir', '1', '0'), '—');
  assert.equal(col('multiplicar', '200 €', '10%'), '20 €');
  assert.equal(col('contar', 'a', '', '3'), '2');
  assert.equal(col('minimo', '3', '-1'), '-1');
  assert.equal(col('maximo', '3', '7,5'), '7,5');
  assert.equal(col('soma', 'a', 'b'), '—');
});

test('totais por linha e por coluna, sem contar os outros resultados', () => {
  const g = [
    [h('Artigo'), h('Qtd'), h('Preço'), h('Total')],
    [x('Toalhas'), x('10'), x('4,50 €'), k('multiplicar', 'row')],
    [x('Lençóis'), x('4'), x('20 €'), k('multiplicar', 'row')],
    [x('Total'), k('soma', 'col'), k('media', 'col'), k('soma', 'col')],
    [x('Média'), null, null, k('media', 'col')],
  ];
  const at = (r: number, c: number, hidden?: Set<number>) => calcText(g, r, c, g[r][c]!.calc!, hidden).replace(/\u00a0/g, ' ');
  assert.equal(at(1, 3), '45 €');
  assert.equal(at(3, 1), '14');
  assert.equal(at(3, 3), '125 €');
  assert.equal(at(4, 3), '62,50 €');
  assert.equal(at(3, 3, new Set([2])), '45 €'); // com filtro, só as linhas à vista
});
