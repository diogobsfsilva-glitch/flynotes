// Imagens de páginas recortadas: são copiadas do site de origem para a FlyNotes, para não desaparecerem com ele.
// Quem descarrega é o servidor (o navegador não pode ler imagens de outros sites).
import { db, type FileMeta, type Note } from './db';
import { alive, put } from './store';
import { fileUrl } from './files';

const FAIL_KEY = 'fn:webimg'; // endereço -> tentativas falhadas neste dispositivo
const MAX_TRIES = 3;
const GONE = 99;
const MAX_PER_NOTE = 100;

const IMG = /<img\b[^>]*>/gi;
const SRC = /(\ssrc=")(https?:\/\/[^"]+)(")/i;
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'");

/** Endereços das imagens que ainda estão noutros sites (sem repetições). */
export function externalImages(html: string): string[] {
  const out = new Set<string>();
  if (html.includes('<img')) for (const m of html.matchAll(IMG)) { const s = m[0].match(SRC); if (s) out.add(decode(s[2])); }
  return [...out];
}
/** Troca esses endereços pelos das cópias guardadas. O resto do conteúdo não muda. */
export function replaceImages(html: string, map: Map<string, string>): string {
  return html.replace(IMG, (tag) => tag.replace(SRC, (all, a, url, b) => { const id = map.get(decode(url)); return id ? a + fileUrl(id) + b : all; }));
}
/** O mesmo nome em todos os dispositivos: se dois tratarem a mesma nota, não ficam cópias repetidas. */
export async function imageId(noteId: string, url: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(noteId + ' ' + url)));
  return 'web-' + Array.from(h.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

const fails = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(FAIL_KEY) || '{}'); } catch { return {}; } };
function setFail(url: string, tries: number) {
  try { localStorage.setItem(FAIL_KEY, JSON.stringify(Object.fromEntries(Object.entries({ ...fails(), [url]: tries }).slice(-2000)))); } catch { /* sem armazenamento */ }
}

/** Erro nosso (sem rede, sessão ou servidor): para tudo e tenta-se noutra altura, sem contar como falha da imagem. */
class Unavailable extends Error {}

async function fetchOne(noteId: string, url: string, page: string | undefined, createdAt: number): Promise<string | null> {
  const id = await imageId(noteId, url);
  const r = await fetch('/api/clip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image: url, id, page }) }).catch(() => null);
  const j = r?.ok ? await r.json().catch(() => null) : null;
  if (!j) throw new Unavailable();
  if (!j.ok) { setFail(url, j.gone ? GONE : (fails()[url] || 0) + 1); return null; }
  await put<FileMeta>('files', { id, name: j.name, mime: j.mime, size: j.size, noteId, createdAt, uploaded: 1, updatedAt: 0 } as FileMeta);
  return id;
}

/** Guarda as imagens de um conteúdo e devolve as que conseguiu. */
export async function saveImages(o: { noteId: string; html: string; page?: string; createdAt?: number; until?: number; onProgress?: (done: number, total: number) => void }): Promise<Map<string, string>> {
  const bad = fails();
  const urls = externalImages(o.html).filter((u) => (bad[u] || 0) < MAX_TRIES).slice(0, MAX_PER_NOTE);
  const map = new Map<string, string>();
  let next = 0, done = 0;
  let stop: unknown;
  o.onProgress?.(0, urls.length);
  await Promise.all(Array.from({ length: Math.min(3, urls.length) }, async () => {
    while (next < urls.length && !stop && Date.now() < (o.until ?? Infinity)) {
      const url = urls[next++];
      try { const id = await fetchOne(o.noteId, url, o.page, o.createdAt ?? Date.now()); if (id) map.set(url, id); }
      catch (e) { stop = e; }
      o.onProgress?.(++done, urls.length);
    }
  }));
  if (stop && !map.size) throw stop;
  return map;
}

const clipped = async () => alive(await db.notes.toArray()).filter((n) => n.sourceUrl && !n.trashed && !n.locked && externalImages(n.content).length) as Note[];
// A nota onde se está a escrever fica para depois
const typing = (id: string) => location.hash.includes(id) && !!document.activeElement?.closest('.ProseMirror');

export async function webImageStatus(): Promise<{ notes: number; images: number; lost: number }> {
  const bad = fails();
  const list = await clipped();
  const urls = list.flatMap((n) => externalImages(n.content));
  return { notes: list.length, images: urls.length, lost: urls.filter((u) => (bad[u] || 0) >= MAX_TRIES).length };
}

let running = false;
/** Percorre as notas recortadas e guarda as imagens que ainda estão nos sites. Devolve quantas guardou, ou -1 se já estiver a correr. */
export async function keepClippedImages(opts: { retry?: boolean; onProgress?: (note: number, notes: number, saved: number) => void } = {}): Promise<number> {
  if (running) return -1;
  if (!navigator.onLine) return 0;
  running = true;
  let saved = 0;
  try {
    if (opts.retry) localStorage.removeItem(FAIL_KEY);
    const bad = fails();
    const list = (await clipped()).filter((n) => externalImages(n.content).some((u) => (bad[u] || 0) < MAX_TRIES));
    for (const [i, n] of list.entries()) {
      opts.onProgress?.(i + 1, list.length, saved);
      if (typing(n.id)) continue;
      const map = await saveImages({ noteId: n.id, html: n.content, page: n.sourceUrl, createdAt: n.createdAt });
      if (!map.size || typing(n.id)) continue;
      // Relê a nota: pode ter sido alterada entretanto
      const cur = await db.notes.get(n.id);
      if (!cur || cur.deleted || cur.locked) continue;
      const content = replaceImages(cur.content, map);
      if (content !== cur.content) await put('notes', { ...cur, content }, { keepDate: true });
      saved += map.size;
      await new Promise((r) => setTimeout(r, 200));
    }
    return saved;
  } catch (e) {
    if (!(e instanceof Unavailable)) console.warn('Imagens recortadas', e);
    if (opts.onProgress && e instanceof Unavailable) throw new Error('Sem ligação ao servidor. Tente de novo dentro de momentos.');
    return saved;
  } finally { running = false; }
}
