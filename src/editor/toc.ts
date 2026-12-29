// Índice dentro da nota: lista os títulos, atualiza-se sozinho e leva a cada um com um toque.
import { Node, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { openSections } from './blocks';

export interface Heading { level: number; text: string; i: number }
/** Títulos da nota. `i` é a ordem entre todos, também os que estão dentro de caixas e secções. */
export function headingsOf(doc: PMNode): Heading[] {
  const out: Heading[] = [];
  let i = 0;
  doc.descendants((n) => { if (n.type.name === 'heading') { if (n.textContent.trim()) out.push({ level: n.attrs.level, text: n.textContent, i }); i++; } return !n.isTextblock; });
  return out;
}
export function goHeading(editor: Editor, i: number) {
  const el = editor.view.dom.querySelectorAll('h1, h2, h3')[i] as HTMLElement | undefined;
  openSections(el);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> { noteToc: { insertToc: () => ReturnType } }
}

export const NoteToc = Node.create({
  name: 'noteToc',
  group: 'block',
  atom: true,
  draggable: true,
  parseHTML() { return [{ tag: 'div[data-type="toc"]' }]; },
  renderHTML() { return ['div', { 'data-type': 'toc' }]; }, // a lista é feita na hora; na exportação é preenchida em lib/exportHtml
  addCommands() { return { insertToc: () => ({ commands }) => commands.insertContent([{ type: this.name }, { type: 'paragraph' }]) }; },
  addNodeView() {
    return ({ editor }) => {
      const dom = document.createElement('nav');
      dom.className = 'note-toc';
      dom.contentEditable = 'false';
      dom.setAttribute('aria-label', 'Índice da nota');
      let last = '';
      const draw = () => {
        const list = headingsOf(editor.state.doc);
        const now = JSON.stringify(list);
        if (now === last) return;
        last = now;
        const head = document.createElement('div');
        head.className = 'note-toc-head';
        head.textContent = 'Índice';
        dom.replaceChildren(head);
        const top = Math.min(...list.map((h) => h.level));
        for (const h of list) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'note-toc-item l' + (h.level - top + 1);
          b.textContent = h.text;
          b.onclick = (e) => { e.preventDefault(); goHeading(editor as Editor, h.i); };
          dom.append(b);
        }
        if (!list.length) {
          const p = document.createElement('div');
          p.className = 'muted small';
          p.textContent = 'Os títulos da nota aparecem aqui. Use Título 1, 2 ou 3.';
          dom.append(p);
        }
      };
      draw();
      const on = ({ transaction }: any) => { if (transaction.docChanged) draw(); };
      editor.on('transaction', on);
      return { dom, ignoreMutation: () => true, stopEvent: (e) => e.type !== 'dragstart' && !!(e.target as HTMLElement).closest?.('button'), destroy: () => { editor.off('transaction', on); } };
    };
  },
});
