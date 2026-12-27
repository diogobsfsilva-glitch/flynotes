// Carregamento direto de ficheiros grandes (> 4 MB) e migração de anexos.
//   GET ?health=1                         -> { mode, r2 } estado do armazenamento (sem sessão)
//   GET ?thumb=id / PUT ?thumb=id         -> lê / guarda a miniatura de uma imagem
//   GET ?thumbs=1                         -> { ids } imagens que já têm miniatura
//   (aqui e não num ficheiro próprio: o plano gratuito da Vercel só permite 12 funções)
//   GET                                   -> { mode: 'r2' | 'blob' | 'fs', enabled } (enabled = Vercel Blob direto)
//   POST { action: 'presign', id, type }  -> { url } endereço assinado para PUT direto no Cloudflare R2
//   POST { action: 'migrate', cursor? }   -> copia um lote de anexos do Vercel Blob para o R2
//   POST { action: 'compare' }             -> compara os anexos do Vercel Blob com os do R2
//   POST (corpo do @vercel/blob/client)   -> tokens para carregamento direto no Vercel Blob
import { isAuthed, json, unauthorized } from './_lib/auth.js';
import { blobEnabled, storageMode, presignUpload, migrateBatch, compareStores, r2Health, saveThumb, readThumb, listThumbs } from './_lib/storage.js';

export async function GET(req: Request) {
  // ?health=1: estado do armazenamento, sem sessão (não revela dados nem chaves)
  if (new URL(req.url).searchParams.get('health')) return json({ mode: storageMode(), r2: await r2Health() });
  if (!(await isAuthed(req))) return unauthorized();
  const q = new URL(req.url).searchParams;
  if (q.get('thumbs')) return json({ ids: await listThumbs() });
  const thumb = q.get('thumb');
  if (thumb !== null) {
    const t = await readThumb(thumb).catch((e: any) => { console.error('[thumb] leitura falhou', thumb, String(e?.message || e)); return null; });
    if (!t) return json({ error: 'não encontrada' }, { status: 404 });
    return new Response(t.bytes as any, { headers: { 'content-type': t.type, 'content-length': String(t.bytes.length), 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
  }
  return json({ mode: storageMode(), enabled: blobEnabled() });
}

export async function PUT(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  try { await saveThumb(new URL(req.url).searchParams.get('thumb') || '', await req.arrayBuffer()); }
  catch (e: any) { return json({ error: String(e?.message || e) }, { status: 400 }); }
  return json({ ok: true });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (body?.action === 'presign') {
    if (!(await isAuthed(req))) return unauthorized();
    if (storageMode() !== 'r2') return json({ error: 'R2 não configurado' }, { status: 501 });
    const id = String(body.id || '');
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(id)) return json({ error: 'id inválido' }, { status: 400 });
    return json({ url: await presignUpload(id, String(body.type || 'application/octet-stream').slice(0, 200)) });
  }
  if (body?.action === 'compare') {
    if (!(await isAuthed(req))) return unauthorized();
    try {
      const r = await compareStores();
      console.log('[compare]', JSON.stringify(r));
      return json(r);
    } catch (e: any) {
      console.error('[compare] falhou:', String(e?.message || e));
      return json({ error: String(e?.message || e) }, { status: 502 });
    }
  }
  if (body?.action === 'migrate') {
    if (!(await isAuthed(req))) return unauthorized();
    try {
      const r = await migrateBatch(typeof body.cursor === 'string' ? body.cursor : undefined);
      console.log('[migrate] lote:', JSON.stringify(r));
      return json(r);
    } catch (e: any) {
      console.error('[migrate] falhou:', String(e?.message || e));
      return json({ error: String(e?.message || e) }, { status: 502 });
    }
  }

  if (!blobEnabled()) return json({ error: 'blob indisponível' }, { status: 501 });
  const { handleUpload } = await import('@vercel/blob/client');
  // O pedido de token exige sessão; o callback de conclusão vem da Vercel e é validado pela biblioteca.
  if (body?.type === 'blob.generate-client-token' && !(await isAuthed(req))) return unauthorized();
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname: string) => {
        if (!/^files\/[A-Za-z0-9_-]{6,64}$/.test(pathname)) throw new Error('caminho inválido');
        return { addRandomSuffix: false, allowOverwrite: true, maximumSizeInBytes: 200 * 1024 * 1024 };
      },
      onUploadCompleted: async () => {},
    });
    return json(result);
  } catch (e: any) {
    return json({ error: String(e?.message || e) }, { status: 400 });
  }
}
