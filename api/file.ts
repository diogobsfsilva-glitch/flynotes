import { isAuthed, json, unauthorized } from './_lib/auth.js';
import { saveFile, readFile, deleteFile, fileStatus } from './_lib/storage.js';

// GET /api/file?id=...  -> devolve o anexo
// PUT /api/file?id=...  -> carrega o anexo (corpo binário, até ~4 MB)
// DELETE /api/file?id=... -> apaga o anexo
// GET /api/file?check=id1,id2,... -> { missing: [...], inBlob: [...], unknown: [...] } (diagnóstico: anexos que não estão no servidor)
export async function GET(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const url = new URL(req.url);
  const check = url.searchParams.get('check');
  if (check !== null) {
    const ids = check.split(',').filter((x) => /^[A-Za-z0-9_-]{6,64}$/.test(x)).slice(0, 100);
    const res = await Promise.all(ids.map((id) => fileStatus(id).catch((e: any) => { console.error('[file] estado falhou', id, String(e?.message || e)); return 'erro' as const; })));
    console.log('[file] verificação', ids.length, 'ficheiros:', res.filter((r) => r === 'yes').length, 'disponíveis,', res.filter((r) => r === 'blob').length, 'só no Blob,', res.filter((r) => r === 'no').length, 'em falta');
    // inBlob: existem, mas só no Vercel Blob (ainda por copiar para o R2)
    return json({ missing: ids.filter((_, i) => res[i] === 'no'), inBlob: ids.filter((_, i) => res[i] === 'blob'), unknown: ids.filter((_, i) => res[i] === 'erro') });
  }
  const id = url.searchParams.get('id') || '';
  const f = await readFile(id).catch((e: any) => { console.error('[file] leitura falhou', id, String(e?.message || e)); return null; });
  if (!f) console.error('[file] não encontrado', id);
  if (!f) return json({ error: 'não encontrado' }, { status: 404, headers: { 'cache-control': 'no-store' } });
  const headers: Record<string, string> = {
    'content-type': f.contentType,
    'cache-control': 'private, max-age=31536000, immutable',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
  };
  const name = url.searchParams.get('name');
  if (url.searchParams.get('download')) headers['content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name || id)}`;
  if (f.size) headers['content-length'] = String(f.size);
  return new Response(f.stream as any, { headers });
}

export async function PUT(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const id = new URL(req.url).searchParams.get('id') || '';
  const type = req.headers.get('content-type') || 'application/octet-stream';
  const buf = await req.arrayBuffer();
  try {
    await saveFile(id, buf, type);
  } catch (e: any) {
    return json({ error: String(e?.message || e) }, { status: 400 });
  }
  return json({ ok: true, size: buf.byteLength });
}

export async function DELETE(req: Request) {
  if (!(await isAuthed(req))) return unauthorized();
  const id = new URL(req.url).searchParams.get('id') || '';
  await deleteFile(id).catch(() => {});
  return json({ ok: true });
}
