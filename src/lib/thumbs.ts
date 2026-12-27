// Miniaturas das imagens para as listas. São criadas no dispositivo que já tem a imagem e guardadas no servidor,
// para os outros descarregarem ~40 KB em vez da fotografia inteira. O original nunca é alterado.
import { db, type FileMeta } from './db';
import { fileUrl } from './files';

// Endereço próprio (e não /api/file): um service worker antigo guardaria a miniatura no lugar do original
export const thumbUrl = (id: string) => `/api/blob-upload?thumb=${id}`;
const SHORT = 360, LONG = 720; // chega para os cartões em ecrãs de alta resolução
const SMALL = 60 * 1024; // imagens já leves servem tal como estão
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const SKIP_KEY = 'fn:thumbskip';

export const fileIdOf = (src: string) => src.match(/^\/api\/file\?id=([A-Za-z0-9_-]{6,64})/)?.[1];
const made = new Map<string, string>(); // criadas nesta sessão: id -> endereço local

/** Endereço a usar numa lista: o da miniatura, ou o original se for de outro site. */
export const listSrc = (src: string) => { const id = fileIdOf(src); return id ? made.get(id) || thumbUrl(id) : src; };

async function render(blob: Blob): Promise<Blob> {
  if (blob.size <= SMALL && TYPES.includes(blob.type)) return blob;
  const bmp = await createImageBitmap(blob); // respeita a orientação da câmara
  try {
    const k = Math.min(1, SHORT / Math.min(bmp.width, bmp.height));
    // As listas mostram o centro da imagem: numa muito comprida, corta-se o excesso
    const sw = Math.min(bmp.width, LONG / k), sh = Math.min(bmp.height, LONG / k);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * k));
    canvas.height = Math.max(1, Math.round(sh * k));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, (bmp.width - sw) / 2, (bmp.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
    if (!out) throw new Error('sem imagem');
    return out;
  } finally { bmp.close(); }
}

const cache = () => caches.open('flynotes-files').catch(() => null);

async function original(id: string, keep: boolean): Promise<Blob> {
  const pending = await db.uploads.get(id);
  if (pending) return pending.blob;
  const r = await fetch(fileUrl(id) + (keep ? '' : '&once=1'));
  if (!r.ok) { const e: any = new Error('indisponível'); e.status = r.status; throw e; }
  return r.blob();
}

const running = new Map<string, Promise<Blob>>();
/** Cria (ou reaproveita) a miniatura e guarda-a neste dispositivo e no servidor. */
function build(id: string, keep: boolean): Promise<Blob> {
  let p = running.get(id);
  if (!p) {
    p = (async () => {
      const store = await cache();
      const saved = await store?.match(thumbUrl(id));
      const blob = saved ? await saved.blob() : await render(await original(id, keep));
      if (!saved) await store?.put(thumbUrl(id), new Response(blob, { headers: { 'content-type': blob.type } })).catch(() => {});
      // Sem rede fica só neste dispositivo; fillThumbs envia-a mais tarde
      await fetch(thumbUrl(id), { method: 'PUT', headers: { 'content-type': blob.type }, body: blob }).catch(() => {});
      return blob;
    })().finally(() => running.delete(id));
    running.set(id, p);
  }
  return p;
}

// No máximo três ao mesmo tempo: descodificar muitas fotografias grandes esgotava a memória do telemóvel
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (active >= 3) await new Promise<void>((r) => waiting.push(r)); else active++;
  try { return await job(); } finally { const next = waiting.shift(); if (next) next(); else active--; }
}

/** Chamado quando a miniatura ainda não existe: cria-a. Se não for possível, devolve o original. */
export async function thumbFor(id: string): Promise<string> {
  const meta = await db.files.get(id);
  if (meta && !canThumb(meta)) return fileUrl(id);
  try {
    const blob = await slot(() => build(id, true));
    if (!made.has(id)) made.set(id, URL.createObjectURL(blob));
    return made.get(id)!;
  } catch { return fileUrl(id); }
}

const canThumb = (f: FileMeta) => f.mime.startsWith('image/') && f.mime !== 'image/svg+xml';
const skipped = (): string[] => { try { return JSON.parse(localStorage.getItem(SKIP_KEY) || '[]'); } catch { return []; } };

export async function thumbStatus(): Promise<{ total: number; missing: string[] }> {
  const r = await fetch('/api/blob-upload?thumbs=1');
  if (!r.ok) throw new Error(String(r.status));
  const have = new Set<string>((await r.json()).ids);
  const images = (await db.files.toArray()).filter((f) => !f.deleted && canThumb(f));
  return { total: images.length, missing: images.filter((f) => !have.has(f.id)).map((f) => f.id) };
}

let filling = false;
/**
 * Cria em segundo plano as miniaturas em falta, uma de cada vez. No computador descarrega os originais
 * (uma só vez, sem os guardar); no telemóvel só usa os que já lá estão, para não gastar dados móveis.
 */
export async function fillThumbs(download: boolean): Promise<void> {
  if (filling || !navigator.onLine) return;
  filling = true;
  try {
    const bad = new Set(skipped());
    const store = await cache();
    for (const id of (await thumbStatus()).missing) {
      if (!navigator.onLine) return;
      if (bad.has(id)) continue;
      const here = (await db.uploads.get(id)) || (await store?.match(thumbUrl(id))) || (await store?.match(fileUrl(id)));
      if (!here && !download) continue;
      try { await slot(() => build(id, false)); }
      catch (e: any) {
        if (e?.status === 401 || e instanceof TypeError || e?.status >= 500) return; // sessão, rede ou servidor: fica para a próxima
        bad.add(id); // ficheiro em falta ou formato que este navegador não abre: não volta a descarregar
        try { localStorage.setItem(SKIP_KEY, JSON.stringify([...bad].slice(-2000))); } catch { /* sem armazenamento */ }
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  } catch { /* servidor indisponível: fica para a próxima */ } finally { filling = false; }
}
