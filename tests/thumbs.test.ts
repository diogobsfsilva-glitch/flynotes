import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.FLYNOTES_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'fn-thumbs-'));
const { saveFile, readFile, deleteFile, saveThumb, readThumb, listThumbs } = await import('../api/_lib/storage.js');
const jpg = (n = 100) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff]); return b.buffer; };

test('miniatura: guarda-se à parte do original e lista-se', async () => {
  await saveFile('imagem0001', new Uint8Array([1, 2, 3]), 'image/jpeg');
  assert.equal(await readThumb('imagem0001'), null);
  await saveThumb('imagem0001', jpg());
  assert.equal((await readThumb('imagem0001'))?.type, 'image/jpeg');
  assert.deepEqual(await listThumbs(), ['imagem0001']);
  assert.deepEqual([...((await readFile('imagem0001'))!.stream as Uint8Array)], [1, 2, 3]);
});

test('miniatura: recusa o que não é imagem, ficheiros grandes e nomes inválidos', async () => {
  await assert.rejects(saveThumb('imagem0002', new TextEncoder().encode('<svg onload=alert(1)>').buffer as ArrayBuffer));
  await assert.rejects(saveThumb('imagem0002', jpg(500 * 1024)));
  await assert.rejects(saveThumb('../segredo', jpg()));
});

test('apagar a imagem apaga também a miniatura', async () => {
  await deleteFile('imagem0001');
  assert.equal(await readThumb('imagem0001'), null);
  assert.equal(await readFile('imagem0001'), null);
});
