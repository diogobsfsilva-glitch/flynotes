// Nota diária: uma nota por dia, com a data no título. O identificador vem da data, para nunca haver duas do mesmo dia.
import { db, getMeta, type Note } from './db';
import { createNote, getSettings, restoreNote, alive } from './store';
import { syncNow } from './sync';
import { BUILTIN_TEMPLATES } from './templates';

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dailyId = (d = new Date()) => 'diaria-' + iso(d);
export function dailyTitle(d = new Date()) {
  const s = d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return s[0].toUpperCase() + s.slice(1);
}

async function templateContent(id?: string): Promise<string> {
  if (!id) return '';
  if (id.startsWith('m:')) { const t = await db.templates.get(id.slice(2)); return t && !t.deleted ? t.content : ''; }
  return BUILTIN_TEMPLATES.find((t) => t.id === id)?.content() || '';
}
async function create(): Promise<Note> {
  const { dailyNote } = await getSettings();
  const books = alive(await db.notebooks.toArray());
  const old: any = await db.notes.get(dailyId());
  return createNote({
    id: dailyId(),
    title: dailyTitle(),
    content: await templateContent(dailyNote?.template),
    notebookId: books.some((b) => b.id === dailyNote?.notebookId) ? dailyNote!.notebookId : undefined,
    ...(old?.syncedAt ? { syncedAt: old.syncedAt, updatedAt: old.updatedAt } : {}),
  } as Partial<Note>);
}

/** Abre a nota de hoje; cria-a (ou tira-a do lixo) se for preciso. */
export async function todayNote(): Promise<string> {
  const cur = await db.notes.get(dailyId());
  if (!cur || cur.deleted) await create();
  else if (cur.trashed) await restoreNote(cur.id);
  return dailyId();
}

let busy = false;
/** Cria a nota do dia, se estiver ligada nas Definições. Devolve-a só quando acabou de a criar. */
export async function autoDaily(): Promise<Note | null> {
  if (busy || !(await getSettings()).dailyNote?.on || (await db.notes.get(dailyId()))) return null; // apagada pela pessoa: não volta
  busy = true;
  try {
    // Recebe primeiro o que há no servidor: outro dispositivo pode já a ter criado
    const t0 = Date.now();
    await syncNow();
    if ((await getMeta<number>('lastSyncAt', 0)) < t0 || (await db.notes.get(dailyId()))) return null;
    return await create();
  } finally { busy = false; }
}
