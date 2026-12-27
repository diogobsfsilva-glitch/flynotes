// Blocos novos do editor: caixas de destaque, secções que abrem e fecham e quebra de página.
import { Node, mergeAttributes, type Editor } from '@tiptap/core';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import { Fragment, type NodeType } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { findWrapping } from '@tiptap/pm/transform';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    flyBlocks: {
      /** Põe a seleção numa caixa de destaque (ou muda o tipo da caixa onde está o cursor). */
      setCallout: (kind?: string) => ReturnType;
      unsetCallout: () => ReturnType;
      /** Põe a seleção dentro de uma secção com título, que abre e fecha. */
      setSection: () => ReturnType;
      setPageBreak: () => ReturnType;
    };
  }
}

export const CALLOUTS: { kind: string; icon: string; label: string }[] = [
  { kind: 'ideia', icon: '💡', label: 'Ideia' },
  { kind: 'info', icon: 'ℹ️', label: 'Informação' },
  { kind: 'decisao', icon: '✅', label: 'Decisão' },
  { kind: 'aviso', icon: '⚠️', label: 'Aviso' },
  { kind: 'importante', icon: '❗', label: 'Importante' },
  { kind: 'pergunta', icon: '❓', label: 'Pergunta' },
  { kind: 'nota', icon: '📌', label: 'Nota' },
];
export const calloutOf = (kind: unknown) => CALLOUTS.find((c) => c.kind === kind) || CALLOUTS[0];

/** Tenta no bloco do cursor e, se aí não couber (por exemplo, num ponto de uma lista), no bloco que o contém. */
function eachRange(state: EditorState, fn: (range: NonNullable<ReturnType<EditorState['selection']['$from']['blockRange']>>) => boolean): boolean {
  const { $from, $to } = state.selection;
  for (let d = $from.depth; d >= 0; d--) {
    const range = $from.blockRange($to, (n) => n === $from.node(d));
    if (range && range.depth === d && fn(range)) return true;
  }
  return false;
}

function parentOf(state: EditorState, name: string) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === name) return { node: $from.node(d), pos: $from.before(d), depth: d };
  return null;
}

export const Callout = Node.create<{ choose?: (current: string) => Promise<string | null> }>({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addOptions() { return { choose: undefined }; },
  addAttributes() {
    return { kind: { default: 'ideia', parseHTML: (el) => calloutOf(el.getAttribute('data-kind')).kind, renderHTML: (a) => ({ 'data-kind': a.kind, 'data-icon': calloutOf(a.kind).icon }) } };
  },
  parseHTML() { return [{ tag: 'div[data-type="callout"]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0]; },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('div');
      dom.className = 'callout';
      const icon = document.createElement('button');
      icon.type = 'button';
      icon.contentEditable = 'false';
      icon.className = 'callout-icon';
      const contentDOM = document.createElement('div');
      contentDOM.className = 'callout-body';
      dom.append(icon, contentDOM);
      const paint = () => {
        const c = calloutOf(node.attrs.kind);
        dom.dataset.kind = c.kind;
        icon.textContent = c.icon;
        icon.title = editor.isEditable ? `${c.label} · clique para mudar` : c.label;
        icon.setAttribute('aria-label', icon.title);
      };
      paint();
      icon.onmousedown = (e) => e.preventDefault();
      icon.onclick = async () => {
        if (!editor.isEditable || !this.options.choose) return;
        const kind = await this.options.choose(node.attrs.kind);
        const pos = getPos();
        if (!kind || pos == null || editor.isDestroyed || editor.state.doc.nodeAt(pos)?.type.name !== 'callout') return;
        if (kind === 'remover') editor.chain().setTextSelection(pos + 2).unsetCallout().focus().run();
        else editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { kind }));
      };
      return {
        dom,
        contentDOM,
        stopEvent: (e) => icon.contains(e.target as globalThis.Node),
        ignoreMutation: (m) => m.type !== 'selection' && !contentDOM.contains(m.target),
        update: (n) => { if (n.type.name !== 'callout') return false; node = n; paint(); return true; },
      };
    };
  },
  addCommands() {
    return {
      setCallout: (kind = 'ideia') => ({ state, tr, dispatch }) => {
        const cur = parentOf(state, 'callout');
        if (cur) { if (dispatch) tr.setNodeMarkup(cur.pos, undefined, { kind }); return true; }
        return eachRange(state, (range) => {
          const wrap = findWrapping(range, this.type, { kind });
          if (!wrap) return false;
          if (dispatch) tr.wrap(range, wrap);
          return true;
        });
      },
      unsetCallout: () => ({ state, tr, dispatch }) => {
        const cur = parentOf(state, 'callout');
        if (!cur) return false;
        if (dispatch) {
          const { from } = state.selection;
          tr.replaceWith(cur.pos, cur.pos + cur.node.nodeSize, cur.node.content);
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.max(0, from - 1))));
        }
        return true;
      },
    };
  },
});

/** Mostra o conteúdo das secções fechadas que contêm este elemento (procurar, índice, ligações para títulos). */
export function openSections(el: Element | null | undefined) {
  for (let d = el?.closest('div[data-type="details"]'); d; d = d.parentElement?.closest('div[data-type="details"]')) {
    if (d.classList.contains('is-open')) continue;
    d.classList.add('is-open');
    d.querySelector(':scope > button')?.setAttribute('aria-label', 'Fechar secção');
    d.querySelector(':scope > div > div[data-type="detailsContent"]')?.dispatchEvent(new Event('toggleDetailsContent'));
  }
}
export function openSectionsAt(editor: Editor, pos: number) {
  const { node } = editor.view.domAtPos(pos);
  openSections(node instanceof Element ? node : node.parentElement);
}

function sectionFrom(state: EditorState, tr: Transaction, details: NodeType, apply: boolean): number | null {
  const { detailsSummary, detailsContent } = state.schema.nodes;
  let at: number | null = null;
  eachRange(state, (range) => {
    const inner: any[] = [];
    for (let i = range.startIndex; i < range.endIndex; i++) inner.push(range.parent.child(i));
    const content = Fragment.from(inner);
    if (!detailsContent.validContent(content) || !range.parent.canReplaceWith(range.startIndex, range.endIndex, details)) return false;
    at = range.start;
    if (apply) {
      tr.replaceWith(range.start, range.end, details.create(null, [detailsSummary.create(), detailsContent.create(null, content)]));
      tr.setSelection(TextSelection.create(tr.doc, range.start + 2)).scrollIntoView();
    }
    return true;
  });
  return at;
}

// Abrir ou fechar não altera a nota (senão, só de ler, a data «Atualizada» mudava): as secções abrem sempre fechadas.
export const Section = Details.extend({
  addKeyboardShortcuts() {
    const parent = this.parent?.() || {};
    return {
      ...parent,
      // No título de uma secção aberta: usa a primeira linha se estiver vazia, em vez de criar outra
      Enter: (p) => {
        const { state, view } = this.editor;
        const { $head, empty } = state.selection;
        if (empty && $head.parent.type.name === 'detailsSummary') {
          const at = $head.after();
          const content = state.doc.nodeAt(at);
          const first = content?.firstChild;
          const dom = view.nodeDOM(at) as HTMLElement | null;
          if (first?.isTextblock && !first.content.size && dom && !dom.hasAttribute('hidden')) {
            view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at + 2)).scrollIntoView());
            return true;
          }
        }
        return parent.Enter?.(p) ?? false;
      },
    };
  },
  addCommands() {
    return {
      ...this.parent?.(),
      setSection: () => ({ state, tr, dispatch, editor }: any) => {
        const at = sectionFrom(state, tr, this.type, !!dispatch);
        if (at === null) return false;
        if (dispatch) requestAnimationFrame(() => { if (!editor.isDestroyed) openSectionsAt(editor, at + 2); });
        return true;
      },
    } as any;
  },
}).configure({ renderToggleButton: ({ element, isOpen }) => { element.contentEditable = 'false'; element.setAttribute('aria-label', isOpen ? 'Fechar secção' : 'Abrir secção'); } });

export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  // É uma linha <hr>: onde a quebra não for conhecida, vê-se uma linha divisória
  parseHTML() { return [{ tag: 'hr[data-type="page-break"]', priority: 60 }]; },
  renderHTML() { return ['hr', { 'data-type': 'page-break' }]; },
  addNodeView() {
    return () => {
      const dom = document.createElement('div');
      dom.className = 'page-break';
      dom.textContent = 'Quebra de página';
      return { dom };
    };
  },
  addCommands() {
    return {
      // Só funciona ao imprimir se não estiver dentro de uma tabela, lista ou caixa: fica a seguir ao bloco principal
      setPageBreak: () => ({ state, tr, dispatch }) => {
        const { $to } = state.selection;
        if (dispatch) {
          const top = $to.depth ? $to.node(1) : null;
          const empty = $to.depth === 1 && top!.type.name === 'paragraph' && !top!.content.size;
          const pos = empty ? $to.before(1) : $to.depth ? $to.after(1) : $to.pos;
          const para = state.schema.nodes.paragraph;
          const nodes = [this.type.create(), ...(!empty && state.doc.nodeAt(pos)?.isTextblock ? [] : [para.create()])];
          tr.replaceWith(pos, empty ? $to.after(1) : pos, nodes);
          tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1), 1)).scrollIntoView();
        }
        return true;
      },
    };
  },
});

export const flyBlocks = (choose?: (current: string) => Promise<string | null>) => [
  Callout.configure({ choose }),
  Section,
  DetailsSummary,
  DetailsContent,
  PageBreak,
];
