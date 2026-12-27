// Editor de páginas de PDF: juntar, separar, reordenar, rodar e eliminar páginas de um PDF anexado a uma nota.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { db, type FileMeta } from '../lib/db';
import { fileUrl } from '../lib/files';
import { alive } from '../lib/store';
import { formatBytes, norm } from '../lib/util';
import { movePages, nudgePages, parseRanges, partName, turnPages, type PageRef } from '../lib/pdfPages';
import { buildPdf, losesPassword, openSource, pageThumb, type SourceDoc } from '../lib/pdfEdit';
import { Icon, Menu, Modal, askText, confirmDialog, toast } from '../ui';

export interface PdfTarget { id: string; name: string; noteId?: string }
/** O que o editor devolve à nota. `replace` troca o anexo; `add` acrescenta outros por baixo dele. */
export interface PdfOutput { replace: (blob: Blob) => Promise<void>; add: (files: { blob: Blob; name: string }[]) => Promise<void> }

const MAX_PARTS = 60;
const plural = (n: number) => (n === 1 ? '1 página' : `${n} páginas`);
const readFile = async (id: string) => {
  const r = await fetch(fileUrl(id)).catch(() => null);
  if (!r?.ok) throw Object.assign(new Error(), { friendly: navigator.onLine ? 'O ficheiro não está disponível no servidor.' : 'Este PDF ainda não está neste dispositivo. Ligue-se à internet e tente de novo.' });
  return new Uint8Array(await r.arrayBuffer());
};
const say = (e: any) => { console.warn('[pdf]', e); toast(e?.friendly || 'Não foi possível concluir. O original não foi alterado.', undefined, 6000); };

let open = false;
export async function openPdfPages(target: PdfTarget, out: PdfOutput) {
  if (open) return;
  open = true;
  let src: SourceDoc | null = null;
  try { src = await openSource(target.name, await readFile(target.id)); } catch (e) { say(e); }
  if (!src) { open = false; return; }
  const prev = document.activeElement as HTMLElement | null;
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  document.documentElement.classList.add('fv-open');
  root.render(<PdfPages first={src} target={target} out={out} close={() => {
    root.unmount();
    el.remove();
    document.documentElement.classList.remove('fv-open');
    open = false;
    prev?.focus?.();
  }} />);
}

function PdfPages({ first, target, out, close }: { first: SourceDoc; target: PdfTarget; out: PdfOutput; close: () => void }) {
  const docs = useRef<SourceDoc[]>([first]);
  const serial = useRef(0);
  const refs = (doc: number, n: number): PageRef[] => Array.from({ length: n }, (_, page) => ({ key: `p${serial.current++}`, doc, page }));
  const [hist, setHist] = useState<{ past: PageRef[][]; now: PageRef[]; next: PageRef[][] }>(() => ({ past: [], now: refs(0, first.pages), next: [] }));
  const pages = hist.now;
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [picking, setPicking] = useState(false);
  const [drop, setDrop] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const saved = useRef(hist.now); // o que já está na nota
  const dirty = pages !== saved.current;
  const anchor = useRef<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);

  const change = (next: PageRef[]) => setHist((h) => ({ past: [...h.past, h.now], now: next, next: [] }));
  const undo = () => setHist((h) => (h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], next: [h.now, ...h.next] } : h));
  const redo = () => setHist((h) => (h.next.length ? { past: [...h.past, h.now], now: h.next[0], next: h.next.slice(1) } : h));
  useEffect(() => { // a seleção só tem páginas que existem
    const have = new Set(pages.map((p) => p.key));
    setSel((s) => ([...s].every((k) => have.has(k)) ? s : new Set([...s].filter((k) => have.has(k)))));
  }, [pages]);
  const chosen = pages.filter((p) => sel.has(p.key));
  const numbers = (list: PageRef[]) => list.map((p) => pages.indexOf(p) + 1);

  // ---------- Fechar (botão, Esc ou «voltar» do telemóvel) ----------
  const pushed = useRef(false);
  const leave = async (fromHistory = false) => {
    if (busy) { if (fromHistory) history.pushState({ pdf: 1 }, '', location.href); return; }
    if (dirty && !(await confirmDialog('Sair sem guardar as alterações a este PDF?', { ok: 'Sair sem guardar', danger: true }))) {
      if (fromHistory) history.pushState({ pdf: 1 }, '', location.href);
      return;
    }
    finish(fromHistory);
  };
  const finish = (fromHistory = false) => {
    if (pushed.current && !fromHistory) { pushed.current = false; history.back(); }
    pushed.current = false;
    close();
  };
  const latest = useRef({ leave, undo, redo, sel, pages, change, busy });
  latest.current = { leave, undo, redo, sel, pages, change, busy };
  useEffect(() => {
    try { history.pushState({ pdf: 1 }, '', location.href); pushed.current = true; } catch { /* sem histórico */ }
    const onPop = () => { if (pushed.current) latest.current.leave(true); };
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop')) return; // há uma janela por cima
      const typing = /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement)?.tagName || '');
      const s = latest.current;
      const mod = e.ctrlKey || e.metaKey;
      const act = (fn: () => void) => { e.preventDefault(); if (!s.busy) fn(); };
      if (e.key === 'Escape') { if (box.current?.querySelector('.menu')) return; act(() => s.leave()); }
      else if (typing) { /* escreve normalmente */ }
      else if (mod && e.key.toLowerCase() === 'z') act(e.shiftKey ? s.redo : s.undo);
      else if (mod && e.key.toLowerCase() === 'y') act(s.redo);
      else if (mod && e.key.toLowerCase() === 'a') act(() => setSel(new Set(s.pages.map((p) => p.key))));
      else if ((e.key === 'Delete' || e.key === 'Backspace') && s.sel.size) act(() => removeSel());
      else if (!mod && !e.altKey && e.key.toLowerCase() === 'r' && s.sel.size) act(() => s.change(turnPages(s.pages, s.sel, e.shiftKey ? -1 : 1)));
      else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && s.sel.size) act(() => s.change(nudgePages(s.pages, s.sel, e.key === 'ArrowLeft' ? -1 : 1)));
      else if (e.key === 'Tab' && box.current) {
        const items = Array.from(box.current.querySelectorAll<HTMLElement>('button:not([disabled])')).filter((x) => x.offsetParent);
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey ? i <= 0 : i === items.length - 1 || i < 0) { e.preventDefault(); items[e.shiftKey ? items.length - 1 : 0]?.focus(); }
      }
      if (e.key !== 'Escape' || !box.current?.querySelector('.menu')) e.stopImmediatePropagation(); // os atalhos da nota ficam parados
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey, true);
    box.current?.focus();
    const list = docs.current;
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey, true);
      for (const u of thumbs.current.values()) if (u) URL.revokeObjectURL(u.url);
      for (const d of list) d.task.destroy().catch(() => {});
    };
  }, []); // eslint-disable-line

  // ---------- Miniaturas: uma de cada vez, só as que se aproximam do ecrã ----------
  const thumbs = useRef(new Map<string, { url: string; ratio: number } | null>());
  const [, paint] = useState(0);
  const queue = useRef<string[]>([]);
  const running = useRef(false);
  const run = async () => {
    if (running.current) return;
    running.current = true;
    for (let k = queue.current.pop(); k; k = queue.current.pop()) { // as últimas pedidas são as que estão à vista
      if (thumbs.current.has(k)) continue;
      const [d, p, turn] = k.split(':').map(Number);
      const t = await pageThumb(docs.current[d], p, turn, 320).catch(() => null);
      if (!box.current) { if (t) URL.revokeObjectURL(t.url); break; }
      thumbs.current.set(k, t);
      paint((x) => x + 1);
    }
    running.current = false;
  };
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      for (const e of es) {
        const k = (e.target as HTMLElement).dataset.src!;
        if (e.isIntersecting && !thumbs.current.has(k)) { queue.current = [...queue.current.filter((x) => x !== k), k]; run(); }
      }
    }, { root: grid.current, rootMargin: '500px 0px' });
    grid.current?.querySelectorAll('.pp-tile').forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [pages]); // eslint-disable-line

  // ---------- Arrastar (rato: logo; dedo: depois de carregar um instante) ----------
  const drag = useRef<{ key: string; x: number; y: number; on: boolean; touch: boolean; timer?: number; at: number | null } | null>(null);
  const suppress = useRef(false);
  const place = (x: number, y: number) => {
    const tiles = Array.from(grid.current!.querySelectorAll<HTMLElement>('.pp-tile'));
    const i = tiles.findIndex((t) => { const r = t.getBoundingClientRect(); return y < r.top || (y < r.bottom && x < r.left + r.width / 2); });
    return i < 0 ? tiles.length : i;
  };
  useEffect(() => {
    const g = grid.current!;
    let raf = 0, py = 0, px = 0;
    const scroll = () => { // junto às margens, a lista vai rolando
      const d = drag.current;
      if (!d?.on) return;
      const r = g.getBoundingClientRect();
      const v = py < r.top + 60 ? py - r.top - 60 : py > r.bottom - 60 ? py - r.bottom + 60 : 0;
      if (v) { g.scrollTop += v / 4; d.at = place(px, py); setDrop(d.at); }
      raf = requestAnimationFrame(scroll);
    };
    const start = () => {
      const d = drag.current!;
      d.on = true;
      suppress.current = true;
      setSel((s) => (s.has(d.key) ? s : new Set([d.key])));
      setDragging(true);
      d.at = place(px, py);
      setDrop(d.at);
      if (d.touch) navigator.vibrate?.(15);
      raf = requestAnimationFrame(scroll);
    };
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      px = e.clientX; py = e.clientY;
      if (!d.on) {
        const far = Math.hypot(px - d.x, py - d.y) > 7;
        if (far && d.touch) { clearTimeout(d.timer); drag.current = null; } // está a rolar a lista
        else if (far) start();
        return;
      }
      d.at = place(px, py);
      setDrop(d.at);
    };
    const end = (e: PointerEvent) => {
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      clearTimeout(d.timer);
      cancelAnimationFrame(raf);
      setDrop(null);
      setDragging(false);
      if (!d.on) return;
      setTimeout(() => { suppress.current = false; }, 60);
      if (e.type === 'pointercancel' || d.at === null) return;
      const s = latest.current;
      const next = movePages(s.pages, s.sel, d.at);
      if (next.some((p, i) => p !== s.pages[i])) s.change(next);
    };
    const down = (e: PointerEvent) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('.pp-tile');
      if (!t || e.button || latest.current.busy) return;
      px = e.clientX; py = e.clientY;
      suppress.current = false;
      drag.current = { key: t.dataset.key!, x: px, y: py, on: false, touch: e.pointerType !== 'mouse', at: null };
      if (e.pointerType !== 'mouse') drag.current.timer = window.setTimeout(() => drag.current && start(), 320);
    };
    const hold = (e: TouchEvent) => { if (drag.current?.on) e.preventDefault(); };
    const noMenu = (e: Event) => { if (drag.current?.touch) e.preventDefault(); };
    g.addEventListener('pointerdown', down);
    g.addEventListener('touchmove', hold, { passive: false });
    g.addEventListener('contextmenu', noMenu);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => {
      cancelAnimationFrame(raf);
      g.removeEventListener('pointerdown', down);
      g.removeEventListener('touchmove', hold);
      g.removeEventListener('contextmenu', noMenu);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
    };
  }, []); // eslint-disable-line

  const click = (p: PageRef, shift: boolean) => {
    if (suppress.current) { suppress.current = false; return; }
    const from = pages.findIndex((x) => x.key === anchor.current);
    if (shift && from >= 0) {
      const to = pages.indexOf(p);
      setSel(new Set([...sel, ...pages.slice(Math.min(from, to), Math.max(from, to) + 1).map((x) => x.key)]));
    } else {
      const s = new Set(sel);
      if (!s.delete(p.key)) s.add(p.key);
      setSel(s);
    }
    anchor.current = p.key;
  };

  // ---------- Ações ----------
  const removeSel = () => {
    const s = latest.current;
    if (s.sel.size >= s.pages.length) return toast('O PDF tem de ficar com pelo menos uma página');
    s.change(s.pages.filter((p) => !s.sel.has(p.key)));
  };
  const moveTo = async () => {
    const v = await askText('Mover para a posição', { label: `Em que página devem ficar? De 1 a ${pages.length - chosen.length + 1}.`, initial: '1', ok: 'Mover' });
    if (v === null) return;
    const n = Number(v.trim());
    if (!Number.isInteger(n) || n < 1 || n > pages.length - chosen.length + 1) return toast('Essa posição não existe neste PDF');
    const rest = pages.filter((p) => !sel.has(p.key));
    change([...rest.slice(0, n - 1), ...chosen, ...rest.slice(n - 1)]);
  };
  const okToLose = async (list: PageRef[]) => !losesPassword(docs.current, list)
    || confirmDialog('Um destes PDF está protegido com palavra-passe. Ao juntá-lo a outro, o resultado fica sem palavra-passe e qualquer pessoa com o ficheiro o pode abrir.', { title: 'O PDF fica desprotegido', ok: 'Continuar sem palavra-passe', danger: true });
  const work = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try { await fn(); } catch (e) { say(e); } finally { if (box.current) setBusy(''); }
  };
  const save = async (copy: boolean) => {
    if (!(await okToLose(pages))) return;
    await work('A guardar…', async () => {
      const blob = await buildPdf(docs.current, pages);
      if (copy) await out.add([{ blob, name: target.name.replace(/(\.pdf)?$/i, ' (cópia).pdf') }]);
      else await out.replace(blob);
      finish();
    });
  };
  const split = async (parts: PageRef[][]) => {
    if (parts.length > MAX_PARTS) return toast(`São ${parts.length} ficheiros de uma vez. O máximo é ${MAX_PARTS}: separe por intervalos.`, undefined, 6000);
    for (const p of parts) if (!(await okToLose(p))) return;
    await work('A separar…', async () => {
      const files: { blob: Blob; name: string }[] = [];
      for (const p of parts) {
        if (parts.length > 1) setBusy(`A separar ${files.length + 1} de ${parts.length}…`);
        files.push({ blob: await buildPdf(docs.current, p), name: partName(target.name, numbers(p)) });
      }
      await out.add(files);
      setSel(new Set());
      toast(files.length === 1 ? 'Novo PDF acrescentado à nota' : `${files.length} PDF novos acrescentados à nota`);
    });
  };
  const byRanges = async () => {
    const v = await askText('Separar por intervalos', { label: `Cada intervalo dá um PDF novo. O documento tem ${plural(pages.length)}.`, placeholder: '1-3, 4-8', ok: 'Separar' });
    if (v === null) return;
    const r = parseRanges(v, pages.length);
    if (typeof r === 'string') return toast(r, undefined, 6000);
    await split(r.map((nums) => nums.map((n) => pages[n - 1])));
  };
  const join = async (list: { name: string; read: () => Promise<Uint8Array> }[]) => {
    setPicking(false);
    const last = pages.map((p) => sel.has(p.key)).lastIndexOf(true);
    await work('A juntar…', async () => {
      const added: PageRef[] = [];
      for (const f of list) {
        try {
          const d = await openSource(f.name, await f.read());
          if (!d) continue;
          docs.current.push(d);
          added.push(...refs(docs.current.length - 1, d.pages));
          if (d.signed) toast(`«${d.name}» tem uma assinatura digital, que deixa de ser válida no PDF junto.`, undefined, 7000);
        } catch (e: any) { toast(`«${f.name}»: ${e?.friendly || 'não foi possível abrir.'}`, undefined, 6000); }
      }
      if (!added.length) return;
      const at = last < 0 ? pages.length : last + 1;
      change([...pages.slice(0, at), ...added, ...pages.slice(at)]);
      setSel(new Set(added.map((p) => p.key)));
      toast(`${plural(added.length)} ${added.length === 1 ? 'acrescentada' : 'acrescentadas'}`);
      setTimeout(() => grid.current?.querySelector(`[data-key="${added[0].key}"]`)?.scrollIntoView({ block: 'center' }), 50);
    });
  };

  const several = docs.current.length > 1;
  return (
    <div className="pp" role="dialog" aria-modal="true" aria-label={`Páginas de ${target.name}`} tabIndex={-1} ref={box}>
      <header className="pp-bar">
        <button className="btn" onClick={() => leave()} disabled={!!busy}>{dirty ? 'Cancelar' : 'Fechar'}</button>
        <div className="pp-title"><strong>{target.name}</strong><small aria-live="polite">{busy || plural(pages.length)}</small></div>
        <button className="icon-btn" onClick={undo} disabled={!hist.past.length || !!busy} title="Anular (Ctrl+Z)" aria-label="Anular"><Icon name="undo" size={17} /></button>
        <button className="icon-btn" onClick={redo} disabled={!hist.next.length || !!busy} title="Refazer (Ctrl+Y)" aria-label="Refazer"><Icon name="redo" size={17} /></button>
        <button className="btn primary" onClick={() => save(false)} disabled={!dirty || !!busy}>Guardar</button>
      </header>
      <div className="pp-tools">
        <button className="btn small" onClick={() => setPicking(true)} disabled={!!busy} title="Juntar outro PDF" aria-label="Juntar outro PDF"><Icon name="plus" size={14} /> Juntar</button>
        <Menu align="left" trigger={<button className="btn small" disabled={!!busy}>Separar <Icon name="chevronDown" size={13} /></button>} items={[
          { label: chosen.length ? `Páginas escolhidas num PDF novo (${chosen.length})` : 'Páginas escolhidas num PDF novo', icon: 'file', disabled: !chosen.length, onClick: () => split([chosen]) },
          { label: 'Por intervalos…', icon: 'rows', onClick: byRanges },
          { label: 'Cada página num PDF', icon: 'copy', disabled: pages.length < 2, onClick: () => split(pages.map((p) => [p])) },
        ]} />
        <button className="btn small" onClick={() => save(true)} disabled={!dirty || !!busy}>Guardar cópia</button>
        <span className="flex-1" />
        <button className="btn small" onClick={() => setSel(chosen.length === pages.length ? new Set() : new Set(pages.map((p) => p.key)))} disabled={!!busy} aria-label={chosen.length === pages.length ? 'Não escolher nenhuma página' : 'Escolher todas as páginas'}>{chosen.length === pages.length ? 'Nenhuma' : 'Todas'}</button>
      </div>
      {first.signed && <p className="pp-note">Este PDF tem uma assinatura digital. Se guardar alterações, a assinatura deixa de ser válida; o original continua em Ficheiros.</p>}
      <div className={'pp-grid' + (dragging ? ' dragging' : '')} ref={grid}>
        {pages.map((p, i) => {
          const src = `${p.doc}:${p.page}:${p.turn || 0}`;
          const t = thumbs.current.get(src);
          const on = sel.has(p.key);
          return (
            <button key={p.key} type="button" data-key={p.key} data-src={src} aria-pressed={on} aria-label={`Página ${i + 1}`}
              className={'pp-tile' + (on ? ' on' : '') + (drop === i ? ' before' : '') + (drop === pages.length && i === pages.length - 1 ? ' after' : '')}
              onClick={(e) => click(p, e.shiftKey)}>
              <span className="pp-paper">{t ? <img src={t.url} alt="" draggable={false} /> : <i className="pp-wait">{t === null ? 'Sem pré-visualização' : ''}</i>}</span>
              <span className="pp-check" aria-hidden="true">{on && <Icon name="check" size={13} />}</span>
              <span className="pp-num">{i + 1}</span>
              {several && <small className="truncate">{docs.current[p.doc].name}</small>}
            </button>
          );
        })}
      </div>
      <footer className="pp-foot">
        {chosen.length ? <>
          <span>{chosen.length === 1 ? '1 escolhida' : `${chosen.length} escolhidas`}</span>
          <button className="btn small" onClick={() => change(nudgePages(pages, sel, -1))} disabled={!!busy || numbers(chosen)[0] === 1 && chosen.length === numbers(chosen)[chosen.length - 1]} aria-label="Mover para trás" title="Mover para trás (Alt+←)"><Icon name="chevronLeft" size={16} /></button>
          <button className="btn small" onClick={() => change(nudgePages(pages, sel, 1))} disabled={!!busy || pages.length - chosen.length === numbers(chosen)[0] - 1} aria-label="Mover para a frente" title="Mover para a frente (Alt+→)"><Icon name="chevronRight" size={16} /></button>
          <button className="btn small" onClick={moveTo} disabled={!!busy || chosen.length === pages.length} title="Mover para uma posição">Mover…</button>
          <button className="btn small" onClick={() => change(turnPages(pages, sel, -1))} disabled={!!busy} aria-label="Rodar para a esquerda" title="Rodar para a esquerda (Shift+R)"><Icon name="rotateLeft" size={15} /></button>
          <button className="btn small" onClick={() => change(turnPages(pages, sel, 1))} disabled={!!busy} aria-label="Rodar para a direita" title="Rodar para a direita (R)"><Icon name="rotateRight" size={15} /></button>
          <button className="btn small danger-text" onClick={removeSel} disabled={!!busy || chosen.length === pages.length} aria-label="Eliminar páginas escolhidas" title="Eliminar (Del)"><Icon name="trash" size={15} /> <span className="pp-word">Eliminar</span></button>
        </> : <span className="muted">Toque nas páginas para as escolher. Arraste-as para mudar a ordem.</span>}
      </footer>
      {picking && <PickPdf target={target} onClose={() => setPicking(false)} onPick={join} />}
    </div>
  );
}

/** Escolher o que juntar: ficheiros do dispositivo ou PDF que já estão na FlyNotes. */
function PickPdf({ target, onClose, onPick }: { target: PdfTarget; onClose: () => void; onPick: (l: { name: string; read: () => Promise<Uint8Array> }[]) => void }) {
  const [files, setFiles] = useState<(FileMeta & { note: string })[] | null>(null);
  const [q, setQ] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    (async () => {
      const notes = new Map(alive(await db.notes.toArray()).filter((n) => !n.trashed).map((n) => [n.id, n.title || 'Sem título']));
      setFiles(alive(await db.files.toArray()).filter((f) => f.mime === 'application/pdf' && f.id !== target.id && (!f.noteId || notes.has(f.noteId)))
        .sort((a, b) => Number(b.noteId === target.noteId) - Number(a.noteId === target.noteId) || b.createdAt - a.createdAt)
        .map((f) => ({ ...f, note: f.noteId === target.noteId ? 'Nesta nota' : notes.get(f.noteId || '') || 'Sem nota' })));
    })();
  }, []); // eslint-disable-line
  const list = useMemo(() => (files || []).filter((f) => !q || norm(f.name + ' ' + f.note).includes(norm(q))), [files, q]);
  return (
    <Modal title="Juntar PDF" onClose={onClose}>
      <p className="muted">As páginas entram depois da última escolhida ou, se não houver nenhuma, no fim.</p>
      <button className="btn primary block" onClick={() => input.current?.click()}><Icon name="upload" size={15} /> Escolher do dispositivo</button>
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => {
        const l = Array.from(e.target.files || []);
        if (l.length) onPick(l.map((f) => ({ name: f.name, read: async () => new Uint8Array(await f.arrayBuffer()) })));
      }} />
      {!!files?.length && <>
        <input type="search" className="input pp-search" placeholder="Procurar nos PDF da FlyNotes…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="choice-list pp-files">
          {list.slice(0, 60).map((f) => (
            <button key={f.id} className="choice" onClick={() => onPick([{ name: f.name, read: () => readFile(f.id) }])}>
              <span className="choice-icon">📕</span><span><strong>{f.name}</strong><small>{f.note} · {formatBytes(f.size)}</small></span>
            </button>
          ))}
          {!list.length && <p className="muted">Nenhum PDF com esse nome.</p>}
        </div>
      </>}
    </Modal>
  );
}
