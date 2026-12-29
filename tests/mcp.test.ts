import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { toMarkdown } from '../api/_lib/markdown.js';
import { norm, terms } from '../api/_lib/mcp.js';

const md = (html: string) => {
  const { document } = parseHTML('<!doctype html><html><body></body></html>');
  document.body.innerHTML = html;
  return toMarkdown(document.body, { file: (id) => `anexo:${id}`, image: (src) => src });
};

test('pesquisa: acentos, maiúsculas e aspas', () => {
  assert.equal(norm('Reunião de DIREÇÃO'), 'reuniao de direcao');
  assert.deepEqual(terms('  Cláusula "Quinta Avenida" pt '), ['clausula', 'quinta avenida', 'pt']);
  assert.deepEqual(terms('" "'), []);
  assert.deepEqual(terms(''), []);
});

test('Markdown: listas, tarefas, tabelas, destaques e anexos', () => {
  assert.equal(md('<h2>Título</h2><p>um <strong>dois</strong></p>'), '## Título\n\num **dois**\n');
  assert.equal(md('<ul data-type="taskList"><li data-checked="true"><p>a</p></li><li><p>b</p></li></ul>'), '- [x] a\n- [ ] b\n');
  assert.equal(md('<table><tbody><tr><th>x|y</th></tr><tr><td>1</td></tr></tbody></table>'), '| x\\|y |\n| --- |\n| 1 |\n');
  assert.equal(md('<div data-type="callout" data-icon="💡"><p>ideia</p></div>'), '> 💡 ideia\n');
  assert.equal(md('<div data-type="file" data-id="f1" data-name="a.pdf"></div>'), '[📎 a.pdf](anexo:f1)\n');
  assert.equal(md(''), '\n');
});

test('Markdown: índice, fórmulas e resultados de tabelas', () => {
  const out = md('<h1>Vendas</h1><h2>Lisboa</h2><div data-type="toc"></div><p>Dá <span data-type="inline-math" data-latex="x^2">$x^2$</span></p><div data-type="block-math" data-latex="\\frac{a}{b}">$$\\frac{a}{b}$$</div><table><tbody><tr><th>Qtd</th></tr><tr><td><p><span data-type="calc" data-op="soma" data-dir="col">14</span></p></td></tr></tbody></table>');
  assert.match(out, /- Vendas\n {2}- Lisboa/);
  assert.match(out, /Dá \$x\^2\$/);
  assert.match(out, /\$\$\\frac\{a\}\{b\}\$\$/);
  assert.match(out, /\| 14 \|/);
});
