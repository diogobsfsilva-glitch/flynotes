// Cálculos nas tabelas: um resultado dentro de uma célula que soma (multiplica, faz a média…) o que está acima
// ou à esquerda e se atualiza sozinho. Com um filtro ativo, conta só com as linhas que estão à vista.
import { Node, mergeAttributes, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { TableMap, addColumn, addRow } from '@tiptap/pm/tables';
import type { Node as PMNode } from '@tiptap/pm/model';
import { cellAround, filterState, hiddenRow, parseValue, plainCell } from './tableText';

export type CalcOp = 'soma' | 'subtrair' | 'multiplicar' | 'dividir' | 'media' | 'contar' | 'minimo' | 'maximo';
export type CalcDir = 'col' | 'row';
export interface Calc { op: CalcOp; dir: CalcDir }
export interface CalcCell { text: string; header?: boolean; calc?: Calc | null }

export const CALC_OPS: { op: CalcOp; label: string; title: string; icon: string }[] = [
  { op: 'soma', label: 'Somar', title: 'Total', icon: '∑' },
  { op: 'media', label: 'Média', title: 'Média', icon: 'x̄' },
  { op: 'subtrair', label: 'Subtrair', title: 'Diferença', icon: '−' },
  { op: 'multiplicar', label: 'Multiplicar', title: 'Produto', icon: '×' },
  { op: 'dividir', label: 'Dividir', title: 'Quociente', icon: '÷' },
  { op: 'contar', label: 'Contar preenchidas', title: 'Contagem', icon: '#' },
  { op: 'minimo', label: 'Valor mais baixo', title: 'Mínimo', icon: '↓' },
  { op: 'maximo', label: 'Valor mais alto', title: 'Máximo', icon: '↑' },
];
export const calcTitle = (op: string) => CALC_OPS.find((o) => o.op === op)?.title || 'Total';

// ---------- Contas (sem depender do editor) ----------
interface Num { v: number; dec: number; unit: string }
const NONE = '—';

function readNumber(text: string): Num | null {
  const p = parseValue(text);
  if (p.kind !== 'num') return null;
  const bare = text.replace(/[€$£%\s]/g, '');
  const dec = bare.match(/,(\d+)$/)?.[1] ?? (/\.\d{3}$/.test(bare) ? '' : bare.match(/\.(\d+)$/)?.[1]) ?? '';
  return { v: p.v as number, dec: dec.length, unit: text.match(/[€$£%]/)?.[0] || '' };
}

function run(op: CalcOp, nums: Num[]): Num | null {
  if (!nums.length) return null;
  const dec = Math.max(...nums.map((n) => n.dec));
  const money = nums.find((n) => n.unit && n.unit !== '%')?.unit || '';
  const unit = money || (nums.every((n) => n.unit === '%') ? '%' : '');
  // 200 € × 10 % são 20 €: numa multiplicação ou divisão com outros valores, a percentagem é uma fração
  const mixed = nums.some((n) => n.unit !== '%');
  const vs = nums.map((n) => ((op === 'multiplicar' || op === 'dividir') && mixed && n.unit === '%' ? n.v / 100 : n.v));
  const rest = vs.slice(1);
  const two = Math.max(2, dec);
  switch (op) {
    case 'soma': return { v: vs.reduce((a, b) => a + b, 0), dec, unit };
    case 'subtrair': return { v: rest.reduce((a, b) => a - b, vs[0]), dec, unit };
    case 'multiplicar': return { v: vs.reduce((a, b) => a * b, 1), dec: two, unit: money };
    case 'dividir': return rest.some((v) => v === 0) ? null : { v: rest.reduce((a, b) => a / b, vs[0]), dec: two, unit: nums.filter((n) => n.unit === money).length > 1 ? '' : money };
    case 'media': return { v: vs.reduce((a, b) => a + b, 0) / vs.length, dec: two, unit };
    case 'minimo': return nums.reduce((a, b) => (b.v < a.v ? b : a));
    case 'maximo': return nums.reduce((a, b) => (b.v > a.v ? b : a));
    default: return null;
  }
}

function show(n: Num | null, exact: boolean): string {
  if (!n || !Number.isFinite(n.v)) return NONE;
  const v = Number(n.v.toPrecision(13)); // 0,1 + 0,2 = 0,3
  const whole = Number.isInteger(Number(v.toFixed(n.dec)));
  const s = v.toLocaleString('pt-PT', { maximumFractionDigits: n.dec, minimumFractionDigits: exact ? n.dec : n.unit && n.unit !== '%' && !whole ? 2 : 0 });
  return n.unit ? `${s} ${n.unit}` : s;
}

/** Resultado de um cálculo na célula (r, c). `hidden` são as linhas escondidas pelo filtro. */
export function calcText(grid: (CalcCell | null)[][], r: number, c: number, calc: Calc, hidden?: Set<number>): string {
  const cells: { cell: CalcCell; r: number; c: number }[] = [];
  if (calc.dir === 'col') for (let i = 0; i < r; i++) { const cell = grid[i]?.[c]; if (cell && !hidden?.has(i)) cells.push({ cell, r: i, c }); }
  else for (let j = 0; j < c; j++) { const cell = grid[r]?.[j]; if (cell) cells.push({ cell, r, c: j }); }
  // Os cabeçalhos e os outros resultados na mesma direção (subtotais, médias) não entram na conta
  const texts = cells.filter((x) => !x.cell.header && x.cell.calc?.dir !== calc.dir).map((x) => (x.cell.calc ? calcText(grid, x.r, x.c, x.cell.calc, hidden) : x.cell.text));
  if (calc.op === 'contar') return String(texts.filter((t) => t.trim() && t !== NONE).length);
  const nums = texts.map(readNumber).filter((n): n is Num => !!n);
  return show(run(calc.op, nums), ['soma', 'subtrair', 'minimo', 'maximo'].includes(calc.op));
}

// ---------- Tabela do editor -> grelha ----------
const calcIn = (cell: PMNode): { node: PMNode; at: number } | null => {
  let out: { node: PMNode; at: number } | null = null;
  cell.descendants((n, p) => { if (!out && n.type.name === 'tableCalc') out = { node: n, at: p }; return !out; });
  return out;
};
const calcOf = (n: PMNode): Calc => ({ op: n.attrs.op, dir: n.attrs.dir });

export function gridOf(table: PMNode): (CalcCell | null)[][] {
  const map = TableMap.get(table);
  const seen = new Set<number>();
  return Array.from({ length: map.height }, (_, r) => Array.from({ length: map.width }, (_, c) => {
    const at = map.map[r * map.width + c];
    if (seen.has(at)) return null; // células juntas contam uma vez
    seen.add(at);
    const cell = table.nodeAt(at)!;
    const calc = calcIn(cell);
    return { text: plainCell(cell), header: cell.type.name === 'tableHeader', calc: calc && calcOf(calc.node) };
  }));
}

/** Percorre os resultados de uma tabela. `fn` recebe a posição do resultado no documento. */
function eachCalc(table: PMNode, pos: number, fn: (at: number, node: PMNode, r: number, c: number) => void) {
  const map = TableMap.get(table);
  for (const cellPos of new Set(map.map)) {
    const cell = table.nodeAt(cellPos)!;
    const rect = map.findCell(cellPos);
    cell.descendants((n, p) => { if (n.type.name === 'tableCalc') fn(pos + 1 + cellPos + 1 + p, n, rect.top, rect.left); return true; });
  }
}
function eachTable(doc: PMNode, fn: (table: PMNode, pos: number) => void) {
  doc.descendants((n, p) => { if (n.type.name !== 'table') return !n.isTextblock; if (calcIn(n)) fn(n, p); return true; });
}

const key = new PluginKey('tableCalc');
export const TableCalc = Node.create<{ edit?: (editor: Editor, pos: number) => void }>({
  name: 'tableCalc',
  group: 'inline',
  inline: true,
  atom: true,
  addOptions() { return { edit: undefined }; },
  addAttributes() {
    return {
      op: { default: 'soma', parseHTML: (el) => (CALC_OPS.some((o) => o.op === el.getAttribute('data-op')) ? el.getAttribute('data-op') : 'soma'), renderHTML: (a) => ({ 'data-op': a.op }) },
      dir: { default: 'col', parseHTML: (el) => (el.getAttribute('data-dir') === 'row' ? 'row' : 'col'), renderHTML: (a) => ({ 'data-dir': a.dir }) },
      value: { default: '', parseHTML: (el) => el.textContent || '', renderHTML: () => ({}) },
    };
  },
  parseHTML() { return [{ tag: 'span[data-type="calc"]' }]; },
  renderHTML({ node, HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'calc' }), node.attrs.value || '']; },
  renderText({ node }) { return node.attrs.value || ''; },
  addNodeView() {
    return ({ node, editor, getPos, decorations }) => {
      const dom = document.createElement('span');
      dom.className = 'calc';
      dom.contentEditable = 'false';
      const paint = (decos: readonly any[]) => {
        const seen = decos.find((d) => d.spec?.shown !== undefined)?.spec.shown;
        dom.textContent = seen ?? node.attrs.value ?? '';
        dom.classList.toggle('filtered', seen !== undefined);
        dom.title = `${calcTitle(node.attrs.op)} ${node.attrs.dir === 'row' ? 'das células à esquerda' : 'das células acima'}${seen !== undefined ? ' (só as linhas à vista)' : ''}${editor.isEditable ? ' · toque para mudar' : ''}`;
      };
      paint(decorations);
      dom.onclick = () => { const pos = getPos(); if (pos != null && editor.isEditable) this.options.edit?.(editor as Editor, pos); };
      return { dom, update: (n, d) => { if (n.type.name !== 'tableCalc') return false; node = n; paint(d); return true; } };
    };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key,
      // Os resultados ficam gravados na nota (para a pesquisa, a exportação e os outros dispositivos)
      appendTransaction(trs, _old, state) {
        if (!trs.some((t) => t.docChanged)) return null;
        const tr = state.tr;
        eachTable(state.doc, (table, pos) => {
          const grid = gridOf(table);
          eachCalc(table, pos, (at, node, r, c) => {
            const value = calcText(grid, r, c, calcOf(node));
            if (value !== node.attrs.value) tr.setNodeMarkup(at, undefined, { ...node.attrs, value });
          });
        });
        return tr.docChanged ? tr : null;
      },
      props: {
        decorations(state) {
          const f = filterState(state);
          const table = f?.query ? state.doc.nodeAt(f.pos) : null;
          if (!f || table?.type.name !== 'table' || !calcIn(table)) return null;
          const hidden = new Set<number>();
          table.forEach((row, _o, i) => { if (hiddenRow(row, i, f.query)) hidden.add(i); });
          const grid = gridOf(table);
          const decos: Decoration[] = [];
          eachCalc(table, f.pos, (at, node, r, c) => {
            const shown = calcText(grid, r, c, calcOf(node), hidden);
            if (shown !== node.attrs.value) decos.push(Decoration.node(at, at + 1, {}, { shown }));
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
    })];
  },
});

// ---------- Pôr, mudar e tirar ----------
/** O que daria cada conta a partir da célula do cursor (para escolher já a ver o resultado). */
export function previewCalcs(state: EditorState, dir: CalcDir, at?: number): { op: CalcOp; text: string }[] {
  const sel = cellAround(state, at);
  if (!sel) return [];
  const grid = gridOf(sel.table);
  // Uma célula já com um resultado (ou vazia) conta a partir de si; outra conta com a coluna ou a linha toda
  const own = free(sel.cell);
  const r = dir === 'col' && !own ? sel.map.height : sel.rect.top;
  const c = dir === 'row' && !own ? sel.map.width : sel.rect.left;
  return CALC_OPS.map(({ op }) => ({ op, text: calcText(grid, r, c, { op, dir }) }));
}
const free = (cell: PMNode) => !cell.textContent.trim() && (!plainCell(cell) || !!calcIn(cell));

export function insertCalc(editor: Editor, calc: Calc, allRows: boolean) {
  const { state } = editor;
  const sel = cellAround(state);
  if (!sel) return;
  const { map, rect, start } = sel;
  let tr = state.tr;
  let { r, c } = { r: rect.top, c: rect.left };
  let label: [number, number] | null = null;
  const cellIn = (table: PMNode, i: number, j: number) => { const m = TableMap.get(table); return table.nodeAt(m.map[i * m.width + j])!; };
  if (calc.dir === 'col') {
    if (!free(sel.cell) || !r) r = map.height - 1;
    if (!r || !free(cellIn(sel.table, r, c))) { tr = addRow(tr, { map, tableStart: start, table: sel.table } as any, map.height); r = map.height; if (c) label = [r, 0]; }
  } else {
    if (!free(sel.cell) || !c) c = map.width - 1;
    if (!c || !free(cellIn(sel.table, r, c))) { tr = addColumn(tr, { map, tableStart: start, table: sel.table } as any, map.width); c = map.width; if (sel.table.firstChild!.firstChild?.type.name === 'tableHeader') label = [0, c]; }
  }
  const table = () => tr.doc.nodeAt(start - 1)!;
  const fill = (i: number, j: number, node: PMNode) => {
    const t = table();
    const m = TableMap.get(t);
    const at = start + m.map[i * m.width + j];
    const cell = t.nodeAt(at - start)!;
    tr.replaceWith(at + 1, at + 1 + cell.content.size, state.schema.nodes.paragraph.create(null, node));
    return at + 2;
  };
  const make = () => state.schema.nodes.tableCalc.create({ ...calc });
  const grid = gridOf(table());
  const rows = calc.dir === 'row' && allRows
    ? grid.map((_, i) => i).filter((i) => {
      const row = grid[i];
      if (!row[c] || row[c]!.header || (row[c]!.text && !row[c]!.calc)) return false;
      const total = row.some((x) => x?.calc?.dir === 'col'); // na linha dos totais, só somas e diferenças fazem sentido
      return i === r || (row.slice(0, c).some((x) => x?.text) && (!total || calc.op === 'soma' || calc.op === 'subtrair'));
    })
    : [r];
  let end = 0;
  for (const i of rows) { const p = fill(i, c, make()); if (i === r || !end) end = p; }
  if (label && !cellIn(table(), ...label).textContent) fill(label[0], label[1], state.schema.text(calcTitle(calc.op), label[0] ? [state.schema.marks.bold.create()] : []));
  if (end) tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(end, tr.doc.content.size))));
  editor.view.dispatch(tr.scrollIntoView());
}

export function changeCalc(editor: Editor, pos: number, calc: Calc | null) {
  const node = editor.state.doc.nodeAt(pos);
  if (node?.type.name !== 'tableCalc') return;
  editor.view.dispatch(calc ? editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...calc }) : editor.state.tr.delete(pos, pos + 1));
}
