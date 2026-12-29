// Liga as imagens, os PDF e os desenhos de uma nota ao ecrã de anotação. O resultado é sempre um ficheiro novo;
// com ele ficam guardadas as anotações, para se poderem mudar mais tarde por cima do original.
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { db, type FileMeta } from '../lib/db';
import { addFile, fileUrl } from '../lib/files';
import type { AnnotDoc, AnnotMeta } from '../lib/annotate';
import { exportPdf, exportPicture, openPicture, readBlob, toBlob, type Picture } from '../lib/annotFiles';
import { openSource, type SourceDoc } from '../lib/pdfEdit';
import { openAnnotator } from '../components/Annotator';
import { fileIdOf } from '../lib/thumbs';
import { toast } from '../ui';
import { findFile } from './pdfCard';
import { normRot } from './figure';

const UNIT = 1000; // o lado maior de uma imagem, nas coordenadas das anotações
const MAX_META = 300_000; // anotações enormes ficam só na imagem

const meta = (m: Omit<AnnotMeta, 'v'>): Partial<FileMeta> => { const annot: AnnotMeta = { v: 1, ...m }; return JSON.stringify(annot).length < MAX_META ? { annot } : {}; };
const named = (name: string, type: string) => name.replace(/\.[a-z0-9]{2,5}$/i, '') + (type === 'image/jpeg' ? '.jpg' : '.png');
const empty = (d: AnnotDoc) => !d.shapes.length && !d.crop;

function findImage(editor: Editor, src: string, hint: number): { node: PMNode; pos: number } | null {
  if (editor.isDestroyed || !editor.isEditable) return null;
  let out: { node: PMNode; pos: number } | null = null;
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'image' && node.attrs.src === src && (!out || Math.abs(pos - hint) < Math.abs(out.pos - hint))) out = { node, pos }; });
  return out;
}
/** Troca a imagem na nota e oferece «Anular». */
function swapImage(editor: Editor, src: string, hint: number, attrs: Record<string, unknown>) {
  const at = findImage(editor, src, hint);
  if (!at) return void toast('A imagem já não está na nota. A versão nova ficou em Ficheiros.', undefined, 6000);
  const before = at.node.attrs;
  const now = { ...before, ...attrs };
  editor.view.dispatch(editor.state.tr.setNodeMarkup(at.pos, undefined, now));
  if (now.src !== src) toast('Imagem guardada', { label: 'Anular', fn: () => { const b = findImage(editor, String(now.src), at.pos); if (b) editor.view.dispatch(editor.state.tr.setNodeMarkup(b.pos, undefined, before)); } }, 8000);
}

/** Traz para a FlyNotes uma imagem que está dentro do texto da nota ou noutro site. */
async function adopt(src: string, name: string, noteId?: string): Promise<string> {
  if (/^https?:/.test(src)) {
    const { saveImages } = await import('../lib/webImages');
    const html = `<img src="${src.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">`;
    const id = (await saveImages({ noteId: noteId || '', html }).catch(() => null))?.values().next().value;
    if (!id) throw Object.assign(new Error('externa'), { friendly: 'Esta imagem está noutro site, que não a deixa copiar. Guarde-a no dispositivo e volte a pô-la na nota.' });
    return id;
  }
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || UNIT;
  c.height = img.naturalHeight || UNIT;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const blob = await toBlob(c, /^data:image\/jpe?g/.test(src) ? 'image/jpeg' : 'image/png', 0.95);
  return (await addFile(blob, named(name || 'Imagem', blob.type), noteId)).id;
}

export async function annotateImage(editor: Editor, pos: number, noteId?: string) {
  const node = editor.state.doc.nodeAt(pos);
  if (node?.type.name !== 'image') return;
  const { src, alt, caption, width } = node.attrs;
  let pic: Picture | null = null;
  await openAnnotator(async () => {
    const own = fileIdOf(String(src));
    const file = own ? await db.files.get(own) : undefined;
    const name = file?.name || alt || 'Imagem';
    const title = caption || name;
    let rot: number = normRot(node.attrs.rotate);
    let old = rot ? undefined : file?.annot; // rodada depois de anotada: continua-se por cima do que está à vista
    if (old && old.base === null && old.w && old.h) return drawing(title, old.w, old.h, old, (blob, m) => save(blob, m));
    let base = own || '';
    let blob: Blob | null = null;
    if (old?.base) { blob = await readBlob(old.base).catch(() => null); if (blob) { base = old.base; rot = old.rot || 0; } else old = undefined; }
    if (!base) base = await adopt(String(src), name, noteId);
    blob ||= await readBlob(base);
    pic = await openPicture(blob, rot);
    const k = UNIT / Math.max(pic.pw, pic.ph);
    const [w, h] = [pic.pw * k, pic.ph * k];
    const seen = old?.crop?.w || w; // largura visível antes de anotar

    async function save(out: Blob, extra: Partial<FileMeta>, newWidth?: number) {
      const f = await addFile(out, named(name, out.type), noteId, extra);
      swapImage(editor, src, pos, { src: fileUrl(f.id), rotate: 0, height: null, ...(width && newWidth ? { width: Math.max(60, Math.round((width * newWidth) / seen)) } : {}) });
    }
    return {
      title, kind: 'image' as const, pages: [{ w, h }], background: async () => pic!.url, init: old && { shapes: old.shapes, crop: old.crop },
      save: async (doc: AnnotDoc) => {
        if (empty(doc)) return swapImage(editor, src, pos, { src: fileUrl(base), rotate: rot, height: null, ...(width ? { width: Math.round((width * w) / seen) } : {}) });
        await save(await exportPicture(pic, w, h, doc), meta({ ...doc, base, rot }), doc.crop?.w || w);
      },
    };
  }, () => { if (pic) URL.revokeObjectURL(pic.url); });
}

const drawing = (title: string, w: number, h: number, init: AnnotDoc | undefined, done: (blob: Blob, extra: Partial<FileMeta>) => Promise<void>) => ({
  title, kind: 'draw' as const, pages: [{ w, h }], init: init && { shapes: init.shapes },
  save: async (doc: AnnotDoc) => done(await exportPicture(null, w, h, doc), meta({ ...doc, base: null, w, h })),
});

/** Folha em branco para desenhar à mão; o desenho entra na nota como imagem. */
export async function newDrawing(editor: Editor, noteId?: string) {
  const tall = innerHeight > innerWidth;
  await openAnnotator(async () => drawing('Desenho', tall ? 800 : 1000, tall ? 1000 : 700, undefined, async (blob, extra) => {
    const f = await addFile(blob, `Desenho ${new Date().toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).replace(/[/:]/g, '-')}.png`, noteId, extra);
    if (editor.isDestroyed) return void toast('A nota foi fechada. O desenho ficou em Ficheiros.', undefined, 6000);
    editor.chain().setTextSelection(editor.state.selection.to).setImage({ src: fileUrl(f.id), alt: f.name }).run();
  }));
}

export async function annotatePdf(editor: Editor, pos: number, file: { id: string; name: string }, noteId?: string) {
  let doc: SourceDoc | null = null;
  const urls = new Set<string>();
  await openAnnotator(async () => {
    let old = (await db.files.get(file.id))?.annot;
    let base = file.id;
    let blob: Blob | null = null;
    if (old?.base) { blob = await readBlob(old.base).catch(() => null); if (blob) base = old.base; else old = undefined; }
    blob ||= await readBlob(file.id);
    doc = await openSource(file.name, new Uint8Array(await blob.arrayBuffer()));
    if (!doc) return null;
    const src = doc;
    const pages: { w: number; h: number }[] = [];
    for (let i = 1; i <= src.pages; i++) { const v = (await src.proxy.getPage(i)).getViewport({ scale: 1 }); pages.push({ w: v.width, h: v.height }); }
    const last = new Map<number, string>();
    return {
      title: file.name, kind: 'pdf' as const, pages, init: old && { shapes: old.shapes },
      warning: src.signed ? 'Este PDF tem uma assinatura digital. Se guardar anotações, os leitores de PDF avisam que foi alterado depois de assinado; o original continua em Ficheiros.' : undefined,
      background: async (i: number, width: number) => {
        const p = await src.proxy.getPage(i + 1);
        const vp = p.getViewport({ scale: width / pages[i].w });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        await p.render({ canvasContext: c.getContext('2d')!, viewport: vp, canvas: c }).promise;
        const url = URL.createObjectURL(await toBlob(c, 'image/jpeg', 0.92));
        c.width = c.height = 0;
        p.cleanup();
        const prev = last.get(i);
        if (prev) setTimeout(() => { URL.revokeObjectURL(prev); urls.delete(prev); }, 2000);
        last.set(i, url);
        urls.add(url);
        return url;
      },
      save: async (d: AnnotDoc) => {
        const swap = (from: string, to: { id: string; size: number }) => {
          const at = findFile(editor, from, pos);
          if (at === null || !editor.isEditable) return null;
          const { attrs } = editor.state.doc.nodeAt(at)!;
          editor.view.dispatch(editor.state.tr.setNodeMarkup(at, undefined, { ...attrs, id: to.id, size: to.size }));
          return attrs.size as number;
        };
        const f = empty(d) ? { id: base, size: src.bytes.length } : await addFile(await exportPdf(src, d.shapes), file.name, noteId, meta({ shapes: d.shapes, base }));
        if (f.id === file.id) return;
        const size = swap(file.id, f);
        if (size === null) return void toast('O anexo já não está na nota. O PDF novo ficou em Ficheiros.', undefined, 6000);
        toast('PDF guardado', { label: 'Anular', fn: () => { swap(f.id, { id: file.id, size }); } }, 8000);
      },
    };
  }, () => { doc?.task.destroy().catch(() => {}); for (const u of urls) URL.revokeObjectURL(u); });
}
