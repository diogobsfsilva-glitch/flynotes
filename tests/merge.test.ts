import test from 'node:test';
import assert from 'node:assert/strict';
import { planMerge, runMerge, type Api, type Doc, type Sent } from '../desktop/src/merge.js';

const doc = (type: string, id: string, data: any, updatedAt = 1000, deleted = false): Doc => ({ id, type, data: { id, ...data }, updatedAt, deleted });
const note = (id: string, title: string, content: string, x: any = {}, at = 1000) => doc('note', id, { title, content, text: '', notebookId: '', tagIds: [], trashed: 0, createdAt: 1, ...x }, at);
const of = (docs: Doc[], type: string) => docs.filter((d) => d.type === type);
/** Aplica o plano à nuvem, como o servidor faria. */
const apply = (cloud: Doc[], docs: Doc[]) => { const m = new Map(cloud.map((d) => [d.id, d])); for (const d of docs) { assert.ok(!m.has(d.id), 'nunca escreve por cima: ' + d.id); m.set(d.id, d); } return [...m.values()]; };

test('une cadernos e etiquetas pelo nome e corrige as referências', () => {
  const local = [doc('notebook', 'nbLocal1', { name: 'Trabalho ' }), doc('tag', 'tagLoc01', { name: 'Urgente' }), doc('tag', 'tagLoc02', { name: 'Obras', parentId: 'tagLoc01' }), note('notaL001', 'A', '<p>a</p>', { notebookId: 'nbLocal1', tagIds: ['tagLoc01', 'tagLoc02'] })];
  const cloud = [doc('notebook', 'nbNuvem1', { name: 'trabalho' }), doc('tag', 'tagNuv01', { name: 'urgente' })];
  const p = planMerge(local, cloud, {});
  assert.equal(of(p.docs, 'notebook').length, 0);
  assert.deepEqual(of(p.docs, 'tag').map((t) => [t.id, t.data.parentId]), [['tagLoc02', 'tagNuv01']]);
  const [n] = of(p.docs, 'note');
  assert.equal(n.data.notebookId, 'nbNuvem1');
  assert.deepEqual(n.data.tagIds, ['tagNuv01', 'tagLoc02']);
});

test('nota igual importada nos dois lados não se repete, mesmo com anexos de id diferente; ligações apontam para a da nuvem', () => {
  const img = (id: string) => `<img src="/api/file?id=${id}" data-id="${id}">`;
  const local = [doc('file', 'fichLoc1', { name: 'f.jpg', size: 10, noteId: 'notaL001' }), note('notaL001', 'Foto', img('fichLoc1')), note('notaL002', 'Índice', '<a href="#/note/notaL001">ver</a>')];
  const cloud = [doc('file', 'fichNuv1', { name: 'f.jpg', size: 10, noteId: 'notaN001' }), note('notaN001', 'Foto', img('fichNuv1'))];
  const p = planMerge(local, cloud, {});
  assert.equal(p.same, 1);
  assert.equal(p.files.length, 0);
  assert.deepEqual(of(p.docs, 'note').map((n) => n.id), ['notaL002']);
  assert.match(of(p.docs, 'note')[0].data.content, /#\/note\/notaN001/);
});

test('uma imagem diferente com o mesmo texto não conta como nota igual', () => {
  const local = [doc('file', 'fichLoc1', { name: 'f.jpg', size: 11, noteId: 'notaL001' }), note('notaL001', 'Foto', '<img data-id="fichLoc1">')];
  const cloud = [doc('file', 'fichNuv1', { name: 'f.jpg', size: 10, noteId: 'notaN001' }), note('notaN001', 'Foto', '<img data-id="fichNuv1">')];
  assert.equal(of(planMerge(local, cloud, {}).docs, 'note').length, 1);
});

test('repetir não acrescenta nada, com ou sem registo do que foi enviado', () => {
  const local = [doc('notebook', 'nbLocal1', { name: 'X' }), note('notaL001', 'A', '<p>a</p>', { notebookId: 'nbLocal1' }), doc('task', 'tarefa01', { title: 'T', done: 0, noteId: 'notaL001' }), doc('version', 'versao01', { noteId: 'notaL001', content: 'v' }), doc('kv', 'settings', { value: { x: 1 } })];
  const p1 = planMerge(local, [], {});
  assert.deepEqual(p1.docs.map((d) => d.type).sort(), ['note', 'notebook', 'task', 'version']); // definições não vão
  const cloud = apply([], p1.docs);
  assert.equal(planMerge(local, cloud, {}).docs.length, 0);
  assert.equal(planMerge(local, cloud, p1.sent).docs.length, 0);
});

test('envio interrompido a meio: só vai o que falta', () => {
  const local = [note('notaL001', 'A', 'a'), note('notaL002', 'B', 'b')];
  const p = planMerge(local, apply([], planMerge(local, [], {}).docs.slice(0, 1)), {});
  assert.deepEqual(p.docs.map((d) => d.id), ['notaL002']);
});

test('depois de enviada: editada ou apagada na nuvem não gera cópia nem volta a aparecer', () => {
  const local = [doc('notebook', 'nbLocal1', { name: 'X' }), note('notaL001', 'A', 'a', { notebookId: 'nbLocal1' }), note('notaL002', 'B', 'b'), doc('file', 'fichLoc2', { name: 'g', size: 1, noteId: 'notaL002' })];
  const sent: Sent = planMerge(local, [], {}).sent;
  const cloud = [doc('notebook', 'nbLocal1', {}, 2000, true), note('notaL001', 'A', 'a editada', {}, 2000), doc('note', 'notaL002', {}, 2000, true)];
  const p = planMerge(local, cloud, sent);
  assert.equal(p.docs.length, 0);
  assert.equal(p.files.length, 0); // nem os anexos da nota apagada
});

test('alterada nos dois lados: fica a da nuvem e entra uma cópia com os seus próprios anexos', () => {
  const file = doc('file', 'fichLoc1', { name: 'f.jpg', size: 1, noteId: 'notaL001' });
  const v1 = [file, note('notaL001', 'A', '<img data-id="fichLoc1">')];
  const { docs, sent } = planMerge(v1, [], {});
  const cloud = apply([], docs).map((d) => (d.id === 'notaL001' ? note('notaL001', 'A', 'nuvem', {}, 3000) : d));
  const v2 = [file, note('notaL001', 'A', '<img data-id="fichLoc1"> local', {}, 2000)];
  const p = planMerge(v2, cloud, sent);
  const [n] = of(p.docs, 'note');
  assert.equal(n.data.title, 'A (deste computador)');
  assert.notEqual(n.id, 'notaL001');
  assert.equal(n.data.id, n.id);
  const copy = p.files.find((f) => f.to !== 'fichLoc1')!;
  assert.equal(copy.from, 'fichLoc1');
  assert.ok(n.data.content.includes(copy.to) && !n.data.content.includes('fichLoc1'));
  assert.equal(of(p.docs, 'file')[0].data.noteId, n.id);
  assert.equal(planMerge(v2, apply(cloud, p.docs), sent).docs.length, 0); // repetir não cria outra
});

test('nota encriptada passa intacta; vazios, apagados e o caderno inicial vazio não vão', () => {
  const locked = { salt: 's', iv: 'i', data: 'cifrado' };
  const local = [doc('notebook', 'nbLocal1', { name: 'Primeiro caderno' }), note('notaL001', 'Segredo', '', { locked }), doc('note', 'notaL002', {}, 1, true)];
  const p = planMerge(local, [], {});
  assert.equal(p.docs.length, 1);
  assert.deepEqual(p.docs[0].data.locked, locked);
  assert.equal(of(planMerge([note('notaL009', 'Segredo', '', { locked: { ...locked, data: 'outro' } })], [note('notaN001', 'Segredo', '', { locked })], {}).docs, 'note').length, 1);
});

test('nota nova num caderno que entretanto foi apagado na nuvem recria o caderno com outro id', () => {
  const nb = doc('notebook', 'nbLocal1', { name: 'X' });
  const { sent } = planMerge([nb], [], {});
  const p = planMerge([nb, note('notaL001', 'Nova', 'n', { notebookId: 'nbLocal1' })], [doc('notebook', 'nbLocal1', {}, 2, true)], sent);
  const [b] = of(p.docs, 'notebook');
  assert.notEqual(b.id, 'nbLocal1');
  assert.equal(of(p.docs, 'note')[0].data.notebookId, b.id);
});

test('bloco de rascunho entra como nota, uma só vez, e nada se estiver vazio ou igual', () => {
  const pad = (value: string) => doc('kv', 'scratchpad', { value });
  const p = planMerge([pad('ligar <Ana>\nleite')], [pad('outro')], {});
  assert.equal(p.docs.length, 1);
  assert.equal(p.docs[0].data.content, '<p>ligar &lt;Ana&gt;</p><p>leite</p>');
  assert.equal(planMerge([pad('ligar <Ana>\nleite')], [pad('outro'), ...p.docs], {}).docs.length, 0);
  assert.equal(planMerge([pad(' ')], [], {}).docs.length, 0);
  assert.equal(planMerge([pad('igual')], [pad('igual')], {}).docs.length, 0);
});

test('evento repetido: junta a série com as notas de cada dia e os dias alterados', () => {
  const rep = { freq: 'weekly', interval: 1 };
  const local = [
    doc('event', 'serie00001', { title: 'Reunião', start: 1, end: 2, repeat: rep, skip: ['2027-03-09'] }),
    doc('event', 'diaunico01', { title: 'Outra', start: 3, end: 4, seriesId: 'serie00001' }),
  ];
  const p = planMerge(local, [doc('event', 'serie00001', { title: 'Reunião', start: 1, end: 2, repeat: null })], {});
  const s = p.docs.find((d) => d.data.repeat)!;
  assert.ok(s && s.id !== 'serie00001');
  assert.equal(p.docs.find((d) => d.data.seriesId)!.data.seriesId, s.id);
  assert.equal(planMerge(local, local, {}).docs.length, 0);
});

test('etiquetas em ciclo não bloqueiam', () => {
  const p = planMerge([doc('tag', 'tagLoc01', { name: 'a', parentId: 'tagLoc02' }), doc('tag', 'tagLoc02', { name: 'b', parentId: 'tagLoc01' })], [], {});
  assert.equal(p.docs.length, 2);
});

/** Instalação de mentira, em memória. `fail` permite simular falhas em cada pedido. */
function fake(docs: Doc[], files: Record<string, string> = {}, fail: (path: string, n: number) => number | 'rede' | 0 = () => 0) {
  const st = { docs: [...docs], files: { ...files }, n: 0 };
  const api: Api = async (path, init) => {
    const f = fail(path, ++st.n);
    if (f === 'rede') throw new TypeError('fetch failed');
    if (f) return new Response('{}', { status: f });
    if (path.startsWith('/api/sync') && init?.method === 'POST') { const d = JSON.parse(String(init.body)).docs; st.docs = apply(st.docs, d); return Response.json({ rejected: [] }); }
    if (path.startsWith('/api/sync')) return Response.json({ docs: st.docs, rev: 1, more: false });
    if (path.includes('check=')) return Response.json({ missing: path.split('check=')[1].split(',').filter((i) => !(i in st.files)) });
    if (path === '/api/blob-upload') return Response.json({ mode: 'fs' });
    const id = path.split('id=')[1];
    if (init?.method === 'PUT') { st.files[id] = Buffer.from(init.body as ArrayBuffer).toString(); return Response.json({ ok: true }); }
    return id in st.files ? new Response(st.files[id]) : new Response('{}', { status: 404 });
  };
  return { st, api };
}
const big = (i: number) => note(`notaG${String(i).padStart(3, '0')}`, `N${i}`, 'x'.repeat(1_000_000));
const pic = (id: string, noteId: string) => doc('file', id, { name: id + '.png', size: 3, mime: 'image/png', noteId });

test('ligação cai a meio: dá erro e, ao repetir, fica completo e sem repetidos', async () => {
  const mine = [pic('fichA001', 'notaG001'), ...[1, 2, 3, 4, 5, 6].map(big)];
  let down = true, posts = 0;
  const cloud = fake([], {}, (p) => (down && p === '/api/sync' && ++posts > 1 ? 'rede' : 0));
  const local = fake(mine, { fichA001: 'abc' });
  await assert.rejects(runMerge(local.api, cloud.api, {}));
  const partial = cloud.st.docs.length;
  assert.ok(partial > 0 && partial < 7, String(partial));
  down = false;
  const r = await runMerge(local.api, cloud.api, {});
  assert.deepEqual(cloud.st.docs.map((d) => d.id).sort(), mine.map((d) => d.id).sort());
  assert.equal(cloud.st.files.fichA001, 'abc');
  assert.equal(r.added + r.same, 6);
  assert.deepEqual(local.st.docs, mine); // nada muda neste computador
});

test('anexo em falta ou nota grande demais são indicados e não param o resto', async () => {
  const cloud = fake([], {}, (p, n) => 0);
  const refuse: Api = (p, i) => (i?.method === 'POST' && String(i.body).includes('GRANDE') ? Promise.resolve(new Response('', { status: 413 })) : cloud.api(p, i));
  const huge = note('notaH001', 'Enorme', 'GRANDE' + 'x'.repeat(3_000_000));
  const r = await runMerge(fake([pic('fichA001', 'notaL001'), note('notaL001', 'A', 'a'), huge, note('notaL002', 'B', 'b')]).api, refuse, {});
  assert.equal(r.problems.length, 2);
  assert.equal(r.added, 2);
  assert.ok(!('notaH001' in r.sent) && 'notaL002' in r.sent); // a que falhou volta a ser tentada
});

test('sessão terminada dá uma mensagem clara', async () => {
  await assert.rejects(runMerge(fake([]).api, fake([], {}, () => 401).api, {}), /sessão terminou/);
});
