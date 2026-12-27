// Abre, desenha e escreve PDF para o editor de páginas. Usa o pdf.js, que já servia para os mostrar e ler:
// copia as páginas tal como estão (texto, ligações, formulários), sem as converter em imagens.
import { pdfjs } from './pdfText';
import { pagePlan, type PageRef } from './pdfPages';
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
export async function pageThumb(doc: SourceDoc, page: number, box: number): Promise<{ url: string; ratio: number }> {
  const p = await doc.proxy.getPage(page + 1);
  const base = p.getViewport({ scale: 1 });
  const vp = p.getViewport({ scale: box / Math.max(base.width, base.height) });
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

/** Cria um PDF com estas páginas e confirma que ficou inteiro antes de o devolver. */
export async function buildPdf(docs: SourceDoc[], list: PageRef[]): Promise<Blob> {
  if (!list.length) throw pdfError('O PDF ficaria sem páginas.');
  const plan = pagePlan(list);
  const main = docs[plan[0].doc];
  const infos = plan.map(({ doc, includePages, pageIndices }) => (doc === plan[0].doc
    ? { document: null, includePages, pageIndices }
    : { document: docs[doc].bytes.slice(), password: docs[doc].password, includePages, pageIndices }));
  const out: Uint8Array<ArrayBuffer> | null = await main.proxy.extractPages(infos).catch(() => null);
  const failed = pdfError('Não foi possível criar o PDF com estas páginas. O original não foi alterado.');
  if (!out) throw failed;
  // O motor salta em silêncio o que não consegue copiar: conta as páginas antes de guardar
  const lib = await pdfjs();
  const check = lib.getDocument({ data: out.slice(), password: main.password, isEvalSupported: false });
  try {
    if ((await check.promise).numPages !== list.length) throw failed;
  } catch { throw failed; } finally { await check.destroy().catch(() => {}); }
  return new Blob([out], { type: 'application/pdf' });
}
