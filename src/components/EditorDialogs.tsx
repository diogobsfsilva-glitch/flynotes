// Janelas do editor: escrever uma fórmula e escolher um cálculo de tabela.
import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Modal, showModal } from '../ui';
import { drawMath } from '../editor/math';
import { CALC_OPS, changeCalc, insertCalc, previewCalcs, type CalcDir } from '../editor/calc';

const SAMPLES: [string, string][] = [
  ['Fração', '\\frac{a}{b}'], ['Potência', 'x^{2}'], ['Índice', 'x_{1}'], ['Raiz', '\\sqrt{x}'], ['Soma', '\\sum_{i=1}^{n} x_i'], ['Média', '\\bar{x}'],
  ['Vezes', '\\times '], ['Percentagem', '\\% '], ['Aprox.', '\\approx '], ['Menor ou igual', '\\le '], ['Texto', '\\text{receita} '],
];

function FormulaDialog({ latex, block, isNew, done }: { latex: string; block: boolean; isNew: boolean; done: (v: { latex: string; block: boolean } | 'remove' | null) => void }) {
  const [v, setV] = useState(latex);
  const [own, setOwn] = useState(block);
  const view = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!view.current) return; if (v.trim()) drawMath(view.current, v, own); else view.current.textContent = 'A fórmula aparece aqui'; }, [v, own]);
  const add = (s: string) => {
    const el = box.current!;
    const [a, b] = [el.selectionStart, el.selectionEnd];
    setV(v.slice(0, a) + s + v.slice(b));
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(a + s.length, a + s.length); });
  };
  const save = () => v.trim() && done({ latex: v.trim(), block: own });
  return (
    <Modal title={isNew ? 'Inserir fórmula' : 'Mudar fórmula'} onClose={() => done(null)}
      footer={<>{!isNew && <button className="btn danger-text" onClick={() => done('remove')}>Tirar</button>}<span className="flex-1" /><button className="btn" onClick={() => done(null)}>Cancelar</button><button className="btn primary" disabled={!v.trim()} onClick={save}>Guardar</button></>}>
      <div className={'math-view' + (v.trim() ? '' : ' muted')} ref={view} aria-live="polite" />
      <textarea ref={box} className="input math-code" rows={3} value={v} autoFocus spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label="Fórmula em LaTeX" placeholder="Ex.: \text{RevPAR} = \frac{\text{receita}}{\text{quartos}}"
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } }} />
      <div className="math-samples">{SAMPLES.map(([l, s]) => <button key={l} className="btn small" onMouseDown={(e) => e.preventDefault()} onClick={() => add(s)}>{l}</button>)}</div>
      <label className="check"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> Numa linha própria, ao centro</label>
    </Modal>
  );
}

export async function editFormula(editor: Editor, pos?: number) {
  const node = pos === undefined ? null : editor.state.doc.nodeAt(pos);
  const wasBlock = node?.type.name === 'blockMath';
  const r = await showModal<{ latex: string; block: boolean } | 'remove' | null>((done) => <FormulaDialog latex={node?.attrs.latex || ''} block={wasBlock} isNew={!node} done={done} />);
  if (!r || editor.isDestroyed) return;
  if (!node) { if (r !== 'remove') editor.chain().focus().insertFormula(r.latex, r.block).run(); return; }
  const cur = editor.state.doc.nodeAt(pos!);
  if (cur?.type !== node.type) return; // a nota mudou entretanto
  const end = pos! + cur.nodeSize;
  if (r === 'remove') editor.chain().focus().deleteRange({ from: pos!, to: end }).run();
  else if (r.block === wasBlock) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos!, undefined, { latex: r.latex }));
  else editor.chain().focus().insertContentAt({ from: pos!, to: end }, { type: r.block ? 'blockMath' : 'inlineMath', attrs: { latex: r.latex } }).run();
}

function CalcDialog({ editor, pos, done }: { editor: Editor; pos?: number; done: (v: { op: any; dir: CalcDir; all: boolean } | 'remove' | null) => void }) {
  const node = pos === undefined ? null : editor.state.doc.nodeAt(pos);
  const [views] = useState(() => ({ col: previewCalcs(editor.state, 'col', pos), row: previewCalcs(editor.state, 'row', pos) }));
  const has = (d: CalcDir) => views[d].some((x) => x.op === 'soma' && x.text !== '—');
  const [dir, setDir] = useState<CalcDir>(node?.attrs.dir || (!has('col') && has('row') ? 'row' : 'col'));
  const [all, setAll] = useState(true);
  return (
    <Modal title="Cálculo na tabela" onClose={() => done(null)} footer={node ? <button className="btn danger-text" onClick={() => done('remove')}>Tirar o cálculo</button> : undefined}>
      <div className="seg calc-dir">
        <button className={dir === 'col' ? 'on' : ''} onClick={() => setDir('col')}>Coluna (de cima para baixo)</button>
        <button className={dir === 'row' ? 'on' : ''} onClick={() => setDir('row')}>Linha (da esquerda)</button>
      </div>
      {!node && dir === 'row' && <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Em todas as linhas da tabela</label>}
      <div className="calc-ops">
        {CALC_OPS.map((o, i) => (
          <button key={o.op} className={'choice' + (node?.attrs.op === o.op && node?.attrs.dir === dir ? ' on' : '')} onClick={() => done({ op: o.op, dir, all })}>
            <span className="choice-icon">{o.icon}</span><span className="flex-1"><strong>{o.label}</strong></span><span className="calc-res">{views[dir][i]?.text}</span>
          </button>
        ))}
      </div>
      <p className="muted small">O resultado atualiza-se sozinho. Se filtrar a tabela, conta só com as linhas à vista.</p>
    </Modal>
  );
}

export async function editCalc(editor: Editor, pos?: number) {
  const r = await showModal<{ op: any; dir: CalcDir; all: boolean } | 'remove' | null>((done) => <CalcDialog editor={editor} pos={pos} done={done} />);
  if (!r || editor.isDestroyed) return;
  if (pos === undefined) { if (r !== 'remove') insertCalc(editor, { op: r.op, dir: r.dir }, r.all); }
  else changeCalc(editor, pos, r === 'remove' ? null : { op: r.op, dir: r.dir });
  editor.commands.focus();
}
