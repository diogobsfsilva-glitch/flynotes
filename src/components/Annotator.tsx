// Anotar em ecrã inteiro: imagens, PDF e desenhos à mão. Caneta, marcador, setas, formas, texto, borracha e recorte.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { cleanCrop, handles, LINE, MARKER_ALPHA, moved, pullCrop, pulled, simplify, strokes, svgPath, textBox, topAt, type AnnotDoc, type Box, type Shape, type Tool } from '../lib/annotate';
import { FONT, measure } from '../lib/annotFiles';
import { useLocalPref } from '../hooks';
import { uid } from '../lib/util';
import { Icon, confirmDialog, toast } from '../ui';

export interface AnnotTarget {
  title: string;
  kind: 'image' | 'pdf' | 'draw';
  /** Tamanho de cada página, nas coordenadas das anotações. */
  pages: { w: number; h: number }[];
  /** Imagem de fundo de uma página, com a largura pedida em píxeis. */
  background?: (page: number, width: number) => Promise<string>;
  init?: AnnotDoc;
  warning?: string;
  save: (doc: AnnotDoc) => Promise<void>;
}
type Mode = Tool | 'select' | 'eraser' | 'crop';

const TOOLS: { id: Mode; label: string; icon: string }[] = [
  { id: 'select', label: 'Selecionar', icon: 'cursor' }, { id: 'pen', label: 'Caneta', icon: 'edit' }, { id: 'marker', label: 'Marcador', icon: 'highlight' },
  { id: 'arrow', label: 'Seta', icon: 'arrow' }, { id: 'line', label: 'Linha', icon: 'line' }, { id: 'rect', label: 'Retângulo', icon: 'square' },
  { id: 'ellipse', label: 'Círculo', icon: 'ellipse' }, { id: 'text', label: 'Texto', icon: 'type' }, { id: 'eraser', label: 'Borracha', icon: 'eraser' },
  { id: 'crop', label: 'Recortar', icon: 'crop' },
];
const COLORS: [string, string][] = [['Preto', '#111827'], ['Vermelho', '#dc2626'], ['Laranja', '#ea580c'], ['Amarelo', '#facc15'], ['Verde', '#16a34a'], ['Azul', '#2563eb'], ['Roxo', '#7c3aed'], ['Branco', '#ffffff']];
const SIZES = { // fino, médio, grosso
  image: { stroke: [3, 6, 12], marker: [18, 30, 48], text: [26, 40, 64] },
  pdf: { stroke: [1.2, 2.4, 5], marker: [9, 14, 24], text: [10, 14, 22] },
};
const sizesOf = (kind: AnnotTarget['kind'], t: Tool) => SIZES[kind === 'pdf' ? 'pdf' : 'image'][t === 'marker' ? 'marker' : t === 'text' ? 'text' : 'stroke'];
const CROP_PARTS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

let open = false;
/** Abre o ecrã de anotação. `prepare` pode demorar (descarregar o ficheiro) e devolve null se a pessoa desistir. */
export async function openAnnotator(prepare: () => Promise<AnnotTarget | null>, cleanup?: () => void) {
  if (open) return;
  open = true;
  let target: AnnotTarget | null = null;
  try { target = await prepare(); } catch (e: any) { console.warn('[anotar]', e); toast(e?.friendly || 'Não foi possível abrir.', undefined, 6000); }
  if (!target) { open = false; cleanup?.(); return; }
  const prev = document.activeElement as HTMLElement | null;
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  document.documentElement.classList.add('fv-open');
  root.render(<Annotator target={target} close={() => {
    root.unmount();
    el.remove();
    document.documentElement.classList.remove('fv-open');
    open = false;
    cleanup?.();
    prev?.focus?.();
  }} />);
}

// ---------- Uma forma ----------
const ShapeView = memo(function ShapeView({ s }: { s: Shape }) {
  if (s.t === 'text') {
    return (
      <text x={s.pts[0]} y={s.pts[1]} fill={s.c} fontSize={s.w} fontFamily={FONT} style={{ whiteSpace: 'pre' }}>
        {(s.s || '').split('\n').map((l, i) => <tspan key={i} x={s.pts[0]} y={s.pts[1] + s.w * (1 + i * LINE)}>{l || ' '}</tspan>)}
      </text>
    );
  }
  return <path d={svgPath(strokes(s))} fill="none" stroke={s.c} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round"
    style={s.t === 'marker' ? { mixBlendMode: 'multiply', opacity: MARKER_ALPHA } : undefined} />;
});

// ---------- Uma página ----------
interface PageProps { i: number; w: number; h: number; view: Box; scale: number; shapes: Shape[]; sel: Shape | null; crop: Box | null; editing: string | null; background?: AnnotTarget['background']; root: React.RefObject<HTMLDivElement | null> }
const PageView = memo(function PageView({ i, w, h, view, scale, shapes, sel, crop, editing, background, root }: PageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [bg, setBg] = useState('');
  const drawn = useRef(0);
  useEffect(() => {
    const io = new IntersectionObserver((es) => setNear(es[es.length - 1].isIntersecting), { root: root.current, rootMargin: '700px 0px' });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, []); // eslint-disable-line
  // A página é desenhada quando se aproxima do ecrã e outra vez, com mais detalhe, quando se amplia
  const want = Math.min(3000, Math.round(w * scale * Math.min(window.devicePixelRatio || 1, 2)));
  useEffect(() => {
    if (!background || !near || want <= drawn.current * 1.15) return;
    let off = false;
    const t = setTimeout(() => {
      background(i, want).then((u) => { if (!off) { drawn.current = want; setBg(u); } }).catch((e) => console.warn('[anotar] página', e));
    }, drawn.current ? 250 : 0);
    return () => { off = true; clearTimeout(t); };
  }, [near, want, background, i]);
  const u = 1 / scale; // um píxel do ecrã
  const box = sel && sel.t !== 'line' && sel.t !== 'arrow' ? handles(sel, measure) : null;
  return (
    <div className="an-page" data-page={i} ref={ref} style={{ width: view.w * scale, height: view.h * scale }}>
      <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="none">
        {bg && <image href={bg} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />}
        {shapes.map((s) => s.id !== editing && <ShapeView key={s.id} s={s} />)}
        {box && <rect className="an-frame" x={Math.min(box[0][0], box[2][0]) - 4 * u} y={Math.min(box[0][1], box[2][1]) - 4 * u} width={Math.abs(box[2][0] - box[0][0]) + 8 * u} height={Math.abs(box[2][1] - box[0][1]) + 8 * u} strokeWidth={1.5 * u} strokeDasharray={`${5 * u} ${4 * u}`} />}
        {sel && handles(sel, measure).map(([x, y], n) => <circle key={n} className="an-handle" cx={x} cy={y} r={7 * u} strokeWidth={2 * u} />)}
        {crop && <>
          <path className="an-shade" fillRule="evenodd" d={`M0 0H${w}V${h}H0ZM${crop.x} ${crop.y}h${crop.w}v${crop.h}h${-crop.w}Z`} />
          <rect className="an-cropbox" x={crop.x} y={crop.y} width={crop.w} height={crop.h} strokeWidth={2 * u} />
          {CROP_PARTS.map((p) => { const [x, y] = cropPoint(crop, p); return <rect key={p} className="an-handle" x={x - 8 * u} y={y - 8 * u} width={16 * u} height={16 * u} rx={3 * u} strokeWidth={2 * u} />; })}
        </>}
      </svg>
    </div>
  );
});
const cropPoint = (c: Box, p: string): [number, number] => [p.includes('w') ? c.x : p.includes('e') ? c.x + c.w : c.x + c.w / 2, p.includes('n') ? c.y : p.includes('s') ? c.y + c.h : c.y + c.h / 2];

type Act = { id: number; el: HTMLElement } & (
  | { k: 'draw'; s: Shape }
  | { k: 'move' | 'pull'; from: Shape; now: Shape; x: number; y: number; i: number; tapEdits: boolean; far: boolean }
  | { k: 'erase'; ids: Set<string>; x: number; y: number }
  | { k: 'crop'; part: string; from: Box; x: number; y: number }
  | { k: 'text'; x: number; y: number }
  | { k: 'pan'; x: number; y: number });

function Annotator({ target, close }: { target: AnnotTarget; close: () => void }) {
  const { kind, pages } = target;
  const [pref, setPref] = useLocalPref('annotStyle', { color: '#dc2626', marker: '#facc15', size: 1 });
  const [mode, setModeState] = useState<Mode>(kind === 'draw' ? 'pen' : target.init?.shapes.length ? 'select' : 'arrow');
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [gone, setGone] = useState<Set<string> | null>(null);
  const [cropNow, setCropNow] = useState<Box | null>(null);
  const [edit, setEditState] = useState<Shape | null>(null);
  const editRef = useRef<Shape | null>(null);
  const setEdit = (s: Shape | null) => { editRef.current = s; setEditState(s); };
  const box = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  // ---------- Histórico ----------
  const [, bump] = useState(0);
  const hist = useRef<{ past: AnnotDoc[]; now: AnnotDoc; next: AnnotDoc[] }>({ past: [], now: target.init || { shapes: [] }, next: [] });
  const saved = useRef(hist.current.now);
  const doc = hist.current.now;
  const change = (now: AnnotDoc) => { const h = hist.current; hist.current = { past: [...h.past, h.now], now, next: [] }; bump((x) => x + 1); };
  const step = (back: boolean) => {
    commitText();
    const h = hist.current;
    const to = back ? h.past[h.past.length - 1] : h.next[0];
    if (!to) return;
    hist.current = back ? { past: h.past.slice(0, -1), now: to, next: [h.now, ...h.next] } : { past: [...h.past, h.now], now: to, next: h.next.slice(1) };
    setSelId(null);
    if (cropNow) setCropNow(to.crop || full);
    bump((x) => x + 1);
  };
  const put = (s: Shape) => { const d = hist.current.now; const at = d.shapes.findIndex((x) => x.id === s.id); change({ ...d, shapes: at < 0 ? [...d.shapes, s] : d.shapes.map((x, i) => (i === at ? s : x)) }); };
  const drop = (ids: Set<string>) => { const d = hist.current.now; change({ ...d, shapes: d.shapes.filter((x) => !ids.has(x.id)) }); };
  const isDirty = () => hist.current.now !== saved.current && (kind !== 'draw' || hist.current.now.shapes.length > 0);
  const dirty = isDirty();

  // ---------- Medidas ----------
  const full: Box = useMemo(() => ({ x: 0, y: 0, w: pages[0].w, h: pages[0].h }), [pages]);
  const view = cropNow ? full : doc.crop || full;
  const pad = size.w < 700 ? 16 : 48;
  const widest = useMemo(() => Math.max(...pages.map((p) => p.w)), [pages]);
  const fit = kind === 'pdf' ? Math.min(size.w - pad, 1000) / widest : Math.min((size.w - pad) / view.w, (size.h - pad) / view.h);
  const scale = Math.max(0.01, fit) * zoom;
  useLayoutEffect(() => {
    const el = scroller.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  /** Amplia mantendo no sítio o ponto que está debaixo dos dedos (ou do rato). */
  const zoomTo = (z: number, cx?: number, cy?: number) => {
    const el = scroller.current!;
    const r = el.getBoundingClientRect();
    const [x, y] = [cx ?? r.left + r.width / 2, cy ?? r.top + r.height / 2];
    const list = Array.from(el.querySelectorAll<HTMLElement>('.an-page'));
    const page = list.find((p) => p.getBoundingClientRect().bottom >= y) || list[list.length - 1];
    const a = page.getBoundingClientRect();
    const [fx, fy] = [(x - a.left) / a.width, (y - a.top) / a.height];
    flushSync(() => setZoom(Math.max(1, Math.min(8, z))));
    const b = page.getBoundingClientRect();
    el.scrollLeft += b.left + fx * b.width - x;
    el.scrollTop += b.top + fy * b.height - y;
  };

  // ---------- Ferramentas ----------
  const setMode = (m: Mode) => {
    commitText();
    if (mode === 'crop' && m !== 'crop') applyCrop();
    if (m === 'crop') { setCropNow(hist.current.now.crop || full); setZoom(1); }
    if (m !== 'select') setSelId(null);
    setModeState(m);
  };
  const applyCrop = () => {
    if (!cropNow) return;
    const crop = cleanCrop(cropNow, full.w, full.h);
    if (JSON.stringify(crop) !== JSON.stringify(hist.current.now.crop)) change({ ...hist.current.now, crop });
    setCropNow(null);
  };
  const sel = (draft && draft.id === selId ? draft : doc.shapes.find((s) => s.id === selId)) || null;
  const picked = edit || sel; // o que a cor e a espessura mudam
  const styled: Tool = picked ? picked.t : mode === 'marker' || mode === 'text' ? mode : 'pen';
  const color = picked ? picked.c : styled === 'marker' ? pref.marker : pref.color;
  const widths = sizesOf(kind, styled);
  const restyle = (v: { c: string } | { w: number }) => { if (editRef.current) setEdit({ ...editRef.current, ...v }); else if (sel) put({ ...sel, ...v }); };
  const setColor = (c: string) => { setPref({ ...pref, [styled === 'marker' ? 'marker' : 'color']: c }); if (picked && picked.c !== c) restyle({ c }); };
  const setWidth = (n: number) => { setPref({ ...pref, size: n }); if (picked && picked.w !== widths[n]) restyle({ w: widths[n] }); };

  // ---------- Texto ----------
  const editText = (s: Shape) => {
    flushSync(() => { setSelId(null); setEdit(s); }); // o teclado do iPhone só abre se o foco for dado no próprio toque
    area.current?.focus({ preventScroll: true });
    area.current?.setSelectionRange(s.s?.length || 0, s.s?.length || 0);
  };
  function commitText() {
    const s = editRef.current;
    if (!s) return;
    setEdit(null);
    const text = (s.s || '').replace(/\s+$/, '');
    const old = hist.current.now.shapes.find((x) => x.id === s.id);
    if (!text) { if (old) drop(new Set([s.id])); return; }
    if (old?.s !== text || old.c !== s.c || old.w !== s.w) put({ ...s, s: text });
    setModeState('select');
    setSelId(s.id);
  }

  // ---------- Fechar e guardar ----------
  const pushed = useRef(false);
  const finish = (fromHistory = false) => {
    if (pushed.current && !fromHistory) { pushed.current = false; history.back(); }
    pushed.current = false;
    close();
  };
  const leave = async (fromHistory = false) => {
    const stay = () => { if (fromHistory) history.pushState({ an: 1 }, '', location.href); };
    if (busy) return stay();
    commitText();
    if (mode === 'crop') applyCrop();
    if (isDirty() && !(await confirmDialog('Sair sem guardar o que desenhou?', { ok: 'Sair sem guardar', danger: true }))) return stay();
    finish(fromHistory);
  };
  const save = async () => {
    commitText();
    if (mode === 'crop') { applyCrop(); setModeState('select'); }
    setSelId(null);
    if (!isDirty()) return finish();
    setBusy(true);
    await new Promise((r) => setTimeout(r, 30)); // deixa aparecer «A guardar…»
    try { await target.save(hist.current.now); finish(); }
    catch (e: any) { console.warn('[anotar]', e); toast(e?.friendly || 'Não foi possível guardar. O original não foi alterado.', undefined, 7000); if (box.current) setBusy(false); }
  };

  const live = useRef(null as any);
  live.current = { mode, scale, zoom, view, sel, doc, busy, pref, cropNow, leave, step, drop, put, change, setMode, commitText, editText, zoomTo, save, dirty };

  useEffect(() => {
    try { history.pushState({ an: 1 }, '', location.href); pushed.current = true; } catch { /* sem histórico */ }
    const onPop = () => { if (pushed.current) live.current.leave(true); };
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop')) return;
      const L = live.current;
      const mod = e.ctrlKey || e.metaKey;
      const act = (fn: () => void) => { e.preventDefault(); if (!L.busy) fn(); };
      const key = e.key.toLowerCase();
      if (editRef.current) { if (e.key === 'Escape') act(() => L.commitText()); }
      else if (e.key === 'Escape') act(() => (L.sel ? setSelId(null) : L.leave()));
      else if (mod && key === 'z') act(() => L.step(!e.shiftKey));
      else if (mod && key === 'y') act(() => L.step(false));
      else if (mod && key === 's') act(() => L.dirty && L.save());
      else if (mod && (key === '+' || key === '=')) act(() => L.zoomTo(L.zoom * 1.25));
      else if (mod && key === '-') act(() => L.zoomTo(L.zoom / 1.25));
      else if ((e.key === 'Delete' || e.key === 'Backspace') && L.sel) act(() => { L.drop(new Set([L.sel.id])); setSelId(null); });
      else if (e.key.startsWith('Arrow') && L.sel) act(() => { const n = (e.shiftKey ? 10 : 2) / L.scale; L.put(moved(L.sel, key === 'arrowleft' ? -n : key === 'arrowright' ? n : 0, key === 'arrowup' ? -n : key === 'arrowdown' ? n : 0)); });
      else if (e.key === 'Tab' && box.current) {
        const items = Array.from(box.current.querySelectorAll<HTMLElement>('button:not([disabled])')).filter((x) => x.offsetParent);
        const i = items.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey ? i <= 0 : i === items.length - 1 || i < 0) { e.preventDefault(); items[e.shiftKey ? items.length - 1 : 0]?.focus(); }
      }
      e.stopImmediatePropagation(); // os atalhos da nota ficam parados
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey, true);
    box.current?.focus();
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('keydown', onKey, true); };
  }, []); // eslint-disable-line

  // ---------- Rato, dedo e caneta ----------
  useEffect(() => {
    const el = scroller.current!;
    const touches = new Map<number, { x: number; y: number }>();
    let act: Act | null = null;
    let pinch: { d: number; zoom: number; x: number; y: number } | null = null;
    let penSeen = false; // com uma caneta digital, a mão pousada no ecrã só desloca
    const point = (page: HTMLElement, e: { clientX: number; clientY: number }): [number, number] => {
      const r = page.getBoundingClientRect();
      const v: Box = page.dataset.page === '0' ? live.current.view : { x: 0, y: 0, ...pages[Number(page.dataset.page)] };
      return [v.x + ((e.clientX - r.left) / r.width) * v.w, v.y + ((e.clientY - r.top) / r.height) * v.h];
    };
    const cancel = () => { act = null; setDraft(null); setGone(null); };
    const spread = () => { const [a, b] = [...touches.values()]; return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const erase = (a: Extract<Act, { k: 'erase' }>, x: number, y: number) => {
      const L = live.current;
      const p = Number(a.el.dataset.page);
      const tol = 8 / L.scale;
      const n = Math.max(1, Math.ceil(Math.hypot(x - a.x, y - a.y) / tol)); // passar depressa também apaga
      for (let i = 1; i <= n; i++) {
        const [px, py] = [a.x + ((x - a.x) * i) / n, a.y + ((y - a.y) * i) / n];
        for (;;) { const s = topAt(L.doc.shapes.filter((q: Shape) => !a.ids.has(q.id)), p, px, py, tol, measure); if (!s) break; a.ids.add(s.id); }
      }
      a.x = x; a.y = y;
      setGone(new Set(a.ids));
    };

    const down = (e: PointerEvent) => {
      const L = live.current;
      const touch = e.pointerType === 'touch';
      if (e.pointerType === 'pen') penSeen = true;
      if (touch) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (L.busy || e.button > 0) return;
      if ((e.target as HTMLElement).closest('.an-edit')) return;
      if (touch && touches.size === 2) { cancel(); pinch = { ...spread(), zoom: L.zoom }; return; }
      if (act || touches.size > 2) return;
      if (editRef.current) { e.preventDefault(); L.commitText(); return; } // o primeiro toque fora só fecha o texto
      // Ao recortar, metade das pegas fica do lado de fora da imagem
      const page = L.mode === 'crop' ? el.querySelector<HTMLElement>('.an-page') : (e.target as HTMLElement).closest<HTMLElement>('.an-page');
      if (L.mode !== 'select' && touch && penSeen) act = { id: e.pointerId, el, k: 'pan', x: e.clientX, y: e.clientY };
      else if (!page) { setSelId(null); return; }
      else {
        const [x, y] = point(page, e);
        const p = Number(page.dataset.page);
        const tol = (touch ? 16 : 7) / L.scale;
        const base = { id: e.pointerId, el: page };
        const size = (t: Tool) => sizesOf(kind, t)[L.pref.size] ?? sizesOf(kind, t)[1];
        const mk = (t: Tool, pts: number[]): Shape => ({ id: uid(), p, t, c: t === 'marker' ? L.pref.marker : L.pref.color, w: size(t), pts });
        if (L.mode === 'crop') {
          const c: Box = L.cropNow;
          const near = CROP_PARTS.map((q) => { const [cx, cy] = cropPoint(c, q); return { q, d: Math.hypot(cx - x, cy - y) }; }).sort((a, b) => a.d - b.d)[0];
          act = { ...base, k: 'crop', part: near.d < 26 / L.scale ? near.q : 'move', from: c, x, y };
        } else if (L.mode === 'select') {
          const i = L.sel && L.sel.p === p ? handles(L.sel, measure).findIndex(([hx, hy]) => Math.hypot(hx - x, hy - y) <= Math.max(tol, 12 / L.scale)) : -1;
          const hit = i >= 0 ? L.sel : topAt(L.doc.shapes, p, x, y, tol, measure);
          setSelId(hit?.id || null);
          if (!hit) return; // sem nada por baixo, o dedo rola a página
          act = { ...base, k: i >= 0 ? 'pull' : 'move', from: hit, now: hit, x, y, i, tapEdits: hit.t === 'text' && L.sel?.id === hit.id, far: false };
        } else if (L.mode === 'eraser') { act = { ...base, k: 'erase', ids: new Set(), x, y }; erase(act, x, y); }
        else if (L.mode === 'text') act = { ...base, k: 'text', x, y };
        else { act = { ...base, k: 'draw', s: mk(L.mode, L.mode === 'pen' || L.mode === 'marker' ? [x, y] : [x, y, x, y]) }; setDraft(act.s); }
      }
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch { /* ponteiro já largado */ }
    };
    const move = (e: PointerEvent) => {
      const L = live.current;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size >= 2) {
        const s = spread();
        el.scrollLeft -= s.x - pinch.x; el.scrollTop -= s.y - pinch.y;
        pinch.x = s.x; pinch.y = s.y;
        L.zoomTo((pinch.zoom * s.d) / pinch.d, s.x, s.y);
        return;
      }
      if (!act || act.id !== e.pointerId) return;
      if (act.k === 'pan') { el.scrollLeft -= e.clientX - act.x; el.scrollTop -= e.clientY - act.y; act.x = e.clientX; act.y = e.clientY; return; }
      const [x, y] = point(act.el, e);
      if (act.k === 'draw') {
        const s = act.s;
        if (s.t === 'pen' || s.t === 'marker') {
          const all = e.getCoalescedEvents?.() || [];
          const pts = [...s.pts];
          for (const q of all.length ? all : [e]) {
            const [qx, qy] = point(act.el, q);
            if (Math.hypot(qx - pts[pts.length - 2], qy - pts[pts.length - 1]) > 1.2 / L.scale) pts.push(qx, qy);
          }
          act.s = e.shiftKey ? { ...s, pts: [pts[0], pts[1], x, y] } : { ...s, pts };
        } else {
          let [dx, dy] = [x - s.pts[0], y - s.pts[1]];
          if (e.shiftKey) { // direito, quadrado ou redondo
            if (s.t === 'line' || s.t === 'arrow') { const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), d = Math.hypot(dx, dy); [dx, dy] = [d * Math.cos(a), d * Math.sin(a)]; }
            else { const d = Math.max(Math.abs(dx), Math.abs(dy)); [dx, dy] = [Math.sign(dx || 1) * d, Math.sign(dy || 1) * d]; }
          }
          act.s = { ...s, pts: [s.pts[0], s.pts[1], s.pts[0] + dx, s.pts[1] + dy] };
        }
        setDraft(act.s);
      } else if (act.k === 'move' || act.k === 'pull') {
        if (!act.far && Math.hypot(x - act.x, y - act.y) * L.scale < 4) return;
        act.far = true;
        act.now = act.k === 'move' ? moved(act.from, x - act.x, y - act.y) : pulled(act.from, act.i, x, y, measure);
        setDraft(act.now);
      } else if (act.k === 'erase') erase(act, x, y);
      else if (act.k === 'crop') setCropNow(pullCrop(act.from, act.part, x - act.x, y - act.y, full.w, full.h));
    };
    const up = (e: PointerEvent) => {
      const L = live.current;
      touches.delete(e.pointerId);
      if (pinch) { if (!touches.size) pinch = null; return; }
      const a = act;
      if (!a || a.id !== e.pointerId) return;
      cancel();
      if (e.type === 'pointercancel') { if (a.k === 'crop') setCropNow(a.from); return; }
      if (a.k === 'draw') {
        const s = a.s;
        if (s.t === 'pen' || s.t === 'marker') L.put({ ...s, pts: simplify(s.pts, 0.6 / L.scale) });
        else if (Math.hypot(s.pts[2] - s.pts[0], s.pts[3] - s.pts[1]) * L.scale > 6) L.put({ ...s, pts: s.pts.map((v) => Math.round(v * 100) / 100) });
      } else if (a.k === 'move' || a.k === 'pull') { if (a.far) L.put(a.now); else if (a.tapEdits) L.editText(a.from); }
      else if (a.k === 'erase') { if (a.ids.size) L.drop(a.ids); }
      else if (a.k === 'text') {
        const p = Number(a.el.dataset.page);
        const hit = topAt(L.doc.shapes.filter((s: Shape) => s.t === 'text'), p, a.x, a.y, 4 / L.scale, measure);
        const w = sizesOf(kind, 'text')[L.pref.size] ?? sizesOf(kind, 'text')[1];
        L.editText(hit || { id: uid(), p, t: 'text', c: L.pref.color, w, s: '', pts: [Math.round(a.x), Math.round(a.y - w * 0.7)] });
      }
    };
    const hold = (e: TouchEvent) => { if (act || pinch || e.touches.length > 1) e.preventDefault(); }; // senão o browser rolava ou ampliava a página
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); live.current.zoomTo(live.current.zoom * Math.exp(-e.deltaY * 0.008), e.clientX, e.clientY); };
    const noMenu = (e: Event) => { if (!(e.target as HTMLElement).closest('.an-edit')) e.preventDefault(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('touchstart', hold, { passive: false });
    el.addEventListener('touchmove', hold, { passive: false });
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', noMenu);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchstart', hold);
      el.removeEventListener('touchmove', hold);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', noMenu);
    };
  }, []); // eslint-disable-line

  // ---------- Página a página ----------
  const shown = useMemo(() => {
    const out: Shape[][] = pages.map(() => []);
    for (const s of doc.shapes) if (!gone?.has(s.id)) out[s.p]?.push(s);
    return out;
  }, [doc, gone, pages]);
  const withDraft = (i: number) => {
    if (!draft || draft.p !== i) return shown[i];
    return shown[i].some((s) => s.id === draft.id) ? shown[i].map((s) => (s.id === draft.id ? draft : s)) : [...shown[i], draft];
  };
  const editBox = edit && textBox({ ...edit, s: edit.s || ' ' }, measure);
  const views = useMemo<Box[]>(() => pages.map((p) => ({ x: 0, y: 0, ...p })), [pages]);
  const at = edit?.p === 0 ? view : views[0];
  const tools = TOOLS.filter((t) => t.id !== 'crop' || kind === 'image');
  const hint = mode === 'crop' ? 'Puxe os cantos.' : mode === 'text' ? 'Toque onde quer escrever.' : mode === 'eraser' ? 'Passe por cima para apagar.' : mode === 'select' ? 'Toque numa anotação para a mudar.' : matchMedia('(pointer: coarse)').matches ? 'Dois dedos ampliam.' : 'Ctrl + roda do rato amplia.';

  return (
    <div className={'an an-' + mode} role="dialog" aria-modal="true" aria-label={target.title} tabIndex={-1} ref={box}>
      <header className="pp-bar">
        <button className="btn" onClick={() => leave()} disabled={busy}>{dirty ? 'Cancelar' : 'Fechar'}</button>
        <div className="pp-title"><strong>{target.title}</strong><small aria-live="polite">{busy ? 'A guardar…' : hint}</small></div>
        <button className="icon-btn" onClick={() => step(true)} disabled={!hist.current.past.length || busy} title="Anular (Ctrl+Z)" aria-label="Anular"><Icon name="undo" size={17} /></button>
        <button className="icon-btn" onClick={() => step(false)} disabled={!hist.current.next.length || busy} title="Refazer (Ctrl+Y)" aria-label="Refazer"><Icon name="redo" size={17} /></button>
        <button className="btn primary" onClick={save} disabled={(!dirty && !edit && !cropNow) || busy}>Guardar</button>
      </header>
      {target.warning && <p className="pp-note an-note">{target.warning}</p>}
      <div className="an-body" ref={scroller}>
        <div className="an-sheet">
          {size.w > 0 && pages.map((p, i) => (
            <div key={i} className="an-hold">
              <PageView i={i} w={p.w} h={p.h} view={i ? views[i] : view} scale={scale} shapes={withDraft(i)} sel={sel?.p === i ? sel : null} crop={i ? null : cropNow}
                editing={edit?.p === i ? edit.id : null} background={target.background} root={scroller} />
              {edit?.p === i && editBox && (
                <textarea ref={area} className="an-edit" value={edit.s} rows={(edit.s || '').split('\n').length} aria-label="Texto da anotação" autoCapitalize="sentences"
                  onChange={(e) => setEdit({ ...edit, s: e.target.value })} onBlur={() => commitText()}
                  style={{ left: (edit.pts[0] - at.x) * scale, top: (edit.pts[1] - at.y) * scale, color: edit.c, fontFamily: FONT, lineHeight: LINE, transform: `scale(${(edit.w * scale) / 16})`, width: (editBox.w * 16) / edit.w + 14 }} />
              )}
            </div>
          ))}
        </div>
      </div>
      <footer className="an-foot" onMouseDown={(e) => e.preventDefault() /* o texto aberto não perde o foco ao escolher a cor */}>
        <div className="an-tools" role="toolbar" aria-label="Ferramentas">
          {tools.map((t) => <button key={t.id} className={'an-tool' + (mode === t.id ? ' on' : '')} aria-pressed={mode === t.id} aria-label={t.label} title={t.label} disabled={busy} onClick={() => setMode(t.id)}><Icon name={t.icon} size={19} /><span>{t.label}</span></button>)}
        </div>
        <div className="an-style">
          {mode === 'crop' ? <>
            <button className="btn small" onClick={() => setCropNow(full)} disabled={busy}>Imagem inteira</button>
            <button className="btn small primary" onClick={() => setMode('select')} disabled={busy}>Aplicar recorte</button>
          </> : <>
            {COLORS.map(([name, c]) => <button key={c} className={'an-color' + (color === c ? ' on' : '')} style={{ background: c }} aria-label={name} title={name} aria-pressed={color === c} disabled={busy || mode === 'eraser'} onClick={() => setColor(c)} />)}
            <span className="an-gap" />
            {widths.map((w, n) => <button key={n} className={'an-size' + ((picked ? picked.w === w : pref.size === n) ? ' on' : '')} aria-label={['Fino', 'Médio', 'Grosso'][n]} title={['Fino', 'Médio', 'Grosso'][n]} disabled={busy || mode === 'eraser'} onClick={() => setWidth(n)}><i style={{ width: 5 + n * 5, height: 5 + n * 5 }} /></button>)}
            <button className="an-size an-del" style={{ visibility: sel ? undefined : 'hidden' }} onClick={() => { if (sel) drop(new Set([sel.id])); setSelId(null); }} aria-label="Apagar esta anotação" title="Apagar (Del)"><Icon name="trash" size={17} /></button>
          </>}
          <span className="an-zoom">
            <button className="icon-btn" onClick={() => zoomTo(zoom / 1.4)} disabled={zoom <= 1} aria-label="Reduzir" title="Reduzir (Ctrl −)">−</button>
            <button className="icon-btn" onClick={() => zoomTo(zoom * 1.4)} disabled={zoom >= 8} aria-label="Ampliar" title="Ampliar (Ctrl +)">+</button>
          </span>
        </div>
      </footer>
    </div>
  );
}
