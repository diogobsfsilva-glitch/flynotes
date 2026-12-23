// Peças comuns das etiquetas: chip com cor, escolha de cor, menu de ações e escolha de notas.
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { editedOf, type Tag } from '../lib/db';
import { useActiveNotes } from '../hooks';
import { deleteTag, toggleShortcut } from '../lib/store';
import { TAG_COLORS, tagColor, setTagColor, nestTags, mergeTags, renameTag, tagTree } from '../lib/tags';
import { Icon, Modal, askText, chooseDialog, confirmDialog, showModal, toast, type MenuItem } from '../ui';
import { norm, relDate } from '../lib/util';

/** Estilo com a cor da etiqueta (variável CSS --tc). */
export function tagStyle(tag?: { color?: string | null }): CSSProperties | undefined {
  const c = tagColor(tag?.color);
  return c ? ({ '--tc': c.css } as CSSProperties) : undefined;
}
export const tagClass = (tag: { color?: string | null } | undefined, base = 'chip') => base + (tagColor(tag?.color) ? ' tinted' : '');

export function TagDot({ tag, size = 10 }: { tag?: { color?: string | null }; size?: number }) {
  return <span className={'tag-dot' + (tagColor(tag?.color) ? '' : ' none')} style={{ ...tagStyle(tag), width: size, height: size }} aria-hidden="true" />;
}

/** Devolve o id da cor, null para «sem cor» ou undefined se for cancelado. */
export function pickTagColor(title: string, current?: string | null): Promise<string | null | undefined> {
  return showModal<string | null | undefined>((done) => (
    <Modal title={title} onClose={() => done(undefined)} footer={<button className="btn" onClick={() => done(null)}>Sem cor</button>}>
      <div className="color-grid">
        {TAG_COLORS.map((c) => (
          <button key={c.id} className={'color-cell' + (c.id === current ? ' on' : '')} style={{ background: c.css }} title={c.label} aria-label={c.label} aria-pressed={c.id === current} onClick={() => done(c.id)}>
            {c.id === current && <Icon name="check" size={14} />}
          </button>
        ))}
      </div>
    </Modal>
  ));
}

export async function recolor(ids: string[], title: string, current?: string | null) {
  const c = await pickTagColor(title, current);
  if (c !== undefined) await setTagColor(ids, c);
}

/** Pergunta a etiqueta «mãe» e move para lá as indicadas. */
export async function nestDialog(ids: string[], tags: Tag[]) {
  const tree = tagTree(tags);
  const banned = new Set(ids.flatMap((id) => [...tree.within(id)]));
  const path = (t: Tag) => tree.ancestors(t.id).map((a) => a.name).join(' › ');
  const v = await chooseDialog(ids.length === 1 ? 'Mover para dentro de' : `Mover ${ids.length} etiquetas para dentro de`, [
    { value: '__root', label: 'Nenhuma (nível superior)', icon: '⬆️' },
    ...tags.filter((t) => !banned.has(t.id)).map((t) => ({ value: t.id, label: t.name, hint: path(t) || undefined, icon: '🏷️' })),
  ]);
  if (v) await nestWithToast(ids, v === '__root' ? null : v);
}
export async function nestWithToast(ids: string[], parentId: string | null) {
  const { moved, skipped } = await nestTags(ids, parentId);
  if (skipped) toast('Uma etiqueta não pode ficar dentro de si própria');
  else if (moved) toast(moved === 1 ? 'Etiqueta movida' : `${moved} etiquetas movidas`);
}

export async function renameDialog(tag: Tag) {
  const n = await askText('Mudar o nome da etiqueta', { initial: tag.name, ok: 'Guardar' });
  if (n === null || !n.trim() || n.trim() === tag.name) return;
  if (!(await renameTag(tag.id, n))) toast(`Já existe a etiqueta “${n.trim()}”. Para ficar só com uma, use “Juntar com outra etiqueta…”.`, undefined, 6000);
}

/** Ações de uma etiqueta, iguais na vista de etiquetas e dentro das notas. */
export function tagMenuItems(tag: Tag, tags: Tag[]): MenuItem[] {
  return [
    { label: 'Mudar a cor…', icon: 'palette', onClick: () => recolor([tag.id], `Cor de “${tag.name}”`, tag.color) },
    { label: 'Mudar o nome…', icon: 'edit', onClick: () => renameDialog(tag) },
    { label: 'Mover para dentro de…', icon: 'move', onClick: () => nestDialog([tag.id], tags) },
    { label: 'Juntar com outra etiqueta…', icon: 'copy', onClick: async () => {
      const v = await chooseDialog(`Juntar “${tag.name}” com`, tags.filter((t) => t.id !== tag.id).map((t) => ({ value: t.id, label: t.name, icon: '🏷️' })));
      if (v) { await mergeTags([tag.id], v); toast('Etiquetas juntas'); }
    } },
    { label: 'Adicionar ou remover dos atalhos', icon: 'star', onClick: async () => toast((await toggleShortcut('tag', tag.id)) ? 'Adicionada aos atalhos' : 'Removida dos atalhos') },
  ];
}
export async function deleteTagsDialog(list: Tag[]): Promise<boolean> {
  const what = list.length === 1 ? `a etiqueta “${list[0].name}”` : `${list.length} etiquetas`;
  if (!(await confirmDialog(`Eliminar ${what}? As notas não são apagadas.`, { danger: true, ok: 'Eliminar' }))) return false;
  for (const t of list) await deleteTag(t.id);
  return true;
}

/** Escolher várias notas (para lhes pôr etiquetas). */
export function pickNotes(title: string): Promise<string[] | null> {
  return showModal<string[] | null>((done) => <NotesPicker title={title} done={done} />);
}
function NotesPicker({ title, done }: { title: string; done: (v: string[] | null) => void }) {
  const notes = useActiveNotes();
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const list = useMemo(() => notes.filter((n) => norm(n.title || 'sem título').includes(norm(q))).sort((a, b) => editedOf(b) - editedOf(a)).slice(0, 80), [notes, q]);
  const toggle = (id: string) => { const s = new Set(sel); s.has(id) ? s.delete(id) : s.add(id); setSel(s); };
  return (
    <Modal title={title} onClose={() => done(null)} footer={<>
      <button className="btn" onClick={() => done(null)}>Cancelar</button>
      <button className="btn primary" disabled={!sel.size} onClick={() => done([...sel])}>{sel.size === 1 ? 'Etiquetar 1 nota' : `Etiquetar ${sel.size} notas`}</button></>}>
      <input className="input" autoFocus placeholder="Procurar nota pelo título…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="pick-list">
        {list.map((n) => (
          <label key={n.id} className="pick-item">
            <input type="checkbox" checked={sel.has(n.id)} onChange={() => toggle(n.id)} />
            <span className="truncate">{n.title || 'Sem título'}</span>
            <small className="ml-auto muted">{relDate(editedOf(n))}</small>
          </label>
        ))}
        {!list.length && <p className="muted pad">Nenhuma nota encontrada.</p>}
      </div>
    </Modal>
  );
}

export function TagChip({ tag, children, href }: { tag: Tag; children?: ReactNode; href?: string }) {
  const body = <>{tag.name}{children}</>;
  return href ? <a href={href} className={tagClass(tag)} style={tagStyle(tag)}>{body}</a> : <span className={tagClass(tag)} style={tagStyle(tag)}>{body}</span>;
}

