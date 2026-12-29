// Fórmulas em LaTeX, no meio do texto ou numa linha própria. O desenho (KaTeX) só é carregado quando há fórmulas.
import { InputRule, Node, mergeAttributes, type Editor } from '@tiptap/core';

export const loadKatex = async () => {
  const [k] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')]);
  return k.default;
};
/** Desenha a fórmula. Com erros, mostra o código a vermelho em vez de falhar. */
export async function drawMath(el: HTMLElement, latex: string, block: boolean) {
  try { (await loadKatex()).render(latex, el, { displayMode: block, throwOnError: false, strict: false, maxSize: 40 }); }
  catch { el.textContent = latex; }
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> { formulas: { insertFormula: (latex: string, block?: boolean) => ReturnType } }
}
/** Desfaz as trocas automáticas da escrita (x^2 -> x², 1/2 -> ½) antes de guardar a fórmula. */
const plain = (s: string) => s.replace(/²/g, '^2').replace(/³/g, '^3').replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/—/g, '--').replace(/…/g, '\\dots ').trim();
export interface MathOptions { edit?: (editor: Editor, pos: number) => void }

const make = (name: 'inlineMath' | 'blockMath') => {
  const block = name === 'blockMath';
  const tag = block ? 'div' : 'span';
  const kind = block ? 'block-math' : 'inline-math';
  const wrap = (latex: string) => (block ? `$$${latex}$$` : `$${latex}$`);
  return Node.create<MathOptions>({
    name,
    group: block ? 'block' : 'inline',
    inline: !block,
    atom: true,
    draggable: block,
    addOptions() { return { edit: undefined }; },
    addAttributes() { return { latex: { default: '', parseHTML: (el) => el.getAttribute('data-latex') || '', renderHTML: (a) => ({ 'data-latex': a.latex }) } }; },
    parseHTML() { return [{ tag: `${tag}[data-type="${kind}"]` }]; },
    // O texto da fórmula fica na nota: serve a pesquisa e quem não a sabe desenhar
    renderHTML({ node, HTMLAttributes }) { return [tag, mergeAttributes(HTMLAttributes, { 'data-type': kind }), wrap(node.attrs.latex)]; },
    renderText({ node }) { return wrap(node.attrs.latex); },
    addNodeView() {
      return ({ node, editor, getPos }) => {
        const dom = document.createElement(tag);
        dom.className = 'math ' + kind;
        dom.contentEditable = 'false';
        dom.title = editor.isEditable ? 'Toque para mudar a fórmula' : '';
        const paint = () => { if (!dom.textContent) dom.textContent = node.attrs.latex; drawMath(dom, node.attrs.latex, block); };
        paint();
        dom.onclick = () => { const pos = getPos(); if (pos != null && editor.isEditable) this.options.edit?.(editor as Editor, pos); };
        return { dom, ignoreMutation: () => true, update: (n) => { if (n.type.name !== name) return false; const same = n.attrs.latex === node.attrs.latex; node = n; if (!same) paint(); return true; } };
      };
    },
    ...(block ? {} : {
      addCommands() { return { insertFormula: (latex: string, own = false) => ({ commands }: any) => commands.insertContent(own ? { type: 'blockMath', attrs: { latex } } : [{ type: 'inlineMath', attrs: { latex } }, { type: 'text', text: ' ' }]) }; },
      // $$x^2$$ no meio do texto (com um só $, «$5 e $6» viravam fórmula)
      addInputRules() { return [new InputRule({ find: /\$\$([^$\n]+)\$\$$/, handler: ({ state, range, match }) => { state.tr.replaceWith(range.from, range.to, state.schema.nodes.inlineMath.create({ latex: plain(match[1]) })); } })]; },
    }),
  });
};
export const InlineMath = make('inlineMath');
export const BlockMath = make('blockMath');
