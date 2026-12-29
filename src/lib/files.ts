// Anexos: guardados localmente (cache offline) e carregados para o servidor em segundo plano.
import { db, type FileMeta } from './db';
import { uid } from './util';
import { put, getSettings } from './store';
import { scheduleSync } from './sync';

export const fileUrl = (id: string) => `/api/file?id=${id}`;

export async function addFile(blob: Blob, name: string, noteId?: string | null, extra: Partial<FileMeta> = {}): Promise<FileMeta> {
  const id = uid();
  const mime = blob.type || guessMime(name);
  // Disponível offline de imediato através da Cache Storage (servida pelo service worker)
  try {
    const cache = await caches.open('flynotes-files');
    await cache.put(fileUrl(id), new Response(blob, { headers: { 'content-type': mime } }));
  } catch {}
  await db.uploads.put({ id, blob, name, mime });
  const meta = await put<FileMeta>('files', {
    id,
    name,
    mime,
    size: blob.size,
    noteId: noteId || null,
    createdAt: Date.now(),
    uploaded: 0,
    updatedAt: 0,
    ...extra,
  });
  scheduleSync(300);
  if (mime.startsWith('image/')) { import('./thumbs').then((m) => m.thumbFor(id)).catch(() => {}); enqueue(() => runOcr(id)); }
  if (mime === 'application/pdf') enqueue(() => import('./pdfText').then((m) => m.indexPdf(id)));
  return meta;
}

// Leitura de texto em imagens e PDF, um ficheiro de cada vez: uma importação com centenas de anexos não esgota a memória
let queue: Promise<unknown> = new Promise((r) => setTimeout(r, 500));
function enqueue(job: () => Promise<unknown>) {
  queue = queue.then(() => job()).catch((e) => console.warn('Leitura de texto', e)).then(() => new Promise((r) => setTimeout(r, 50)));
}

async function runOcr(id: string) {
  const s = await getSettings();
  if (s.ocr === false) return;
      const { ocrImage } = await import('./ocr');
      const blob = (await db.uploads.get(id))?.blob || (await (await fetch(fileUrl(id))).blob());
      const text = await ocrImage(blob);
      if (text.trim()) {
        const cur = await db.files.get(id);
        if (cur) await put('files', { ...cur, ocrText: text.trim().slice(0, 20000) });
      }
}

export function guessMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    svg: 'image/svg+xml', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', webm: 'audio/webm', ogg: 'audio/ogg',
    mp4: 'video/mp4', mov: 'video/quicktime', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
  };
  return map[ext] || 'application/octet-stream';
}

export function fileIcon(mime: string): string {
  if (mime.startsWith('image/')) return '🖼️';
  if (mime.startsWith('audio/')) return '🎙️';
  if (mime.startsWith('video/')) return '🎬';
  if (mime === 'application/pdf') return '📕';
  if (mime.includes('sheet') || mime.includes('excel') || mime === 'text/csv') return '📊';
  if (mime.includes('word')) return '📄';
  if (mime.includes('presentation') || mime.includes('powerpoint')) return '📽️';
  if (mime.includes('zip')) return '🗜️';
  return '📎';
}

/** Melhora uma foto de documento (digitalização): escala de cinzentos + contraste. */
export async function enhanceScan(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const max = 2200;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  // Histograma para normalizar níveis
  let min = 255, max2 = 0;
  for (let i = 0; i < d.length; i += 16) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (g < min) min = g;
    if (g > max2) max2 = g;
  }
  const range = Math.max(1, max2 - min);
  for (let i = 0; i < d.length; i += 4) {
    let g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g = ((g - min) / range) * 255;
    g = g > 200 ? 255 : g < 60 ? g * 0.6 : g; // fundo branco, texto escuro
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
  return new Promise((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.85));
}

/** Reduz fotos muito grandes antes de anexar. */
export async function downscaleImage(file: File, max = 2400): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/svg+xml') return file;
  try {
    const bmp = await createImageBitmap(file);
    if (Math.max(bmp.width, bmp.height) <= max && file.size < 3 * 1024 * 1024) return file;
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob((b) => res(b || file), 'image/jpeg', 0.88));
  } catch {
    return file;
  }
}

// ---------- Diagnóstico de anexos ----------
export interface StoreComparison { mode: 'r2' | 'blob' | 'fs'; old: number; copied: number; missing: number; different: number; hasOld: boolean }

/** Compara o armazenamento antigo (Vercel Blob) com o Cloudflare R2. */
async function compareStores(): Promise<StoreComparison> {
  const r = await fetch('/api/blob-upload', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'compare' }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Não foi possível comparar os armazenamentos: ' + (j.error || r.status));
  return j;
}

export interface AttachmentReport {
  total: number;
  missing: number;
  inBlob: number; // no Vercel Blob, ainda por copiar para o R2
  unknown: number; // o servidor não conseguiu verificar
  stores?: StoreComparison;
  recovered: number; // enviados de novo a partir deste dispositivo
  lost: { noteId: string; title: string; count: number }[]; // em falta e sem cópia neste dispositivo
  pendingHere: number;
  lastError?: string;
}

/** Verifica se os anexos usados nas notas existem no servidor e reenvia os que este dispositivo ainda tiver. */
export async function checkAttachments(onProgress?: (done: number, total: number) => void): Promise<AttachmentReport> {
  const { syncNow } = await import('./sync');
  const notes = (await db.notes.toArray()).filter((n: any) => !n.trashed);
  const byFile = new Map<string, string>(); // ficheiro -> nota
  const re = /(?:\/api\/file\?id=|data-id=")([A-Za-z0-9_-]{6,64})/g;
  for (const n of notes) for (const m of String(n.content || '').matchAll(re)) byFile.set(m[1], n.id);
  const ids = [...byFile.keys()];
  const missing: string[] = [];
  let inBlob = 0, unknown = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const r = await fetch('/api/file?check=' + batch.join(','));
    if (!r.ok) throw new Error(r.status === 401 ? 'Sessão terminada. Entre de novo.' : `O servidor respondeu ${r.status}`);
    const j = await r.json();
    missing.push(...j.missing);
    inBlob += (j.inBlob || []).length;
    unknown += (j.unknown || []).length;
    onProgress?.(Math.min(i + 100, ids.length), ids.length);
  }
  // Reenvia o que existir aqui: na fila de envio ou na cache local
  let recovered = 0;
  const lostByNote = new Map<string, number>();
  const cache = await caches.open('flynotes-files').catch(() => null);
  for (const id of missing) {
    if (await db.uploads.get(id)) { recovered++; continue; }
    const hit = await cache?.match(fileUrl(id));
    if (hit) {
      const blob = await hit.blob();
      const meta = await db.files.get(id);
      await db.uploads.put({ id, blob, name: meta?.name || id, mime: meta?.mime || blob.type || 'application/octet-stream' });
      recovered++;
      continue;
    }
    const noteId = byFile.get(id)!;
    lostByNote.set(noteId, (lostByNote.get(noteId) || 0) + 1);
  }
  if (recovered) await syncNow().catch(() => {});
  const pending = await db.uploads.toArray();
  const titles = new Map(notes.map((n) => [n.id, n.title || 'Sem título']));
  return {
    total: ids.length,
    missing: missing.length,
    inBlob,
    unknown,
    stores: await compareStores(),
    recovered,
    lost: [...lostByNote].map(([noteId, count]) => ({ noteId, title: titles.get(noteId) || noteId, count })).sort((a, b) => a.title.localeCompare(b.title, 'pt')),
    pendingHere: pending.length,
    lastError: pending.find((p) => p.error)?.error,
  };
}

/** Copia para o Cloudflare R2 os anexos que ainda estão no Vercel Blob (em lotes, no servidor). */
export async function migrateAttachments(onProgress?: (copied: number) => void): Promise<{ copied: number; failed: number; error?: string }> {
  let cursor: string | undefined;
  let copied = 0, failed = 0;
  let error: string | undefined;
  do {
    const r = await fetch('/api/blob-upload', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'migrate', cursor }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `O servidor respondeu ${r.status}`);
    copied += j.copied || 0;
    failed += j.failed || 0;
    error ??= j.error;
    onProgress?.(copied);
    cursor = j.cursor;
    // Se o Blob não deixa ler nada, não vale a pena continuar a percorrer a lista
    if (j.failed && !j.copied && !j.skipped) break;
  } while (cursor);
  return { copied, failed, error };
}
