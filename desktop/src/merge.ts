// Junta as notas deste computador às da FlyNotes na nuvem.
// Regra principal: só acrescenta. Nunca escreve por cima nem apaga o que está na nuvem.
import { createHash } from 'node:crypto';

export interface Doc { id: string; type: string; data: any; updatedAt: number; deleted?: boolean }
/** O que já foi tratado: id local -> versão local enviada e id correspondente na nuvem. */
export type Sent = Record<string, { v: number; to: string }>;
export interface FileCopy { from: string; to: string; name: string; mime: string }
export interface Plan { docs: Doc[]; files: FileCopy[]; sent: Sent; added: number; same: number }

const key = (s: unknown) => String(s || '').trim().toLowerCase();
/** Id novo mas sempre igual para a mesma versão: repetir a junção não cria outra cópia. */
const newId = (id: string, v: number) => createHash('sha256').update(`${id}:${v}`).digest('hex').slice(0, 20);
const FILE_REF = /(data-id="|\/api\/file\?id=)([A-Za-z0-9_-]{6,64})/g;
const NOTE_REF = /(#\/note\/)([A-Za-z0-9_-]{6,64})/g;
const COPY = ' (deste computador)';

/** O bloco de rascunho é um só por instalação: o deste computador entra na nuvem como uma nota. */
export function scratchNote(docs: Doc[]): Doc | null {
  const d = docs.find((x) => x.id === 'scratchpad' && x.type === 'kv' && !x.deleted);
  const text = String(d?.data.value || '').trim();
  if (!d || !text) return null;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const id = newId('scratchpad:' + text, 0);
  const t = d.updatedAt;
  return { id, type: 'note', updatedAt: t, data: {
    id, title: 'Bloco de rascunho' + COPY, content: text.split('\n').map((l) => `<p>${esc(l)}</p>`).join(''), text,
    notebookId: '', tagIds: [], trashed: 0, createdAt: t, editedAt: t,
  } };
}

export function planMerge(local: Doc[], cloud: Doc[], sent: Sent): Plan {
  const scratch = scratchNote(local);
  const sameScratch = scratch && scratchNote(cloud)?.id === scratch.id;
  const mine = [...local.filter((d) => !d.deleted), ...(scratch && !sameScratch ? [scratch] : [])];
  const localById = new Map(mine.map((d) => [d.id, d]));
  const cloudById = new Map(cloud.map((d) => [d.id, d]));
  const alive = (id: string) => { const c = cloudById.get(id); return !!c && !c.deleted; };
  const ofType = (docs: Doc[], type: string) => docs.filter((d) => d.type === type && !d.deleted);
  const out: Doc[] = [];
  const next: Sent = { ...sent };
  const done = (d: Doc, to: string) => { next[d.id] = { v: d.updatedAt, to }; return to; };
  let added = 0, same = 0;

  // ---------- Cadernos e etiquetas: unidos pelo nome ----------
  const containers = (type: 'notebook' | 'tag') => {
    const byName = new Map(ofType(cloud, type).map((d) => [key(d.data.name), d.id]));
    const resolved = new Map<string, string>();
    const resolve = (id: string | null | undefined): string => {
      if (!id) return '';
      const known = resolved.get(id);
      if (known !== undefined) return known;
      const before = sent[id]?.to;
      const d = localById.get(id);
      const existing = before && alive(before) ? before : alive(id) ? id : d ? byName.get(key(d.data.name)) : undefined;
      if (existing) { resolved.set(id, existing); if (d) done(d, existing); return existing; }
      if (!d || d.type !== type) { resolved.set(id, ''); return ''; }
      let to = id;
      while (cloudById.has(to)) to = newId(to, d.updatedAt); // foi apagado na nuvem: precisa de outro id
      resolved.set(id, to); // antes de tratar o pai, para um ciclo não ficar às voltas
      byName.set(key(d.data.name), to);
      const data = { ...d.data, id: to };
      if (type === 'tag') data.parentId = resolve(d.data.parentId) || null;
      out.push({ ...d, id: to, data });
      return done(d, to);
    };
    for (const d of ofType(mine, type)) {
      if (sent[d.id]) continue; // já enviado antes: só volta a ser criado se uma nota nova precisar dele
      if (type === 'notebook' && d.data.name === 'Primeiro caderno' && !mine.some((n) => n.type === 'note' && n.data.notebookId === d.id)) continue;
      resolve(d.id);
    }
    return resolve;
  };
  const notebook = containers('notebook');
  const tag = containers('tag');

  // ---------- Decisão comum: já lá está, ou acrescenta-se com que id? ----------
  const decide = (d: Doc, sig: (d: Doc) => string, bySig: Map<string, string>): { to: string; push: boolean; copy: boolean } => {
    const before = sent[d.id];
    if (before && before.v === d.updatedAt && cloudById.has(before.to)) return { to: before.to, push: false, copy: false };
    const c = cloudById.get(d.id);
    const s = sig(d);
    if (c && !c.deleted && sig(c) === s) return { to: d.id, push: false, copy: false };
    const equal = bySig.get(s);
    if (equal) return { to: equal, push: false, copy: false };
    const to = c ? newId(d.id, d.updatedAt) : d.id;
    return { to, push: !cloudById.has(to), copy: !!c && !c.deleted };
  };

  // ---------- Notas ----------
  const filesOf = new Map([...ofType(cloud, 'file'), ...ofType(mine, 'file')].map((f) => [f.id, `${f.data.name}:${f.data.size}`]));
  const noteSig = (d: Doc) => JSON.stringify([
    d.data.title || '',
    String(d.data.content || '').replace(FILE_REF, (_, a, id) => a + (filesOf.get(id) || id)).replace(NOTE_REF, '$1'),
    d.data.locked?.data || '',
  ]);
  const cloudNotes = new Map(ofType(cloud, 'note').filter((n) => !n.data.trashed).map((n) => [noteSig(n), n.id]));
  const notes = ofType(mine, 'note').map((d) => ({ d, ...decide(d, noteSig, cloudNotes) }));
  const noteTo = new Map(notes.map((n) => [n.d.id, n.to]));

  // ---------- Anexos ----------
  const files: FileCopy[] = [];
  const fileTo = new Map<string, string>(); // só nas cópias: cada cópia fica com os seus próprios ficheiros
  const byNote = new Map(notes.map((n) => [n.d.id, n]));
  for (const f of ofType(mine, 'file')) {
    const owner = byNote.get(f.data.noteId);
    if (owner && !owner.push && owner.to !== f.data.noteId) { done(f, f.id); continue; } // a nota igual da nuvem tem o seu
    if (owner && !owner.push && !alive(owner.to)) continue; // a nota foi apagada na nuvem depois de enviada
    const isCopy = !!owner && owner.push && owner.to !== owner.d.id && !owner.d.data.locked;
    const to = isCopy ? newId(f.id, owner!.d.updatedAt) : f.id;
    if (isCopy) fileTo.set(f.id, to);
    if (cloudById.get(to)?.deleted) continue; // apagado na nuvem
    files.push({ from: f.id, to, name: f.data.name || 'anexo', mime: f.data.mime || 'application/octet-stream' });
    if (!cloudById.has(to)) out.push({ ...f, id: to, data: { ...f.data, id: to, noteId: owner ? owner.to : f.data.noteId || null, uploaded: 1 } });
    done(f, to);
  }

  for (const { d, to, push, copy } of notes) {
    done(d, to);
    if (!push) { same++; continue; }
    added++;
    const own = to !== d.id;
    const content = String(d.data.content || '')
      .replace(FILE_REF, (all, a, id) => (own && localById.get(id)?.data.noteId === d.id && fileTo.has(id) ? a + fileTo.get(id) : all))
      .replace(NOTE_REF, (_, a, id) => a + (noteTo.get(id) || id));
    out.push({ ...d, id: to, data: {
      ...d.data, id: to, content, title: (d.data.title || '') + (copy ? COPY : ''),
      notebookId: notebook(d.data.notebookId),
      tagIds: [...new Set((d.data.tagIds || []).map(tag).filter(Boolean))],
    } });
  }

  // ---------- Histórico das notas novas ----------
  for (const v of ofType(mine, 'version')) {
    const n = byNote.get(v.data.noteId);
    if (n?.push && n.to === n.d.id && !cloudById.has(v.id)) out.push(v);
  }

  // ---------- Tarefas, eventos, modelos e pesquisas guardadas ----------
  const simple: Record<string, { name: string; sig: string[] }> = {
    task: { name: 'title', sig: ['title', 'done', 'due', 'description'] },
    event: { name: 'title', sig: ['title', 'start', 'end', 'description', 'repeat', 'skip'] },
    template: { name: 'name', sig: ['name', 'title', 'content'] },
    search: { name: 'name', sig: ['name', 'query'] },
  };
  const eventTo = new Map<string, string>();
  for (const [type, { name, sig }] of Object.entries(simple)) {
    const s = (d: Doc) => JSON.stringify(sig.map((k) => d.data[k] || ''));
    const bySig = new Map(ofType(cloud, type).map((d) => [s(d), d.id]));
    for (const d of ofType(mine, type)) {
      const { to, push, copy } = decide(d, s, bySig);
      done(d, to);
      if (!push) continue;
      const data = { ...d.data, id: to, [name]: (d.data[name] || '') + (copy ? COPY : '') };
      if (data.noteId) data.noteId = noteTo.get(data.noteId) || data.noteId;
      // Notas de cada dia de um evento repetido
      if (data.notes) data.notes = Object.fromEntries(Object.entries(data.notes).map(([day, n]) => [day, noteTo.get(n as string) || n]));
      eventTo.set(d.id, to);
      out.push({ ...d, id: to, data });
    }
  }
  // Os dias que saíram de uma série continuam ligados a ela
  for (const d of out) if (d.type === 'event' && d.data.seriesId) d.data.seriesId = eventTo.get(d.data.seriesId) || d.data.seriesId;
  return { docs: out, files, sent: next, added, same };
}

// ---------- Execução ----------
/** Pedido a uma das duas instalações, já com a sessão iniciada. */
export type Api = (path: string, init?: RequestInit) => Promise<Response>;
export interface MergeResult { added: number; same: number; problems: string[]; sent: Sent }
export type Progress = (text: string) => void;

const DIRECT_LIMIT = 4 * 1024 * 1024; // acima disto a Vercel não aceita o ficheiro diretamente
const MAX_BATCH_BYTES = 2_500_000;

/** Repete quando a falha pode ser passageira (rede ou servidor); os outros erros são devolvidos. */
async function call(api: Api, path: string, init?: RequestInit): Promise<Response> {
  for (let i = 0; ; i++) {
    try {
      const r = await api(path, { ...init, signal: AbortSignal.timeout(120000) });
      if (r.status < 500 || i >= 2) return r;
    } catch (e) { if (i >= 2) throw e; }
    await new Promise((r) => setTimeout(r, 800 * (i + 1)));
  }
}
async function ok(r: Response, what: string): Promise<any> {
  if (!r.ok) throw new Error(r.status === 401 ? 'A sessão terminou. Volte a ligar.' : `${what} (${r.status})`);
  return r.json();
}

export async function fetchAll(api: Api): Promise<Doc[]> {
  const docs: Doc[] = [];
  for (let since = 0; ;) {
    const res = await ok(await call(api, '/api/sync?since=' + since), 'Não foi possível ler as notas');
    docs.push(...(res.docs || []));
    if (!res.more || res.rev <= since) return docs;
    since = res.rev;
  }
}

const postJson = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function runMerge(local: Api, cloud: Api, sent: Sent, progress: Progress = () => {}): Promise<MergeResult> {
  progress('A ler as notas…');
  const [mine, theirs] = await Promise.all([fetchAll(local), fetchAll(cloud)]);
  const plan = planMerge(mine, theirs, sent);
  const problems: string[] = [];

  // 1. Anexos primeiro: quando as notas aparecerem nos outros dispositivos, as imagens já lá estão
  const missing = new Set<string>();
  for (let i = 0; i < plan.files.length; i += 100) {
    const ids = plan.files.slice(i, i + 100).map((f) => f.to);
    const r = await ok(await call(cloud, '/api/file?check=' + ids.join(',')), 'Não foi possível verificar os anexos');
    for (const id of [...(r.missing || []), ...(r.unknown || [])]) missing.add(id);
  }
  const todo = plan.files.filter((f) => missing.has(f.to));
  const mode = todo.length ? (await ok(await call(cloud, '/api/blob-upload'), 'Armazenamento indisponível')).mode : 'fs';
  let n = 0;
  const send = async (f: FileCopy) => {
    const r = await call(local, '/api/file?id=' + f.from);
    if (!r.ok) { problems.push(`${f.name}: já faltava neste computador`); return; }
    const body = await r.arrayBuffer();
    const type = f.mime;
    let res: Response;
    if (body.byteLength <= DIRECT_LIMIT || mode === 'fs') res = await call(cloud, '/api/file?id=' + f.to, { method: 'PUT', headers: { 'content-type': type }, body });
    else if (mode === 'r2') {
      const { url } = await ok(await call(cloud, '/api/blob-upload', postJson({ action: 'presign', id: f.to, type })), 'Sem autorização para enviar o anexo');
      res = await call((u, init) => fetch(u, init), url, { method: 'PUT', headers: { 'content-type': type }, body });
    } else { problems.push(`${f.name}: tem mais de 4 MB`); return; }
    if (res.status === 401) await ok(res, '');
    if (!res.ok) problems.push(`${f.name}: recusado pela nuvem (${res.status})`);
    progress(`A enviar anexos… ${++n} de ${todo.length}`);
  };
  const queue = [...todo];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let f = queue.shift(); f; f = queue.shift()) await send(f).catch((e) => { queue.length = 0; throw e; }); }));

  // 2. Documentos, em lotes
  const failed = new Set<string>();
  let batch: Doc[] = [], bytes = 0, count = 0;
  const flush = async () => {
    if (!batch.length) return;
    const docs = batch; batch = []; bytes = 0;
    const r = await call(cloud, '/api/sync', postJson({ docs }));
    if (r.status === 413 && docs.length === 1) {
      failed.add(docs[0].id);
      problems.push(`${docs[0].data.title || 'Sem título'}: demasiado grande para a nuvem`);
    } else await ok(r, 'A nuvem recusou as notas');
    count += docs.length;
    progress(`A enviar notas… ${count} de ${plan.docs.length}`);
  };
  for (const d of plan.docs) {
    const size = Buffer.byteLength(JSON.stringify(d));
    if (bytes + size > MAX_BATCH_BYTES) await flush();
    batch.push(d);
    bytes += size;
  }
  await flush();
  for (const [id, s] of Object.entries(plan.sent)) if (failed.has(s.to)) delete plan.sent[id];
  return { added: plan.added - failed.size, same: plan.same, problems, sent: plan.sent };
}
