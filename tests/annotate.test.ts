import test from 'node:test';
import assert from 'node:assert/strict';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { bounds, cleanCrop, handles, hits, markerOutline, moved, pdfAnnotation, plainText, pullCrop, pulled, simplify, strokes, svgPath, topAt, type Shape } from '../src/lib/annotate.js';

const measure = (t: string, size: number) => t.length * size * 0.5;
const mk = (t: Shape['t'], pts: number[], o: Partial<Shape> = {}): Shape => ({ id: t, p: 0, t, c: '#dc2626', w: 4, pts, ...o });

test('simplificar tira os pontos a mais e guarda os cantos', () => {
  const line = Array.from({ length: 50 }, (_, i) => [i, 0]).flat();
  assert.deepEqual(simplify(line, 0.5), [0, 0, 49, 0]);
  assert.deepEqual(simplify([...line, 49, 10], 0.5), [0, 0, 49, 0, 49, 10]);
  assert.deepEqual(simplify([3, 4], 1), [3, 4]);
});

test('acertar numa forma: no traço, não no interior', () => {
  const r = mk('rect', [10, 10, 110, 60]);
  assert.ok(hits(r, 60, 11, 3, measure));
  assert.ok(!hits(r, 60, 35, 3, measure));
  const t = mk('text', [0, 0], { s: 'Olá', w: 20 });
  assert.ok(hits(t, 15, 13, 0, measure));
  assert.equal(topAt([r, mk('line', [0, 10, 200, 10])], 0, 60, 10, 2, measure)?.t, 'line');
  assert.equal(topAt([r], 1, 60, 10, 2, measure), null);
});

test('mover e puxar formas', () => {
  assert.deepEqual(moved(mk('line', [0, 0, 10, 10]), 5, -2).pts, [5, -2, 15, 8]);
  assert.deepEqual(pulled(mk('arrow', [0, 0, 10, 10]), 1, 50, 60, measure).pts, [0, 0, 50, 60]);
  assert.deepEqual(bounds(pulled(mk('rect', [0, 0, 10, 10]), 0, -20, -30, measure), measure), { x: -20, y: -30, w: 30, h: 40 });
  assert.deepEqual(pulled(mk('pen', [0, 0, 5, 5, 10, 10]), 2, 20, 30, measure).pts, [0, 0, 10, 15, 20, 30]);
  // o texto cresce por igual e o canto oposto fica no sítio
  const t = mk('text', [100, 100], { s: 'abcd', w: 10 });
  const big = pulled(t, 0, 80, 86.5, measure);
  assert.equal(big.w, 20);
  assert.deepEqual(handles(big, measure)[2], handles(t, measure)[2]);
});

test('recorte dentro da imagem e com tamanho mínimo', () => {
  assert.equal(cleanCrop({ x: 0, y: 0, w: 1000, h: 500 }, 1000, 500), undefined);
  assert.deepEqual(cleanCrop({ x: -50, y: 10, w: 200, h: 900 }, 1000, 500), { x: 0, y: 10, w: 150, h: 490 });
  assert.deepEqual(pullCrop({ x: 100, y: 100, w: 200, h: 200 }, 'nw', 500, -300, 1000, 500), { x: 280, y: 0, w: 20, h: 300 });
  assert.deepEqual(pullCrop({ x: 100, y: 100, w: 200, h: 200 }, 'move', 5000, 5, 1000, 500), { x: 800, y: 105, w: 200, h: 200 });
});

test('um toque com a caneta deixa um ponto', () => {
  assert.equal(svgPath(strokes(mk('pen', [5, 5]))), 'M5 5L5.01 5');
  assert.ok(markerOutline(mk('marker', [5, 5])).every(Number.isFinite));
});

test('texto que a letra dos PDF sabe escrever', () => {
  assert.ok(plainText('Ação: 1 200 € — «já» está…\nNº 5'));
  assert.ok(!plainText('feito ✅'));
  assert.ok(!plainText('привет'));
});

// Usa o pdf.js a sério: se uma atualização mudar a forma como grava anotações, este teste falha.
function sample(rotations: number[]) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${rotations.length} /Kids [${rotations.map((_, i) => `${3 + i} 0 R`).join(' ')}] >>`,
    ...rotations.map((r) => `<< /Type /Page /Parent 2 0 R /Rotate ${r} /MediaBox [0 0 200 300] >>`)];
  let s = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const x = s.length;
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return new TextEncoder().encode(s);
}
const open = (data: Uint8Array) => getDocument({ data: data.slice(), verbosity: 0 }).promise;

test('as anotações ficam no PDF, na página e no sítio certos', async () => {
  const doc = await open(sample([0, 90]));
  const shapes = [mk('pen', [10, 10, 20, 30, 40, 20]), mk('arrow', [10, 100, 100, 100]), mk('marker', [10, 200, 120, 200], { w: 12 }), mk('rect', [10, 10, 60, 40], { p: 1 }), mk('text', [20, 50], { p: 1, s: 'Ação «já»\n5 €', w: 12 })];
  for (const [i, s] of shapes.entries()) {
    const page = await doc.getPage(s.p + 1);
    const vp = page.getViewport({ scale: 1 });
    doc.annotationStorage.setValue(`pdfjs_internal_editor_${i}`, pdfAnnotation(s, page.rotate, (x, y) => vp.convertToPdfPoint(x, y), measure));
  }
  const out = await open(await doc.saveDocument());
  const [a, b] = [await (await out.getPage(1)).getAnnotations(), await (await out.getPage(2)).getAnnotations()];
  assert.deepEqual(a.map((x: any) => x.subtype), ['Ink', 'Ink', 'Ink']);
  assert.deepEqual(b.map((x: any) => x.subtype), ['Ink', 'FreeText']);
  assert.ok([...a, ...b].every((x: any) => x.hasAppearance));
  assert.equal(b[1].contentsObj.str, 'Ação «já»\n5 €');
  // página direita: y do ecrã 100 = 200 no PDF; página rodada 90°: x do ecrã passa a ser o y do PDF
  assert.ok(a[1].rect[1] < 200 && a[1].rect[3] > 200 && a[1].rect[0] < 10);
  assert.ok(Math.abs(b[0].rect[0] - 7) < 0.1 && Math.abs(b[0].rect[1] - 7) < 0.1 && Math.abs(b[0].rect[3] - 63) < 0.1);
});
