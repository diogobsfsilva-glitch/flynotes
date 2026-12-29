// Liga o cartão de um PDF, dentro da nota, ao editor de páginas.
import type { Editor } from '@tiptap/core';
import { addFile } from '../lib/files';
import { toast } from '../ui';

/** O cartão pode ter mudado de sítio (ou a nota ter sido atualizada) enquanto o editor de páginas esteve aberto. */
export function findFile(editor: Editor, id: string, hint: number): number | null {
  if (editor.isDestroyed) return null;
  let at: number | null = null;
  editor.state.doc.descendants((n, pos) => { if (n.type.name === 'fileAttachment' && n.attrs.id === id && (at === null || Math.abs(pos - hint) < Math.abs(at - hint))) at = pos; });
  return at;
}

export async function editPdf(editor: Editor, pos: number, file: { id: string; name: string }, noteId?: string) {
  const { openPdfPages } = await import('../components/PdfPages');
  let last = file.id; // os PDF novos ficam por baixo do último
  const swap = (from: string, to: { id: string; size: number }) => {
    const at = findFile(editor, from, pos);
    if (at === null || !editor.isEditable) return false;
    const node = editor.state.doc.nodeAt(at)!;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(at, undefined, { ...node.attrs, id: to.id, size: to.size }));
    return true;
  };
  await openPdfPages({ ...file, noteId }, {
    // O original não é apagado: continua em Ficheiros e nas versões anteriores da nota
    replace: async (blob) => {
      const at = findFile(editor, file.id, pos);
      const size = at === null ? 0 : editor.state.doc.nodeAt(at)!.attrs.size;
      const meta = await addFile(blob, file.name, noteId);
      if (!swap(file.id, meta)) return void toast('O anexo já não está na nota. O PDF novo ficou em Ficheiros.', undefined, 6000);
      toast('PDF guardado', { label: 'Anular', fn: () => { swap(meta.id, { id: file.id, size }); } }, 8000);
    },
    add: async (files) => {
      const nodes = [];
      for (const f of files) {
        const m = await addFile(f.blob, f.name, noteId);
        nodes.push({ id: m.id, name: m.name, mime: m.mime, size: m.size });
      }
      if (editor.isDestroyed || !editor.isEditable) return;
      const at = findFile(editor, last, pos) ?? findFile(editor, file.id, pos);
      const type = editor.schema.nodes.fileAttachment;
      const where = at === null ? editor.state.doc.content.size : at + editor.state.doc.nodeAt(at)!.nodeSize;
      editor.view.dispatch(editor.state.tr.insert(where, nodes.map((a) => type.create(a))));
      last = nodes[nodes.length - 1].id;
    },
  });
}
