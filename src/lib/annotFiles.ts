// Anotações: abre a imagem ou o PDF e grava o resultado num ficheiro novo. O original nunca é alterado.
import { db } from './db';
import { fileUrl } from './files';
import { pdfjs } from './pdfText';
import { pdfError, type SourceDoc } from './pdfEdit';
import { LINE, MARKER_ALPHA, pdfAnnotation, plainText, rgb, strokes, svgPath, textBox, type AnnotDoc, type Box, type Shape } from './annotate';

export const FONT = 'Helvetica, Arial, "Liberation Sans", sans-serif'; // a letra que os leitores de PDF usam
let ruler: CanvasRenderingContext2D | null = null;
export const measure = (text: string, size: number) => {
  ruler ||= document.createElement('canvas').getContext('2d')!;
  ruler.font = `100px ${FONT}`;
  return (ruler.measureText(text).width * size) / 100;
};

const friendly = (msg: string) => Object.assign(new Error(msg), { friendly: msg });
const MAX_AREA = 16_000_000; // acima disto o iPhone não consegue criar a imagem

/** Conteúdo de um ficheiro da FlyNotes, mesmo que ainda esteja por enviar para o servidor. */
export async function readBlob(id: string): Promise<Blob> {
  const pending = await db.uploads.get(id);
  if (pending) return pending.blob;
  const r = await fetch(fileUrl(id)).catch(() => null);
  if (!r?.ok) throw friendly(navigator.onLine ? 'O ficheiro não está disponível no servidor.' : 'Este ficheiro ainda não está neste dispositivo. Ligue-se à internet e tente de novo.');
  return r.blob();
}

export const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(friendly('Não há memória suficiente para criar esta imagem.'))), type, q));

/** Imagem pronta a anotar, já direita. */
export interface Picture { url: string; img: HTMLImageElement; type: string; /** Tamanho em píxeis. */ pw: number; ph: number }
async function decode(blob: Blob): Promise<Picture> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { URL.revokeObjectURL(url); throw friendly('Este formato de imagem não abre neste dispositivo.'); }
  return { url, img, type: blob.type, pw: img.naturalWidth || 1000, ph: img.naturalHeight || 1000 };
}
export async function openPicture(blob: Blob, rot: number): Promise<Picture> {
  const pic = await decode(blob);
  if (!rot) return pic;
  const k = Math.min(1, Math.sqrt(MAX_AREA / (pic.pw * pic.ph)));
  const [w, h] = [Math.round(pic.pw * k), Math.round(pic.ph * k)];
  const c = document.createElement('canvas');
  [c.width, c.height] = rot % 180 ? [h, w] : [w, h];
  const g = c.getContext('2d')!;
  g.translate(c.width / 2, c.height / 2);
  g.rotate((rot * Math.PI) / 180);
  g.drawImage(pic.img, -w / 2, -h / 2, w, h);
  const type = pic.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  const out = await toBlob(c, type, 0.95);
  c.width = c.height = 0;
  URL.revokeObjectURL(pic.url);
  return decode(out);
}

function paint(g: CanvasRenderingContext2D, s: Shape) {
  g.save();
  if (s.t === 'text') {
    g.fillStyle = s.c;
    g.font = `${s.w}px ${FONT}`;
    (s.s || '').split('\n').forEach((l, i) => g.fillText(l, s.pts[0], s.pts[1] + s.w * (1 + i * LINE)));
  } else {
    if (s.t === 'marker') { g.globalAlpha = MARKER_ALPHA; g.globalCompositeOperation = 'multiply'; }
    g.strokeStyle = s.c;
    g.lineWidth = s.w;
    g.lineCap = g.lineJoin = 'round';
    g.stroke(new Path2D(svgPath(strokes(s))));
  }
  g.restore();
}

/** Desenha as anotações por cima da imagem (ou de uma folha branca) e recorta. w e h são o tamanho nas coordenadas das anotações. */
export async function exportPicture(pic: Picture | null, w: number, h: number, doc: AnnotDoc): Promise<Blob> {
  const area: Box = doc.crop || { x: 0, y: 0, w, h };
  let k = pic ? pic.pw / w : 1600 / Math.max(w, h);
  k = Math.min(k, Math.sqrt(MAX_AREA / (area.w * area.h)));
  if (pic && Math.max(area.w, area.h) * k < 1000 && doc.shapes.length) k = 1000 / Math.max(area.w, area.h); // numa imagem pequena, o texto ficava ilegível
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(area.w * k));
  c.height = Math.max(1, Math.round(area.h * k));
  const g = c.getContext('2d')!;
  g.setTransform(k, 0, 0, k, -area.x * k, -area.y * k);
  g.imageSmoothingQuality = 'high';
  if (pic) g.drawImage(pic.img, 0, 0, w, h);
  else { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
  for (const s of doc.shapes) paint(g, s);
  const out = await toBlob(c, pic?.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
  c.width = c.height = 0;
  return out;
}

/** Texto com símbolos que os PDF não sabem escrever (emojis): vai como imagem. */
async function stamp(s: Shape, rotation: number, at: (x: number, y: number) => number[]): Promise<Record<string, any>> {
  const b = textBox(s, measure);
  const k = Math.min(4, 2000 / Math.max(b.w, b.h));
  const c = document.createElement('canvas');
  c.width = Math.ceil(b.w * k);
  c.height = Math.ceil(b.h * k);
  const g = c.getContext('2d')!;
  g.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
  paint(g, s);
  const bitmap = await createImageBitmap(c);
  const [x1, y1] = at(b.x, b.y), [x2, y2] = at(b.x + b.w, b.y + b.h);
  return { annotationType: 13, pageIndex: s.p, bitmapId: `fn_${s.id}`, bitmap, rotation, rect: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)], color: rgb(s.c), isSvg: false, accessibilityData: { type: 'Figure', alt: s.s } };
}

/** Acrescenta as anotações ao PDF, sem mexer no que lá está, e confirma que ficaram todas antes de devolver o ficheiro. */
export async function exportPdf(src: SourceDoc, shapes: Shape[]): Promise<Blob> {
  const lib = await pdfjs();
  const failed = pdfError('Não foi possível gravar as anotações neste PDF. O original não foi alterado.');
  const open = (data: Uint8Array) => lib.getDocument({ data, password: src.password, isEvalSupported: false });
  const count = async (doc: any) => {
    const n = new Map<number, number>();
    for (const p of new Set(shapes.map((s) => s.p))) n.set(p, (await (await doc.getPage(p + 1)).getAnnotations()).filter((a: any) => a.hasAppearance).length);
    return n;
  };
  const task = open(src.bytes.slice());
  let out: Uint8Array<ArrayBuffer>, before: Map<number, number>;
  try {
    const doc = await task.promise;
    before = await count(doc);
    for (const [i, s] of shapes.entries()) {
      const page = await doc.getPage(s.p + 1);
      const vp = page.getViewport({ scale: 1 });
      const at = (x: number, y: number) => vp.convertToPdfPoint(x, y);
      const a = s.t === 'text' && !plainText(s.s || '') ? await stamp(s, page.rotate, at) : pdfAnnotation(s, page.rotate, at, measure);
      doc.annotationStorage.setValue(`pdfjs_internal_editor_${i}`, a);
    }
    out = await doc.saveDocument();
  } catch (e) { console.warn('[pdf] anotar', e); throw failed; } finally { await task.destroy().catch(() => {}); }
  const check = open(out.slice());
  try {
    const doc = await check.promise;
    const after = await count(doc);
    if (doc.numPages !== src.pages || [...before].some(([p, n]) => after.get(p) !== n + shapes.filter((s) => s.p === p).length)) throw failed;
  } catch { throw failed; } finally { await check.destroy().catch(() => {}); }
  return new Blob([out], { type: 'application/pdf' });
}
