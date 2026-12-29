// Ler o que está nas células de uma tabela: texto (com os resultados dos cálculos), números, datas e linhas filtradas.
import { PluginKey, type EditorState } from '@tiptap/pm/state';
import { TableMap } from '@tiptap/pm/tables';
import type { Node as PMNode } from '@tiptap/pm/model';

export const filterKey = new PluginKey<{ pos: number; query: string } | null>('tableFilter');
export const filterState = (state: EditorState) => filterKey.getState(state);

/** Texto de uma célula ou linha, incluindo os resultados dos cálculos. */
export const plainCell = (node: PMNode) => node.textBetween(0, node.content.size, ' ', (leaf) => (leaf.type.name === 'tableCalc' ? leaf.attrs.value || '' : '')).trim();

/** Linha de totais: tem um cálculo sobre as células acima. Fica sempre no fim e sempre à vista. */
export function isTotalRow(row: PMNode): boolean {
  let yes = false;
  row.descendants((n) => { if (n.type.name === 'tableCalc' && n.attrs.dir !== 'row') yes = true; return !yes; });
  return yes;
}
export function hiddenRow(row: PMNode, index: number, query: string): boolean {
  if (index === 0 && row.firstChild?.type.name === 'tableHeader') return false;
  return !isTotalRow(row) && !plainCell(row).toLowerCase().includes(query.toLowerCase());
}

export function parseValue(text: string): { kind: 'num' | 'date' | 'text'; v: number | string } {
  const t = text.trim();
  const date = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (date) {
    const y = +date[3] < 100 ? 2000 + +date[3] : +date[3];
    return { kind: 'date', v: new Date(y, +date[2] - 1, +date[1]).getTime() };
  }
  const iso = t.match(/^\d{4}-\d{2}-\d{2}/);
  if (iso) return { kind: 'date', v: Date.parse(t) };
  const num = t.replace(/[€$£%\s]/g, '').replace(/^[−–]/, '-');
  if (/^-?[\d.]+(,\d+)?$/.test(num) || /^-?\d+(\.\d+)?$/.test(num)) {
    const n = /,\d+$/.test(num) || /\.\d{3}/.test(num) ? Number(num.replace(/\./g, '').replace(',', '.')) : Number(num);
    if (Number.isFinite(n)) return { kind: 'num', v: n };
  }
  return { kind: 'text', v: t.toLowerCase() };
}

/** Célula (e tabela) onde está o cursor, ou a posição dada. */
export function cellAround(state: EditorState, at?: number) {
  const $p = at === undefined ? state.selection.$from : state.doc.resolve(at);
  for (let d = $p.depth; d > 1; d--) {
    if (!/^table(Cell|Header)$/.test($p.node(d).type.name)) continue;
    let k = d - 1;
    while (k > 0 && $p.node(k).type.name !== 'table') k--;
    const table = $p.node(k);
    const start = $p.start(k);
    const map = TableMap.get(table);
    return { table, start, map, cell: $p.node(d), rect: map.findCell($p.before(d) - start) };
  }
  return null;
}
