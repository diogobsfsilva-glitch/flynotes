// Etiquetas: cores, hierarquia e operações em lote.
import { db, type Note, type Tag } from './db';
import { alive, deleteTag, patch, put } from './store';

// ---------- Cores: 12 tons × 4 intensidades = 48 ----------
const HUES: [string, string, number, number][] = [
  // chave, nome, matiz, saturação relativa
  ['vermelho', 'Vermelho', 0, 1], ['laranja', 'Laranja', 24, 1], ['ambar', 'Âmbar', 42, 1], ['lima', 'Lima', 78, 0.9],
  ['verde', 'Verde', 140, 0.85], ['turquesa', 'Turquesa', 174, 0.9], ['ceu', 'Céu', 198, 1], ['azul', 'Azul', 220, 1],
  ['violeta', 'Violeta', 255, 1], ['magenta', 'Magenta', 292, 0.85], ['rosa', 'Rosa', 332, 1], ['cinzento', 'Cinzento', 220, 0.12],
];
const TONES: [string, string, number, number][] = [['1', 'claro', 80, 74], ['2', 'vivo', 80, 57], ['3', 'forte', 72, 43], ['4', 'escuro', 55, 30]];

export interface TagColor { id: string; label: string; css: string; order: number }
export const TAG_COLORS: TagColor[] = TONES.flatMap(([tk, tn, s, l], ti) =>
  HUES.map(([hk, hn, h, k], hi) => ({ id: `${hk}-${tk}`, label: `${hn} ${tn}`, css: `hsl(${h} ${Math.round(s * k)}% ${l}%)`, order: hi * 10 + ti })));
const byId = new Map(TAG_COLORS.map((c) => [c.id, c]));
export const tagColor = (id?: string | null): TagColor | undefined => (id ? byId.get(id) : undefined);

// ---------- Hierarquia ----------
export interface TagTree {
  roots: Tag[];
  byId: Map<string, Tag>;
  kids: (id: string) => Tag[];
  parent: (id: string) => Tag | undefined;
  /** Da etiqueta de topo até à mãe direta. */
  ancestors: (id: string) => Tag[];
  /** A própria etiqueta e todas as que estão dentro dela. */
  within: (id: string) => Set<string>;
}

export function tagTree(tags: Tag[]): TagTree {
  const byId = new Map(tags.map((t) => [t.id, t]));
  const parentOf = new Map<string, string>();
  for (const t of tags) {
    if (!t.parentId || !byId.has(t.parentId)) continue;
    // Dois dispositivos offline podem criar um círculo (A dentro de B e B dentro de A): nesse caso ficam ambas no topo
    const seen = new Set<string>();
    let cur: string | null | undefined = t.parentId;
    while (cur && cur !== t.id && !seen.has(cur)) { seen.add(cur); cur = byId.get(cur)?.parentId; }
    if (cur !== t.id) parentOf.set(t.id, t.parentId);
  }
  const children = new Map<string, Tag[]>();
  for (const t of tags) {
    const p = parentOf.get(t.id);
    if (p) (children.get(p) || children.set(p, []).get(p)!).push(t);
  }
  const kids = (id: string) => children.get(id) || [];
  const parent = (id: string) => byId.get(parentOf.get(id) || '');
  return {
    roots: tags.filter((t) => !parentOf.has(t.id)),
    byId, kids, parent,
    ancestors: (id) => { const out: Tag[] = []; const seen = new Set<string>(); for (let p = parent(id); p && !seen.has(p.id); p = parent(p.id)) { seen.add(p.id); out.unshift(p); } return out; },
    within: (id) => {
      const out = new Set([id]);
      const stack = [id];
      while (stack.length) for (const k of kids(stack.pop()!)) if (!out.has(k.id)) { out.add(k.id); stack.push(k.id); }
      return out;
    },
  };
}

export type TagMatch = 'all' | 'any';
/** Notas com todas (ou qualquer uma) das etiquetas; uma etiqueta «mãe» inclui as notas das «filhas». */
export function notesWithTags(notes: Note[], tree: TagTree, ids: string[], match: TagMatch): Note[] {
  const sets = ids.map((id) => tree.within(id));
  if (!sets.length) return [];
  return notes.filter((n) => (match === 'all' ? sets.every((s) => n.tagIds.some((t) => s.has(t))) : sets.some((s) => n.tagIds.some((t) => s.has(t)))));
}

export interface TagStat { count: number; used: number }
/** Número de notas (incluindo as das filhas, sem repetir) e última vez que a etiqueta foi mexida ou usada. */
export function tagStats(tags: Tag[], notes: Note[], tree: TagTree): Map<string, TagStat> {
  const out = new Map<string, TagStat>(tags.map((t) => [t.id, { count: 0, used: 0 }]));
  const up = new Map(tags.map((t) => [t.id, [t.id, ...tree.ancestors(t.id).map((a) => a.id)]]));
  for (const n of notes) {
    const hit = new Set(n.tagIds.flatMap((id) => up.get(id) || []));
    for (const id of hit) { const s = out.get(id)!; s.count++; s.used = Math.max(s.used, n.updatedAt); }
  }
  return out;
}

/** Etiquetas por ordem de utilização direta (mais usadas primeiro). */
export function byUsage(tags: Tag[], notes: Note[]): Tag[] {
  const c = new Map<string, number>();
  for (const n of notes) for (const t of n.tagIds) c.set(t, (c.get(t) || 0) + 1);
  return [...tags].sort((a, b) => (c.get(b.id) || 0) - (c.get(a.id) || 0) || a.name.localeCompare(b.name, 'pt'));
}

// ---------- Operações ----------
export async function addTagsToNotes(noteIds: string[], tagIds: string[]): Promise<number> {
  let changed = 0;
  for (const id of noteIds) {
    const n = await db.notes.get(id);
    if (!n || n.deleted) continue;
    const add = tagIds.filter((t) => !n.tagIds.includes(t));
    if (!add.length) continue;
    await put('notes', { ...n, tagIds: [...n.tagIds, ...add] });
    changed++;
  }
  return changed;
}
export async function removeTagFromNote(noteId: string, tagId: string) {
  const n = await db.notes.get(noteId);
  if (n) await put('notes', { ...n, tagIds: n.tagIds.filter((x) => x !== tagId) });
}
export async function setTagColor(ids: string[], color: string | null) {
  for (const id of ids) await patch<Tag>('tags', id, { color });
}

/** Põe etiquetas dentro de outra (ou no topo, com null). Ignora as que criariam um círculo. */
export async function nestTags(ids: string[], parentId: string | null): Promise<{ moved: number; skipped: number }> {
  const tree = tagTree(alive(await db.tags.toArray()));
  const set = new Set(ids);
  let moved = 0, skipped = 0;
  for (const id of ids) {
    if (!tree.byId.has(id)) continue;
    // Se a mãe também está selecionada, a filha acompanha-a em vez de sair de lá
    if (tree.ancestors(id).some((a) => set.has(a.id))) continue;
    if (parentId && tree.within(id).has(parentId)) { skipped++; continue; }
    if ((tree.parent(id)?.id || null) === parentId) continue;
    await patch<Tag>('tags', id, { parentId });
    moved++;
  }
  return { moved, skipped };
}

/** Junta etiquetas numa só: as notas (também as do lixo) e as etiquetas filhas passam para a que fica. */
export async function mergeTags(sourceIds: string[], targetId: string) {
  for (const src of sourceIds.filter((id) => id !== targetId)) {
    for (const n of alive(await db.notes.where('tagIds').equals(src).toArray())) {
      await put('notes', { ...n, tagIds: [...new Set(n.tagIds.map((x) => (x === src ? targetId : x)))] });
    }
    const tree = tagTree(alive(await db.tags.toArray()));
    const above = new Set(tree.ancestors(targetId).map((a) => a.id));
    for (const k of tree.kids(src)) {
      if (k.id === targetId || above.has(k.id)) await patch<Tag>('tags', k.id, { parentId: tree.parent(src)?.id || null });
      else await patch<Tag>('tags', k.id, { parentId: targetId });
    }
    await deleteTag(src);
  }
}

export async function renameTag(id: string, name: string): Promise<boolean> {
  const clean = name.trim();
  if (!clean) return false;
  const same = alive(await db.tags.toArray()).find((t) => t.id !== id && t.name.toLowerCase() === clean.toLowerCase());
  if (same) return false;
  await patch<Tag>('tags', id, { name: clean });
  return true;
}
