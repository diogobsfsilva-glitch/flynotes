// Vista de etiquetas: tabela ou grupos, cores, filtros, seleção múltipla, arrastar e painel com as notas.
import { useMemo, useState } from 'react';
import { useActiveNotes, useLocalPref, useTags } from '../hooks';
import { editedOf, type Tag } from '../lib/db';
import { getOrCreateTag } from '../lib/store';
import { TAG_COLORS, addTagsToNotes, mergeTags, notesWithTags, setTagColor, tagColor, tagStats, tagTree, type TagMatch } from '../lib/tags';
import { href } from '../lib/router';
import { flatText } from '../lib/search';
import { norm, relDate } from '../lib/util';
import { Icon, Menu, askText, chooseDialog, toast, useMedia } from '../ui';
import { TagDot, tagClass, tagStyle, tagMenuItems, deleteTagsDialog, nestDialog, nestWithToast, pickNotes, recolor } from './tagUi';

const TAGS_TYPE = 'text/flynotes-tags';
type SortKey = 'name' | 'color' | 'count' | 'used';
type Cols = { color: boolean; count: boolean; used: boolean; parent: boolean };
const DAY = 86400000;

export function TagsView() {
  const tags = useTags();
  const notes = useActiveNotes();
  const isMobile = useMedia('(max-width: 820px)');
  const [view, setView] = useLocalPref<'table' | 'groups'>('tagsView', 'table');
  const [groupBy, setGroupBy] = useLocalPref<'parent' | 'color'>('tagsGroupBy', 'parent');
  const [cols, setCols] = useLocalPref<Cols>('tagsCols', { color: true, count: true, used: true, parent: false });
  const [sort, setSort] = useLocalPref<{ key: SortKey; asc: boolean }>('tagsSort', { key: 'name', asc: true });
  const [match, setMatch] = useLocalPref<TagMatch>('tagsMatch', 'all');
  const [q, setQ] = useState('');
  const [fColor, setFColor] = useState('');
  const [fCount, setFCount] = useState('');
  const [fUsed, setFUsed] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false); // telemóvel: as caixas só aparecem ao selecionar
  const [focus, setFocus] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const tree = useMemo(() => tagTree(tags), [tags]);
  const stats = useMemo(() => tagStats(tags, notes, tree), [tags, notes, tree]);
  const filtering = !!(q.trim() || fColor || fCount || fUsed);
  const now = Date.now();
  const passes = (t: Tag) => {
    const s = stats.get(t.id)!;
    if (q.trim() && !norm(t.name).includes(norm(q.trim()))) return false;
    if (fColor === 'none' ? !!tagColor(t.color) : fColor && t.color !== fColor) return false;
    if (fCount === '0' ? s.count > 0 : fCount && s.count < Number(fCount)) return false;
    if (fUsed === 'recent' && !(s.used > now - 30 * DAY)) return false;
    if (fUsed === 'old' && s.used > now - 365 * DAY) return false;
    return true;
  };
  const cmp = (a: Tag, b: Tag) => {
    const sa = stats.get(a.id)!, sb = stats.get(b.id)!;
    const name = a.name.localeCompare(b.name, 'pt', { numeric: true });
    const r = sort.key === 'name' ? name : sort.key === 'count' ? sa.count - sb.count : sort.key === 'used' ? sa.used - sb.used
      : (tagColor(a.color)?.order ?? 999) - (tagColor(b.color)?.order ?? 999);
    return (sort.asc ? r : -r) || name;
  };
  const visible = tags.filter(passes).sort(cmp);
  const visibleIds = new Set(visible.map((t) => t.id));
  // As ações em lote só tocam no que está à vista (nunca em etiquetas escondidas por um filtro)
  const selected = visible.filter((t) => picked.has(t.id));
  const selIds = selected.map((t) => t.id);
  const showBoxes = !isMobile || selecting;

  const toggle = (id: string) => { const s = new Set(picked); s.has(id) ? s.delete(id) : s.add(id); setPicked(s); };
  const clear = () => { setPicked(new Set()); setSelecting(false); };
  const openTag = (e: React.MouseEvent, t: Tag) => {
    if (selecting) { e.preventDefault(); return toggle(t.id); }
    if (isMobile || e.ctrlKey || e.metaKey) return; // segue a ligação para a lista de notas
    e.preventDefault();
    setPicked(new Set());
    setFocus(focus === t.id && !selIds.length ? null : t.id);
  };

  // ---------- Arrastar ----------
  const dragProps = (t: Tag) => isMobile ? {} : {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.setData(TAGS_TYPE, JSON.stringify(picked.has(t.id) && visibleIds.has(t.id) ? selIds : [t.id]));
      e.dataTransfer.effectAllowed = 'move';
    },
  };
  const dropProps = (key: string, onDrop: (ids: string[]) => void) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(TAGS_TYPE)) { e.preventDefault(); e.stopPropagation(); if (over !== key) setOver(key); } },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === key ? null : o)); },
    onDrop: (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData(TAGS_TYPE);
      if (!raw) return;
      e.preventDefault(); e.stopPropagation(); setOver(null);
      try { onDrop(JSON.parse(raw)); } catch { /* dados de outra origem */ }
    },
  });
  const into = (t: Tag) => dropProps(t.id, (ids) => { if (!(ids.length === 1 && ids[0] === t.id)) nestWithToast(ids.filter((id) => id !== t.id), t.id); });

  // ---------- Ações em lote ----------
  const merge = async () => {
    const v = await chooseDialog('Juntar numa só. Qual fica?', selected.map((t) => ({ value: t.id, label: t.name, hint: notesLabel(stats.get(t.id)!.count), icon: '🏷️' })));
    if (!v) return;
    await mergeTags(selIds, v);
    clear();
    toast('Etiquetas juntas');
  };
  const addToNotes = async (list: Tag[]) => {
    const ids = await pickNotes(list.length === 1 ? `Pôr “${list[0].name}” em…` : `Pôr ${list.length} etiquetas em…`);
    if (!ids) return;
    const n = await addTagsToNotes(ids, list.map((t) => t.id));
    toast(n ? `${notesLabel(n)} ${n === 1 ? 'etiquetada' : 'etiquetadas'}` : 'As notas já tinham estas etiquetas');
  };
  const rowMenu = (t: Tag) => (
    <Menu trigger={<button className="icon-btn small" aria-label={`Opções de ${t.name}`}><Icon name="more" size={16} /></button>} items={[
      { label: 'Ver notas', icon: 'notes', onClick: () => { location.hash = href('notes', undefined, { tag: t.id }); } },
      { label: 'Adicionar a notas…', icon: 'plus', onClick: () => addToNotes([t]) },
      ...tagMenuItems(t, tags),
      { divider: true },
      { label: 'Eliminar etiqueta', icon: 'trash', danger: true, onClick: () => deleteTagsDialog([t]) },
    ]} />
  );
  const box = (t: Tag) => showBoxes && <input type="checkbox" className="tag-check" aria-label={`Selecionar ${t.name}`} checked={picked.has(t.id)} onChange={() => toggle(t.id)} />;
  const label = (t: Tag) => (
    <a href={href('notes', undefined, { tag: t.id })} className={tagClass(t)} style={tagStyle(t)} onClick={(e) => openTag(e, t)} draggable={false}>{t.name}</a>
  );

  // ---------- Tabela ----------
  const rows: { tag: Tag; depth: number; kids: number }[] = [];
  if (filtering) for (const t of visible) rows.push({ tag: t, depth: 0, kids: 0 });
  else {
    const walk = (list: Tag[], depth: number) => {
      for (const t of [...list].sort(cmp)) {
        const kids = tree.kids(t.id);
        rows.push({ tag: t, depth, kids: kids.length });
        if (kids.length && !closed.has(t.id)) walk(kids, depth + 1);
      }
    };
    walk(tree.roots, 0);
  }
  const header = (key: SortKey, text: string, cls = '') => (
    <th className={'sortable ' + cls} aria-sort={sort.key === key ? (sort.asc ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => setSort(sort.key === key ? { key, asc: !sort.asc } : { key, asc: key === 'name' || key === 'color' })}>{text} {sort.key === key && (sort.asc ? '↑' : '↓')}</button>
    </th>
  );
  const previewIds = selIds.length ? selIds : focus && tree.byId.has(focus) ? [focus] : [];
  const table = (
    <table className="table tags-table">
      <thead><tr>
        {showBoxes && <th className="w-check"><input type="checkbox" className="tag-check" aria-label="Selecionar todas" checked={!!visible.length && selIds.length === visible.length} onChange={(e) => setPicked(e.target.checked ? new Set(visibleIds) : new Set())} /></th>}
        {header('name', 'Etiqueta')}
        {cols.color && header('color', 'Cor', 'hide-sm')}
        {cols.parent && <th className="hide-sm">Dentro de</th>}
        {cols.count && header('count', 'Notas')}
        {cols.used && header('used', 'Última utilização', 'hide-sm')}
        <th />
      </tr></thead>
      <tbody>
        {rows.map(({ tag: t, depth, kids }) => {
          const s = stats.get(t.id)!;
          const path = tree.ancestors(t.id).map((a) => a.name).join(' › ');
          return (
            <tr key={t.id} className={(previewIds.includes(t.id) ? 'on' : '') + (over === t.id ? ' drop-target' : '')} {...dragProps(t)} {...into(t)}>
              {showBoxes && <td className="w-check">{box(t)}</td>}
              <td>
                <span className="row" style={{ paddingLeft: depth * 20, gap: 4 }}>
                  {!filtering && (kids > 0
                    ? <button className="icon-btn small tag-toggle" aria-label={closed.has(t.id) ? 'Expandir' : 'Recolher'} aria-expanded={!closed.has(t.id)} onClick={() => { const c = new Set(closed); c.has(t.id) ? c.delete(t.id) : c.add(t.id); setClosed(c); }}><Icon name={closed.has(t.id) ? 'chevronRight' : 'chevronDown'} size={13} /></button>
                    : <span className="tag-toggle" />)}
                  {label(t)}
                  {filtering && path && !cols.parent && <small className="muted truncate">em {path}</small>}
                </span>
              </td>
              {cols.color && <td className="hide-sm"><button className="tag-color-btn" title="Mudar a cor" aria-label={`Mudar a cor de ${t.name}`} onClick={() => recolor([t.id], `Cor de “${t.name}”`, t.color)}><TagDot tag={t} size={16} /></button></td>}
              {cols.parent && <td className="muted hide-sm">{path || '—'}</td>}
              {cols.count && <td className="muted">{s.count}</td>}
              {cols.used && <td className="muted hide-sm">{s.used ? relDate(s.used) : 'Nunca'}</td>}
              <td className="actions">{rowMenu(t)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  // ---------- Grupos ----------
  type Group = { key: string; title: string; tag?: Tag; color?: string | null; list: Tag[]; drop: (ids: string[]) => void };
  let groups: Group[] = [];
  if (groupBy === 'color') {
    const used = TAG_COLORS.filter((c) => visible.some((t) => t.color === c.id)).sort((a, b) => a.order - b.order);
    groups = used.map((c) => ({ key: 'c:' + c.id, title: c.label, color: c.id, list: visible.filter((t) => t.color === c.id), drop: (ids) => setTagColor(ids, c.id) }));
    const none = visible.filter((t) => !tagColor(t.color));
    if (none.length) groups.push({ key: 'c:', title: 'Sem cor', color: null, list: none, drop: (ids) => setTagColor(ids, null) });
  } else {
    const loose: Tag[] = [];
    for (const r of [...tree.roots].sort(cmp)) {
      const inside = visible.filter((t) => t.id !== r.id && tree.within(r.id).has(t.id));
      if (tree.kids(r.id).length && (inside.length || visibleIds.has(r.id))) groups.push({ key: 'g:' + r.id, title: r.name, tag: r, list: inside, drop: (ids) => nestWithToast(ids.filter((id) => id !== r.id), r.id) });
      else if (visibleIds.has(r.id)) loose.push(r);
    }
    if (loose.length) groups.push({ key: 'g:', title: 'Sem grupo', list: loose, drop: (ids) => nestWithToast(ids, null) });
  }
  const groupsView = (
    <div className="tag-groups">
      {groups.map((g) => (
        <section key={g.key} className={'tag-group' + (over === g.key ? ' drop-target' : '')} {...dropProps(g.key, g.drop)}>
          <header>
            {g.tag && visibleIds.has(g.tag.id) && box(g.tag)}
            <TagDot tag={g.tag || { color: g.color }} size={12} />
            {g.tag ? <h3><a href={href('notes', undefined, { tag: g.tag.id })} onClick={(e) => openTag(e, g.tag!)}>{g.title}</a></h3> : <h3>{g.title}</h3>}
            <small className="muted">{g.list.length}</small>
            <span className="flex-1" />
            {g.tag && rowMenu(g.tag)}
          </header>
          <div className="tag-group-list">
            {g.list.map((t) => (
              <span key={t.id} className={'tag-group-item' + (previewIds.includes(t.id) ? ' on' : '')} {...dragProps(t)}>
                {box(t)}{label(t)}<small className="muted">{stats.get(t.id)!.count}</small>{rowMenu(t)}
              </span>
            ))}
            {!g.list.length && <p className="muted small">Arraste etiquetas para aqui.</p>}
          </div>
        </section>
      ))}
    </div>
  );

  // ---------- Painel de notas ----------
  const previewNotes = previewIds.length && !isMobile ? notesWithTags(notes, tree, previewIds, match).sort((a, b) => editedOf(b) - editedOf(a)) : [];
  const notesHref = previewIds.length === 1 ? href('notes', undefined, { tag: previewIds[0] }) : href('notes', undefined, { tags: previewIds.join(','), match });
  const matchSeg = (
    <div className="seg small-seg" role="group" aria-label="Notas a mostrar">
      <button className={match === 'all' ? 'on' : ''} aria-pressed={match === 'all'} onClick={() => setMatch('all')}>Todas estas</button>
      <button className={match === 'any' ? 'on' : ''} aria-pressed={match === 'any'} onClick={() => setMatch('any')}>Qualquer uma</button>
    </div>
  );
  const usedColors = TAG_COLORS.filter((c) => tags.some((t) => t.color === c.id)).sort((a, b) => a.order - b.order);

  return (
    <div className="tags-layout">
      <div className="page wide-page tags-page">
        <header className="page-head">
          <h1>Etiquetas <small className="muted count-title">{tags.length}</small></h1>
          <span className="flex-1" />
          <button className="btn primary" onClick={async () => { const n = await askText('Nova etiqueta', { placeholder: 'Nome da etiqueta', ok: 'Criar' }); if (n?.trim()) await getOrCreateTag(n); }}><Icon name="plus" size={16} /> Nova etiqueta</button>
        </header>
        {!tags.length ? (
          <div className="tags-empty">
            <p>As etiquetas juntam notas de cadernos diferentes. Algumas ideias para começar:</p>
            <ul>
              <li><strong>Estado:</strong> por fazer, à espera, concluído.</li>
              <li><strong>Pessoa ou projeto:</strong> uma etiqueta para cada um.</li>
              <li><strong>Tipo de nota:</strong> fatura, receita, contrato.</li>
            </ul>
            <p className="muted">Também pode escrever # dentro de uma nota para a etiquetar.</p>
          </div>
        ) : <>
          <div className="tags-tools">
            <div className="search-box inline-search"><Icon name="search" size={15} /><input type="search" placeholder="Localizar etiquetas…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select className="input" aria-label="Filtrar por cor" value={fColor} onChange={(e) => setFColor(e.target.value)}>
              <option value="">Todas as cores</option>
              {usedColors.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              <option value="none">Sem cor</option>
            </select>
            <select className="input" aria-label="Filtrar por número de notas" value={fCount} onChange={(e) => setFCount(e.target.value)}>
              <option value="">Qualquer n.º de notas</option><option value="0">Sem notas</option><option value="1">Com notas</option><option value="10">10 ou mais</option><option value="50">50 ou mais</option>
            </select>
            <select className="input" aria-label="Filtrar por última utilização" value={fUsed} onChange={(e) => setFUsed(e.target.value)}>
              <option value="">Usadas em qualquer altura</option><option value="recent">Nos últimos 30 dias</option><option value="old">Sem uso há mais de 1 ano</option>
            </select>
            {filtering && <button className="link-btn" onClick={() => { setQ(''); setFColor(''); setFCount(''); setFUsed(''); }}>Limpar filtros</button>}
            <span className="flex-1" />
            <div className="seg small-seg" role="group" aria-label="Vista">
              <button className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}>Tabela</button>
              <button className={view === 'groups' ? 'on' : ''} aria-pressed={view === 'groups'} onClick={() => setView('groups')}>Grupos</button>
            </div>
            <Menu trigger={<button className="icon-btn" aria-label="Opções da vista" title="Opções da vista"><Icon name="settings" size={17} /></button>} items={[
              ...(view === 'groups' ? [
                { label: 'Agrupar por etiqueta mãe', checked: groupBy === 'parent', onClick: () => setGroupBy('parent') },
                { label: 'Agrupar por cor', checked: groupBy === 'color', onClick: () => setGroupBy('color') },
                { divider: true },
              ] : isMobile ? [] : ([['color', 'Coluna: cor'], ['parent', 'Coluna: dentro de'], ['count', 'Coluna: notas'], ['used', 'Coluna: última utilização']] as [keyof Cols, string][])
                .map(([k, l]) => ({ label: l, checked: cols[k], onClick: () => setCols({ ...cols, [k]: !cols[k] }) }))),
              ...(view === 'groups' || isMobile ? ([['name', 'Ordenar por nome'], ['color', 'Ordenar por cor'], ['count', 'Ordenar por n.º de notas'], ['used', 'Ordenar por última utilização']] as [SortKey, string][])
                .map(([k, l]) => ({ label: l, checked: sort.key === k, onClick: () => setSort({ key: k, asc: k === 'name' || k === 'color' }) })) : []),
              ...(isMobile ? [{ divider: true }, { label: selecting ? 'Cancelar seleção' : 'Selecionar etiquetas', icon: 'checkCircle', onClick: () => (selecting ? clear() : setSelecting(true)) }] : []),
            ]} />
          </div>
          {(selIds.length > 0 || selecting) && (
            <div className="tags-bulk" role="toolbar" aria-label="Ações para as etiquetas selecionadas">
              <strong>{selIds.length === 1 ? '1 selecionada' : `${selIds.length} selecionadas`}</strong>
              {selIds.length > 0 && <>
                <button className="btn small" onClick={() => recolor(selIds, selIds.length === 1 ? 'Mudar a cor' : `Cor de ${selIds.length} etiquetas`)}><Icon name="palette" size={14} /> Cor</button>
                <button className="btn small" onClick={() => nestDialog(selIds, tags)}><Icon name="move" size={14} /> Mover para dentro de…</button>
                <button className="btn small" onClick={() => addToNotes(selected)}><Icon name="plus" size={14} /> Adicionar a notas…</button>
                {selIds.length > 1 && <button className="btn small" onClick={merge}><Icon name="copy" size={14} /> Juntar</button>}
                <button className="btn small danger-text" onClick={async () => { if (await deleteTagsDialog(selected)) clear(); }}><Icon name="trash" size={14} /> Eliminar</button>
                {isMobile && <>{selIds.length > 1 && matchSeg}<a className="btn small" href={notesHref}><Icon name="notes" size={14} /> Ver notas</a></>}
              </>}
              <span className="flex-1" />
              <button className="link-btn" onClick={clear}>Cancelar</button>
            </div>
          )}
          {!visible.length ? <p className="muted pad center">Nenhuma etiqueta corresponde aos filtros.</p> : view === 'table' ? table : groupsView}
          {!isMobile && view === 'table' && !filtering && visible.length > 0 && (
            <p className={'tag-root-drop muted small' + (over === '__root' ? ' drop-target' : '')} {...dropProps('__root', (ids) => nestWithToast(ids, null))}>Arraste uma etiqueta para cima de outra para a pôr lá dentro, ou para aqui para a voltar a pôr no nível superior.</p>
          )}
        </>}
      </div>
      {!isMobile && previewIds.length > 0 && (
        <aside className="tag-preview" aria-label="Notas das etiquetas">
          <header>
            <div className="tag-preview-tags">{previewIds.slice(0, 8).map((id) => { const t = tree.byId.get(id)!; return <span key={id} className={tagClass(t)} style={tagStyle(t)}>{t.name}</span>; })}{previewIds.length > 8 && <span className="muted small">+{previewIds.length - 8}</span>}</div>
            <button className="icon-btn small" aria-label="Fechar painel" onClick={() => { setFocus(null); setPicked(new Set()); }}><Icon name="close" size={15} /></button>
          </header>
          {previewIds.length > 1 && matchSeg}
          <div className="tag-preview-sub"><span className="muted small">{notesLabel(previewNotes.length)}</span><a href={notesHref} className="small">Abrir em Notas</a></div>
          <div className="tag-preview-list">
            {previewNotes.slice(0, 100).map((n) => (
              <a key={n.id} href={`#/note/${n.id}`} className="tag-preview-note">
                <strong className="truncate">{n.title || 'Sem título'}</strong>
                <span className="muted">{n.locked ? '🔒 Conteúdo encriptado' : flatText(n.text).slice(0, 90)}</span>
                <small className="muted">{relDate(editedOf(n))}</small>
              </a>
            ))}
            {previewNotes.length > 100 && <a href={notesHref} className="small pad">Ver as {previewNotes.length} notas</a>}
            {!previewNotes.length && <p className="muted small">{previewIds.length > 1 && match === 'all' ? 'Nenhuma nota tem todas estas etiquetas.' : 'Ainda não há notas aqui.'}</p>}
          </div>
        </aside>
      )}
    </div>
  );
}

const notesLabel = (n: number) => (n === 1 ? '1 nota' : `${n} notas`);
