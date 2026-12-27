// Usa o pdf.js a sério: se uma atualização mudar a forma como escreve os PDF, este teste falha.
import test from 'node:test';
import assert from 'node:assert/strict';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { setRotations } from '../src/lib/pdfRotate.js';

function sample(rotations: number[]) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${rotations.length} /Kids [${rotations.map((_, i) => `${3 + i} 0 R`).join(' ')}] >>`,
    ...rotations.map((r, i) => `<< /Type /Page /Parent 2 0 R /Rotate ${r} /MediaBox [0 0 ${200 + i} 300] >>`)];
  let s = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new TextEncoder().encode(s);
}
const open = (data: Uint8Array) => getDocument({ data: data.slice(), verbosity: 0 }).promise;

for (const n of [3, 200]) { // o índice do PDF só vai comprimido nos ficheiros maiores
  test(`rodar páginas num PDF de ${n} páginas`, async () => {
    const src = await open(sample(Array.from({ length: n }, (_, i) => (i === 1 ? 90 : 0))));
    const made = (await src.extractPages([{ document: null }])) as Uint8Array<ArrayBuffer>;
    const before = await open(made);
    const angles = new Map<number, number>();
    for (const [page, a] of [[1, 270], [2, 180], [n, 90]]) angles.set((await before.getPage(page)).ref!.num, a);
    const out = await setRotations(made, angles);
    assert.equal(out.length, made.length);
    const after = await open(out);
    assert.equal(after.numPages, n);
    const got = [];
    for (let i = 1; i <= n; i++) { const p = await after.getPage(i); got.push(p.rotate); assert.equal(p.view[2], 199 + i); }
    assert.deepEqual([got[0], got[1], got[n - 1]], [270, 180, 90]);
    assert.ok(got.slice(2, -1).every((r) => r === 0));
  });
}

test('um PDF escrito de outra forma dá erro, não sai estragado', async () => {
  await assert.rejects(setRotations(sample([0]), new Map([[3, 90]])));
});
