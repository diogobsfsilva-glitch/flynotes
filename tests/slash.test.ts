import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterSlash, slashItems } from '../src/editor/slash.ts';

const all = slashItems(() => ({}) as any);
const ids = (q: string, favs: string[] = []) => filterSlash(all, q, favs).map((i) => i.id);

test('procura sem acentos, com espaços e por outras palavras', () => {
  assert.equal(ids('tabela')[0], 'tabela');
  assert.equal(ids('Título 2')[0], 'h2');
  assert.equal(ids('titulo2')[0], 'h2');
  assert.equal(ids('secao')[0], 'seccao');
  assert.equal(ids('lista')[0], 'verificacao');
  assert.ok(ids('pdf').includes('pagina'));
  assert.equal(ids('decisao')[0], 'destaque-decisao');
  assert.deepEqual(ids('zzz'), []);
});

test('favoritos no topo, sem repetidos, e variantes escondidas até se escrever', () => {
  const list = filterSlash(all, '', ['tabela', 'nao-existe']);
  assert.equal(list[0].id, 'tabela');
  assert.equal(list[0].group, 'Favoritos');
  assert.equal(list.filter((i) => i.id === 'tabela').length, 1);
  assert.ok(!list.some((i) => i.id.startsWith('destaque-')));
  assert.equal(ids('lista', ['numerada'])[0], 'numerada');
});

test('identificadores únicos', () => assert.equal(new Set(all.map((i) => i.id)).size, all.length));
