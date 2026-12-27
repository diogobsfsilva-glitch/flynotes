// Armazenamento de anexos e cópias de segurança. Por ordem de preferência:
//   1. Cloudflare R2 (variáveis R2_*): 10 GB gratuitos e sem custo de transferência;
//   2. Vercel Blob (BLOB_READ_WRITE_TOKEN), privado;
//   3. sistema de ficheiros (aplicação de computador e desenvolvimento).
// Com R2 e Blob configurados ao mesmo tempo, o R2 é o principal e o Blob só é lido para trazer
// os ficheiros antigos: cada ficheiro lido do Blob é copiado para o R2 (migração gradual).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AwsClient } from 'aws4fetch';

const env = (k: string) => (process.env[k] || '').trim();
export const r2Enabled = () => !!(env('R2_ACCOUNT_ID') && env('R2_ACCESS_KEY_ID') && env('R2_SECRET_ACCESS_KEY') && env('R2_BUCKET'));
const useBlob = () => !!env('BLOB_READ_WRITE_TOKEN');
const dataDir = () => process.env.FLYNOTES_DATA_DIR || '.data';
const localDir = () => path.join(dataDir(), 'files');

/** Onde ficam os ficheiros novos: 'r2', 'blob' ou 'fs'. */
export const storageMode = (): 'r2' | 'blob' | 'fs' => (r2Enabled() ? 'r2' : useBlob() ? 'blob' : 'fs');
/** Compatibilidade: indica se o carregamento direto para o Vercel Blob está disponível. */
export const blobEnabled = () => storageMode() === 'blob';

function safeId(id: string) {
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) throw new Error('invalid id');
  return id;
}
const safePath = (p: string) => {
  if (!/^[A-Za-z0-9/_.-]{3,120}$/.test(p) || p.includes('..')) throw new Error('invalid path');
  return p;
};

// ---------- Cloudflare R2 (API compatível com S3) ----------
let client: AwsClient | null = null;
async function r2(): Promise<AwsClient> {
  if (!client) {
    const { AwsClient } = await import('aws4fetch');
    client = new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' });
  }
  return client;
}
// R2_ENDPOINT (opcional) permite usar outro serviço compatível com S3
const r2Url = (key = '') => `${env('R2_ENDPOINT').replace(/\/$/, '') || `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`}/${encodeURIComponent(env('R2_BUCKET'))}/${key.split('/').map(encodeURIComponent).join('/')}`;

async function r2Fetch(key: string, init: RequestInit = {}, query = ''): Promise<Response> {
  return (await r2()).fetch(r2Url(key) + query, init);
}
async function r2Put(key: string, body: Uint8Array | ArrayBuffer, contentType: string) {
  const r = await r2Fetch(key, { method: 'PUT', body: body as any, headers: { 'content-type': contentType } });
  if (!r.ok) throw new Error(`R2 recusou a gravação (${r.status}): ${(await r.text()).slice(0, 200)}`);
}
async function r2Get(key: string): Promise<Response | null> {
  const r = await r2Fetch(key);
  if (r.status === 404) { await r.body?.cancel(); return null; }
  if (!r.ok) throw new Error(`R2 recusou a leitura (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return r;
}
async function r2Exists(key: string): Promise<boolean> {
  const r = await r2Fetch(key, { method: 'HEAD' });
  if (r.status === 404) return false;
  if (!r.ok) throw new Error(`R2 (${r.status})`);
  return true;
}
async function r2Delete(key: string) {
  const r = await r2Fetch(key, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) throw new Error(`R2 recusou apagar (${r.status})`);
}
async function r2List(prefix: string): Promise<{ pathname: string; size: number; uploadedAt: number }[]> {
  const out: { pathname: string; size: number; uploadedAt: number }[] = [];
  let token = '';
  do {
    const q = `?list-type=2&prefix=${encodeURIComponent(prefix)}${token ? '&continuation-token=' + encodeURIComponent(token) : ''}`;
    const r = await r2Fetch('', {}, q);
    if (!r.ok) throw new Error(`R2 recusou a listagem (${r.status})`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const tag = (t: string) => m[1].match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] || '';
      out.push({ pathname: decodeXml(tag('Key')), size: Number(tag('Size')), uploadedAt: new Date(tag('LastModified')).getTime() });
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? decodeXml(xml.match(/<NextContinuationToken>([^<]*)</)?.[1] || '') : '';
  } while (token);
  return out;
}
const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Testa as chaves e o bucket do R2 sem ler nem escrever dados: pede um objeto que não existe. */
let lastHealth = { text: '', at: 0 };
export async function r2Health(): Promise<string> {
  if (Date.now() - lastHealth.at > 60000) lastHealth = { text: await checkR2(), at: Date.now() };
  return lastHealth.text;
}
async function checkR2(): Promise<string> {
  if (!r2Enabled()) return 'não configurado';
  try {
    const r = await r2Fetch('_health/' + Date.now(), { method: 'HEAD' });
    if (r.status === 404) return 'ok';
    return r.status === 403 ? 'chaves recusadas (403)' : `resposta inesperada (${r.status})`;
  } catch (e: any) {
    return 'sem ligação: ' + String(e?.message || e).slice(0, 100);
  }
}

/** Endereço assinado (15 minutos) para o navegador enviar um ficheiro grande diretamente para o R2. */
export async function presignUpload(id: string, contentType: string): Promise<string> {
  safeId(id);
  const req = await (await r2()).sign(new Request(r2Url(`files/${id}`) + '?X-Amz-Expires=900', { method: 'PUT', headers: { 'content-type': contentType } }), { aws: { signQuery: true } });
  return req.url;
}

// ---------- Vercel Blob ----------
async function blobGet(key: string): Promise<{ stream: ReadableStream; contentType: string; size?: number } | null> {
  const { get } = await import('@vercel/blob');
  let r = await get(key, { access: 'private' }).catch(() => null);
  // A cache da Vercel pode ter guardado um "não encontrado" antigo: lê diretamente do armazenamento
  if (!r || r.statusCode !== 200 || !r.stream) r = await get(key, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  return { stream: r.stream as ReadableStream, contentType: r.blob.contentType || 'application/octet-stream', size: r.blob.size ?? undefined };
}
async function blobExists(key: string): Promise<boolean> {
  const { head } = await import('@vercel/blob');
  try { await head(key); return true; } catch (e: any) {
    if (e?.name === 'BlobNotFoundError' || /not.?found/i.test(String(e?.message))) return false;
    throw e;
  }
}

/** Lê um ficheiro antigo do Blob e copia-o para o R2. Devolve null se não existir (ou o Blob não deixar ler). */
async function migrateFromBlob(key: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!useBlob()) return null;
  const b = await blobGet(key).catch((e) => { console.error('[storage] Blob indisponível para', key, String(e?.message || e)); return null; });
  if (!b) { console.error('[storage] não existe no Blob', key); return null; }
  const bytes = new Uint8Array(await new Response(b.stream).arrayBuffer());
  await r2Put(key, bytes, b.contentType).catch((e) => console.error('[storage] cópia para o R2 falhou', key, String(e?.message || e)));
  return { bytes, contentType: b.contentType };
}

// ---------- Anexos ----------
export async function saveFile(id: string, body: ArrayBuffer | Uint8Array, contentType: string) {
  safeId(id);
  const mode = storageMode();
  if (mode === 'r2') return r2Put(`files/${id}`, body, contentType);
  if (mode === 'blob') {
    const { put } = await import('@vercel/blob');
    await put(`files/${id}`, Buffer.from(body as ArrayBuffer), { access: 'private', contentType, addRandomSuffix: false, allowOverwrite: true });
    return;
  }
  await fs.mkdir(localDir(), { recursive: true });
  await fs.writeFile(path.join(localDir(), id), Buffer.from(body as ArrayBuffer));
  await fs.writeFile(path.join(localDir(), id + '.type'), contentType);
}

export async function readFile(id: string): Promise<{ stream: ReadableStream | Uint8Array; contentType: string; size?: number } | null> {
  safeId(id);
  const key = `files/${id}`;
  const mode = storageMode();
  if (mode === 'r2') {
    const r = await r2Get(key);
    if (r?.body) {
      const len = Number(r.headers.get('content-length')) || undefined;
      return { stream: r.body, contentType: r.headers.get('content-type') || 'application/octet-stream', size: len };
    }
    const m = await migrateFromBlob(key);
    return m ? { stream: m.bytes, contentType: m.contentType, size: m.bytes.length } : null;
  }
  if (mode === 'blob') return blobGet(key);
  try {
    const buf = await fs.readFile(path.join(localDir(), id));
    const type = await fs.readFile(path.join(localDir(), id + '.type'), 'utf8').catch(() => 'application/octet-stream');
    return { stream: new Uint8Array(buf), contentType: type, size: buf.length };
  } catch {
    return null;
  }
}

/** 'yes' = disponível; 'blob' = só no Vercel Blob (ainda por copiar para o R2); 'no' = não existe. */
export async function fileStatus(id: string): Promise<'yes' | 'blob' | 'no'> {
  safeId(id);
  const key = `files/${id}`;
  const mode = storageMode();
  if (mode === 'r2') {
    if (await r2Exists(key)) return 'yes';
    return useBlob() && (await blobExists(key).catch(() => false)) ? 'blob' : 'no';
  }
  if (mode === 'blob') return (await blobExists(key)) ? 'yes' : 'no';
  return fs.stat(path.join(localDir(), id)).then(() => 'yes' as const, () => 'no' as const);
}
export const fileExists = async (id: string) => (await fileStatus(id)) !== 'no';

export async function deleteFile(id: string) {
  safeId(id);
  await deleteObject(thumbKey(id)).catch(() => {});
  const key = `files/${id}`;
  const mode = storageMode();
  if (mode === 'r2') {
    await r2Delete(key);
    if (useBlob()) await import('@vercel/blob').then(({ del }) => del(key)).catch(() => {});
    return;
  }
  if (mode === 'blob') {
    const { del } = await import('@vercel/blob');
    await del(key);
    return;
  }
  await fs.rm(path.join(localDir(), id), { force: true });
  await fs.rm(path.join(localDir(), id + '.type'), { force: true });
}

// ---------- Miniaturas (criadas pelos dispositivos, para as listas) ----------
const thumbKey = (id: string) => `thumbs/${safeId(id)}`;
const MAX_THUMB = 400 * 1024;
/** Tipo da imagem pelos primeiros bytes; '' se não for um dos formatos aceites. */
export function imageType(b: Uint8Array): string {
  const s = String.fromCharCode(...b.subarray(0, 12));
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (s.startsWith('\x89PNG')) return 'image/png';
  if (s.startsWith('GIF8')) return 'image/gif';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  return '';
}
export async function saveThumb(id: string, body: ArrayBuffer) {
  const bytes = new Uint8Array(body);
  const type = imageType(bytes);
  if (!type || bytes.length > MAX_THUMB) throw new Error('miniatura inválida');
  await putObject(thumbKey(id), bytes, type);
}
export async function readThumb(id: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  // No R2 lê-se diretamente: as miniaturas nunca estiveram no Vercel Blob
  const key = thumbKey(id);
  const bytes = storageMode() === 'r2' ? await r2Get(key).then(async (r) => (r ? new Uint8Array(await r.arrayBuffer()) : null)) : await getObject(key);
  const type = bytes ? imageType(bytes) : '';
  return bytes && type ? { bytes, type } : null;
}
export const listThumbs = async () => (await (storageMode() === 'r2' ? r2List('thumbs/') : listObjects('thumbs/'))).map((o) => o.pathname.slice('thumbs/'.length));

/** Copia para o R2 um lote de ficheiros que ainda só estão no Vercel Blob. */
export async function migrateBatch(cursor?: string): Promise<{ copied: number; skipped: number; failed: number; cursor?: string; error?: string }> {
  if (!(r2Enabled() && useBlob())) return { copied: 0, skipped: 0, failed: 0, error: 'É preciso ter o R2 e o Vercel Blob configurados.' };
  const { list } = await import('@vercel/blob');
  const page = await list({ prefix: 'files/', cursor, limit: 25 });
  let copied = 0, skipped = 0, failed = 0;
  let error: string | undefined;
  await Promise.all(page.blobs.map(async (b) => {
    try {
      if (await r2Exists(b.pathname)) { skipped++; return; }
      const m = await migrateFromBlob(b.pathname);
      if (m) copied++; else { failed++; error ??= 'O Vercel Blob não deixou ler os ficheiros (armazenamento suspenso?).'; }
    } catch (e: any) { failed++; error ??= String(e?.message || e); }
  }));
  return { copied, skipped, failed, cursor: page.hasMore ? page.cursor : undefined, error };
}

/** Compara, por nome e tamanho, os anexos do Vercel Blob com os do R2 (para saber se o Blob já pode ser apagado). */
export async function compareStores(): Promise<{ mode: 'r2' | 'blob' | 'fs'; old: number; copied: number; missing: number; different: number; hasOld: boolean }> {
  const mode = storageMode();
  if (mode !== 'r2' || !useBlob()) return { mode, old: 0, copied: 0, missing: 0, different: 0, hasOld: false };
  const [old, now] = await Promise.all([blobList('files/'), r2List('files/')]);
  const sizes = new Map(now.map((o) => [o.pathname, o.size]));
  let copied = 0, missing = 0, different = 0;
  for (const o of old) {
    const size = sizes.get(o.pathname);
    if (size === undefined) missing++;
    else if (size !== o.size) different++;
    else copied++;
  }
  return { mode, old: old.length, copied, missing, different, hasOld: true };
}

// ---------- Objetos genéricos (cópias de segurança) ----------
export async function putObject(pathname: string, body: Uint8Array, contentType: string) {
  safePath(pathname);
  const mode = storageMode();
  if (mode === 'r2') return r2Put(pathname, body, contentType);
  if (mode === 'blob') {
    const { put } = await import('@vercel/blob');
    await put(pathname, Buffer.from(body), { access: 'private', contentType, addRandomSuffix: false, allowOverwrite: true });
    return;
  }
  const full = path.join(dataDir(), pathname);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, body);
}

export async function getObject(pathname: string): Promise<Uint8Array | null> {
  safePath(pathname);
  const mode = storageMode();
  if (mode === 'r2') {
    const r = await r2Get(pathname);
    if (r) return new Uint8Array(await r.arrayBuffer());
    return (await migrateFromBlob(pathname))?.bytes || null;
  }
  if (mode === 'blob') {
    const b = await blobGet(pathname);
    return b ? new Uint8Array(await new Response(b.stream).arrayBuffer()) : null;
  }
  try { return new Uint8Array(await fs.readFile(path.join(dataDir(), pathname))); } catch { return null; }
}

async function blobList(prefix: string) {
  const { list } = await import('@vercel/blob');
  const out: { pathname: string; size: number; uploadedAt: number }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    for (const b of r.blobs) out.push({ pathname: b.pathname, size: b.size, uploadedAt: new Date(b.uploadedAt).getTime() });
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

export async function listObjects(prefix: string): Promise<{ pathname: string; size: number; uploadedAt: number }[]> {
  safePath(prefix);
  const mode = storageMode();
  if (mode === 'r2') {
    const inR2 = await r2List(prefix);
    if (!useBlob()) return inR2;
    // Durante a migração, mostra também as cópias que ainda só estão no Blob
    const seen = new Set(inR2.map((o) => o.pathname));
    const old = await blobList(prefix).catch(() => []);
    return [...inR2, ...old.filter((o) => !seen.has(o.pathname))];
  }
  if (mode === 'blob') return blobList(prefix);
  const dir = path.join(dataDir(), prefix);
  try {
    const names = await fs.readdir(dir);
    return Promise.all(names.map(async (n) => { const st = await fs.stat(path.join(dir, n)); return { pathname: prefix.replace(/\/?$/, '/') + n, size: st.size, uploadedAt: st.mtimeMs }; }));
  } catch { return []; }
}

export async function deleteObject(pathname: string) {
  safePath(pathname);
  const mode = storageMode();
  if (mode === 'r2') {
    await r2Delete(pathname);
    if (useBlob()) await import('@vercel/blob').then(({ del }) => del(pathname)).catch(() => {});
    return;
  }
  if (mode === 'blob') {
    const { del } = await import('@vercel/blob');
    await del(pathname);
    return;
  }
  await fs.rm(path.join(dataDir(), pathname), { force: true });
}
