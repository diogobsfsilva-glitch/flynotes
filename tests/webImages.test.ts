import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.FLYNOTES_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'fn-web-'));
process.env.SESSION_SECRET = 'x'.repeat(48);
const { externalImages, replaceImages, imageId } = await import('../src/lib/webImages.js');
const { POST } = await import('../api/clip.js');
const { readFile } = await import('../api/_lib/storage.js');
const auth = await import('../api/_lib/auth.js');

// Site simulado num endereço público que nunca chega a ser contactado
const SITE = 'http://93.184.216.34';
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500)]);
let referer = '';
const pages: Record<string, () => Response> = {
  '/Foto%20do%20hotel.jpg': () => new Response(jpg, { headers: { 'content-type': 'image/jpeg' } }),
  '/mentira.jpg': () => new Response('<html>404 disfarçado' + ' '.repeat(500), { headers: { 'content-type': 'image/jpeg' } }),
  '/ponto.gif': () => new Response(Buffer.from('GIF89a' + '0'.repeat(37))),
  '/enorme.jpg': () => new Response(jpg, { headers: { 'content-length': String(60 * 1024 * 1024) } }),
  '/sem-fim.jpg': () => new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(4 * 1024 * 1024).fill(255)); } })),
  '/desenho.svg': () => new Response('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/><!-- ' + 'x'.repeat(100) + ' --></svg>'),
  '/apagada.jpg': () => new Response('', { status: 404 }),
  '/avariado.jpg': () => new Response('', { status: 503 }),
  '/interno': () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/segredo.jpg' } }),
  '/pagina': () => new Response(`<html><head><title>Artigo</title></head><body><article><h1>Artigo</h1>${'<p>Texto longo do artigo com várias palavras, vírgulas, e conteúdo suficiente para ser lido.</p>'.repeat(12)}
    <p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/a.jpg"> texto</p><p><img srcset="/p.jpg 300w, /g.jpg 1200w"> texto</p><p><img src="/n.jpg"> texto</p></article></body></html>`, { headers: { 'content-type': 'text/html' } }),
};
const real = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (u: any, init: any) => {
    const url = new URL(String(u));
    assert.equal(url.origin, SITE, 'só o site simulado pode ser contactado');
    referer = init?.headers?.referer || '';
    return (pages[url.pathname] || (() => new Response('', { status: 404 })))();
  }) as any;
});
after(() => { globalThis.fetch = real; });

const ID = 'web-' + 'a1'.repeat(12);
const ask = async (body: object, cookie = true) => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = session;
  return POST(new Request('http://localhost/api/clip', { method: 'POST', headers, body: JSON.stringify(body) }));
};
const image = async (p: string, page?: string) => (await ask({ image: SITE + p, id: ID, page })).json();
let session = '';
before(() => { session = auth.sessionCookie().split(';')[0]; });

test('troca só as imagens guardadas e não mexe no resto', () => {
  const html = '<p>a &amp; b</p><img alt="x" src="https://s.pt/a.jpg?w=1&amp;h=2"><img src="/api/file?id=abc123"><a href="https://s.pt/a.jpg">liga</a><img src="https://s.pt/b.jpg">';
  assert.deepEqual(externalImages(html), ['https://s.pt/a.jpg?w=1&h=2', 'https://s.pt/b.jpg']);
  assert.equal(replaceImages(html, new Map([['https://s.pt/a.jpg?w=1&h=2', 'web-1']])), html.replace('https://s.pt/a.jpg?w=1&amp;h=2', '/api/file?id=web-1'));
});
test('o nome da cópia é igual em todos os dispositivos e diferente em cada nota', async () => {
  const a = await imageId('n1', 'https://s.pt/a.jpg');
  assert.match(a, /^web-[a-f0-9]{24}$/);
  assert.equal(a, await imageId('n1', 'https://s.pt/a.jpg'));
  assert.notEqual(a, await imageId('n2', 'https://s.pt/a.jpg'));
});
test('guarda a imagem com nome legível e só indica o site de origem', async () => {
  assert.deepEqual(await image('/Foto%20do%20hotel.jpg', 'https://jornal.pt/noticia-privada?u=1'), { ok: true, mime: 'image/jpeg', size: 503, name: 'Foto do hotel.jpg' });
  assert.equal(referer, 'https://jornal.pt/');
  assert.equal((await readFile(ID))?.contentType, 'image/jpeg');
  assert.equal((await image('/desenho.svg')).mime, 'image/svg+xml');
});
test('recusa de vez o que não é imagem, é enorme, minúsculo, apagado ou da rede interna', async () => {
  for (const p of ['/mentira.jpg', '/ponto.gif', '/enorme.jpg', '/sem-fim.jpg', '/apagada.jpg', '/interno']) assert.deepEqual(await image(p), { ok: false, gone: true }, p);
  assert.deepEqual(await (await ask({ image: 'http://192.168.1.1/a.jpg', id: ID })).json(), { ok: false, gone: true });
});
test('uma avaria do site é para tentar de novo', async () => { assert.deepEqual(await image('/avariado.jpg'), { ok: false, gone: false }); });
test('exige sessão e não deixa escrever por cima de outros anexos', async () => {
  assert.equal((await ask({ image: SITE + '/desenho.svg', id: ID }, false)).status, 401);
  assert.equal((await ask({ image: SITE + '/desenho.svg', id: 'fotodafamilia' })).status, 400);
});
test('página com imagens que só carregam ao deslizar: usa o endereço verdadeiro', async () => {
  const j = await (await ask({ url: SITE + '/pagina' })).json();
  assert.deepEqual(externalImages(j.content), [SITE + '/a.jpg', SITE + '/g.jpg', SITE + '/n.jpg']);
});
