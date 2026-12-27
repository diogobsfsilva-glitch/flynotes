// Web clipper: descarrega uma página e extrai o conteúdo principal (modo artigo).
// Com { image, id, page } guarda uma imagem dessa página nos anexos (o navegador não pode ler imagens de outros sites).
import { isAuthed, json, unauthorized } from './_lib/auth.js';
import { safeFetch, BlockedUrlError } from './_lib/safeFetch.js';
import { imageType, saveFile } from './_lib/storage.js';

const UA = 'Mozilla/5.0 (FlyNotes Web Clipper)';
const MAX_IMAGE = 25 * 1024 * 1024;

/** Lê o corpo sem ultrapassar o limite. Null se for maior. */
async function readUpTo(r: Response, max: number): Promise<Uint8Array | null> {
  if (Number(r.headers.get('content-length')) > max) { await r.body?.cancel(); return null; }
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = r.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); return null; }
    parts.push(value);
  }
  return new Uint8Array(Buffer.concat(parts));
}

/** Tipo pelo conteúdo e não pelo que o site diz: uma página de erro não é guardada como imagem. */
function typeOf(b: Uint8Array): string {
  const known = imageType(b);
  if (known) return known;
  const head = Buffer.from(b.subarray(0, 1024)).toString('utf8');
  if (/^.{4}ftyp(avif|avis)/s.test(Buffer.from(b.subarray(0, 12)).toString('latin1'))) return 'image/avif';
  if (/^\uFEFF?\s*(<\?xml|<!--|<!DOCTYPE svg|<svg)/i.test(head) && /<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return '';
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif', 'image/svg+xml': 'svg' };
function nameOf(url: URL, mime: string): string {
  let base = url.pathname.split('/').pop() || '';
  try { base = decodeURIComponent(base); } catch { /* fica como está */ }
  base = base.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').trim().slice(0, 80);
  return `${base || 'imagem'}.${EXT[mime]}`;
}

/** Falhas do site: resposta 200 com { ok: false }; `gone` = não vale a pena voltar a tentar. */
async function saveImage(body: any): Promise<Response> {
  const id = String(body.id || '');
  if (!/^web-[a-f0-9]{24}$/.test(id)) return json({ error: 'Pedido inválido' }, { status: 400 });
  const lost = (gone: boolean) => json({ ok: false, gone });
  let bytes: Uint8Array | null, final: URL;
  try {
    // Como o navegador: indica só o site de onde a imagem foi recortada, não a página
    let referer = '';
    try { referer = new URL(body.page).origin + '/'; } catch { /* sem página de origem */ }
    const { response: r, url } = await safeFetch(String(body.image), {
      headers: { 'user-agent': UA, accept: 'image/webp,image/png,image/jpeg,image/gif,image/svg+xml,*/*;q=0.5', ...(referer ? { referer } : {}) },
      signal: AbortSignal.timeout(15000),
    });
    final = url;
    if (!r.ok) { await r.body?.cancel(); return lost([400, 404, 410, 451].includes(r.status)); }
    bytes = await readUpTo(r, MAX_IMAGE);
  } catch (e: any) {
    return lost(e instanceof BlockedUrlError || e?.code === 'ENOTFOUND' || e?.code === 'ERR_INVALID_URL');
  }
  const mime = bytes && typeOf(bytes);
  // Imagens minúsculas são contadores de visitas, não fazem parte da página
  if (!bytes || !mime || bytes.length < 100) return lost(true);
  await saveFile(id, bytes, mime);
  return json({ ok: true, mime, size: bytes.length, name: nameOf(final, mime) });
}

/** Muitos sites só carregam a imagem ao deslizar a página: o endereço verdadeiro está noutro atributo. */
function imageSource(img: any): string {
  const src = img.getAttribute('src') || '';
  if (src && !src.startsWith('data:')) return src;
  for (const a of ['data-src', 'data-lazy-src', 'data-original']) if (img.getAttribute(a)) return img.getAttribute(a);
  const set = img.getAttribute('srcset') || img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset') || '';
  const list = [...set.matchAll(/(\S+)(?:\s+([\d.]+)[wx])?\s*(?:,\s+|$)/g)].map((m: any) => ({ url: m[1].replace(/,$/, ''), size: Number(m[2]) || 1 }));
  return list.sort((a: any, b: any) => b.size - a.size)[0]?.url || src;
}

export async function POST(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const body = await req.json().catch(() => ({}));
  if (body?.image) return saveImage(body);
  const url = body?.url;
  let target: URL;
  try {
    target = new URL(url);
    if (!/^https?:$/.test(target.protocol)) throw new Error();
  } catch {
    return json({ error: 'URL inválido' }, { status: 400 });
  }
  let html = '';
  try {
    const { response: r, url: finalUrl } = await safeFetch(target, {
      headers: { 'user-agent': UA, accept: 'text/html,*/*' },
      signal: AbortSignal.timeout(12000),
    });
    target = finalUrl;
    const bytes = new Uint8Array(await r.arrayBuffer()).subarray(0, 4_000_000);
    // Muitos sites portugueses antigos usam ISO-8859-1/Windows-1252: sem isto, os acentos vinham trocados
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
    const charset = r.headers.get('content-type')?.match(/charset=["']?([\w-]+)/i)?.[1] || head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || 'utf-8';
    let dec: TextDecoder;
    try { dec = new TextDecoder(charset); } catch { dec = new TextDecoder(); }
    html = dec.decode(bytes).slice(0, 3_000_000);
  } catch (e: any) {
    if (e instanceof BlockedUrlError) return json({ error: e.message }, { status: 400 });
    if (e?.code === 'ENOTFOUND') return json({ error: 'Não foi possível encontrar o site' }, { status: 502 });
    return json({ error: 'Não foi possível abrir a página' }, { status: 502 });
  }
  const { parseHTML } = await import('linkedom');
  const { Readability } = await import('@mozilla/readability');
  const { document } = parseHTML(html);
  const base = document.createElement('base');
  base.setAttribute('href', target.href);
  document.head?.appendChild(base);
  // Tornar links e imagens absolutos
  for (const el of Array.from(document.querySelectorAll('a[href], img')) as any[]) {
    const attr = el.tagName === 'A' ? 'href' : 'src';
    try { el.setAttribute(attr, new URL(attr === 'src' ? imageSource(el) : el.getAttribute(attr), target).href); } catch {}
  }
  const pageTitle = document.querySelector('title')?.textContent?.trim() || target.hostname;
  let article: any = null;
  try { article = new Readability(document as any).parse(); } catch {}
  return json({
    title: article?.title || pageTitle,
    content: article?.content || '',
    excerpt: article?.excerpt || '',
    siteName: article?.siteName || target.hostname,
    url: target.href,
  });
}
