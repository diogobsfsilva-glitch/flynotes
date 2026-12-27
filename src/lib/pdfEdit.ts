// Abre, desenha e escreve PDF para o editor de páginas. Usa o pdf.js, que já servia para os mostrar e ler:
// copia as páginas tal como estão (texto, ligações, formulários), sem as converter em imagens.
import { pdfjs } from './pdfText';
import { pagePlan, type PageRef } from './pdfPages';
import { setRotations } from './pdfRotate';
import { askText } from '../ui';

export interface SourceDoc { name: string; bytes: Uint8Array; proxy: any; task: any; pages: number; password?: string; signed: boolean }

const plain = (e: any) => {
  if (e?.name === 'InvalidPDFException') return 'Este ficheiro não é um PDF válido ou está estragado.';
  return e?.friendly || 'Não foi possível abrir este PDF.';
};
export const pdfError = (msg: string) => Object.assign(new Error(msg), { friendly: msg });

/** Abre um PDF; pede a palavra-passe se for preciso. Devolve null se a pessoa desistir. */
export async function openSource(name: string, bytes: Uint8Array): Promise<SourceDoc | null> {
  const lib = await pdfjs();
  let password: string | undefined;
  for (;;) {
    const task = lib.getDocument({ data: bytes.slice(), password, isEvalSupported: false });
    try {
      const proxy = await task.promise;
      const signed = !!(await Promise.resolve(proxy.getSignatures?.()).catch(() => null))?.length;
      return { name, bytes, proxy, task, pages: proxy.numPages, password, signed };
    } catch (e: any) {
      await task.destroy().catch(() => {});
      if (e?.name !== 'PasswordException') throw pdfError(plain(e));
      const v = await askText(password === undefined ? 'PDF protegido' : 'Palavra-passe errada', { type: 'password', label: `Escreva a palavra-passe de «${name}».`, ok: 'Abrir' });
      if (v === null) return null;
      password = v;
    }
  }
}

/** Miniatura de uma página, como imagem leve (os canvas gastam muita memória no telemóvel). */
export async function pageThumb(doc: SourceDoc, page: number, turn: number, box: number): Promise<{ url: string; ratio: number }> {
  const p = await doc.proxy.getPage(page + 1);
  const rotation = (p.rotate + turn) % 360;
  const base = p.getViewport({ scale: 1, rotation });
  const vp = p.getViewport({ rotation, scale: box / Math.max(base.width, base.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  await p.render({ canvasContext: canvas.getContext('2d')!, viewport: vp, canvas }).promise;
  const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
  p.cleanup();
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('miniatura');
  return { url: URL.createObjectURL(blob), ratio: base.width / base.height };
}

/** Juntar um PDF protegido a outro tira-lhe a palavra-passe. */
export const losesPassword = (docs: SourceDoc[], list: PageRef[]) => {
  const used = [...new Set(list.map((p) => p.doc))];
  return used.length > 1 && used.some((d) => docs[d].password);
};

async function reopen(bytes: Uint8Array, password: string | undefined, fn: (doc: any) => Promise<void>) {
  const task = (await pdfjs()).getDocument({ data: bytes.slice(), password, isEvalSupported: false });
  try { await fn(await task.promise); } finally { await task.destroy().catch(() => {}); }
}

/** Cria um PDF com estas páginas e confirma que ficou inteiro antes de o devolver. */
export async function buildPdf(docs: SourceDoc[], list: PageRef[]): Promise<Blob> {
  if (!list.length) throw pdfError('O PDF ficaria sem páginas.');
  const plan = pagePlan(list);
  const main = docs[plan[0].doc];
  const infos = plan.map(({ doc, includePages, pageIndices }) => (doc === plan[0].doc
    ? { document: null, includePages, pageIndices }
    : { document: docs[doc].bytes.slice(), password: docs[doc].password, includePages, pageIndices }));
  let out: Uint8Array<ArrayBuffer> | null = await main.proxy.extractPages(infos).catch(() => null);
  const failed = pdfError('Não foi possível criar o PDF com estas páginas. O original não foi alterado.');
  if (!out) throw failed;
  // O motor salta em silêncio o que não consegue copiar: conta as páginas antes de guardar
  const turned = list.flatMap((p, i) => (p.turn ? [{ at: i + 1, turn: p.turn }] : []));
  const angles = new Map<number, number>(); // número do objeto da página -> rotação final
  await reopen(out, main.password, async (doc) => {
    if (doc.numPages !== list.length) throw failed;
    for (const { at, turn } of turned) { const p = await doc.getPage(at); angles.set(p.ref.num, (p.rotate + turn) % 360); }
  }).catch(() => { throw failed; });
  if (turned.length) {
    try {
      out = await setRotations(out, angles);
      await reopen(out, main.password, async (doc) => {
        for (const { at } of turned) { const p = await doc.getPage(at); if (p.rotate !== angles.get(p.ref.num)) throw failed; }
      });
    } catch (e) { console.warn('[pdf] rodar', e); throw pdfError('Não foi possível rodar estas páginas. O original não foi alterado.'); }
  }
  return new Blob([out], { type: 'application/pdf' });
}
