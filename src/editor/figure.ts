// Imagem com legenda (figure + figcaption). A legenda é pesquisável e pode ser preenchida automaticamente.
import { Image, type ImageOptions } from '@tiptap/extension-image';
import { db } from '../lib/db';
import { openFileViewer, prefersInAppViewer } from '../lib/viewer';

export const CaptionedImage = Image.extend<ImageOptions & { noteId?: string }>({
  addOptions() { return { ...this.parent!(), noteId: undefined }; },
  addAttributes() {
    return {
      ...this.parent?.(),
      // Rotação em graus (0, 90, 180, 270), no sentido dos ponteiros do relógio
      rotate: {
        default: 0,
        parseHTML: (el) => normRot(Number(el.getAttribute('data-rotate')) || 0),
        renderHTML: (attrs) => (normRot(attrs.rotate) ? { 'data-rotate': String(normRot(attrs.rotate)) } : {}),
      },
      // Texto à volta: a imagem encosta a um dos lados
      float: {
        default: null,
        parseHTML: (el) => normFloat(el.getAttribute('data-float')),
        renderHTML: (attrs) => (normFloat(attrs.float) ? { 'data-float': attrs.float } : {}),
      },
      caption: {
        default: '',
        parseHTML: (el) => el.closest('figure')?.querySelector('figcaption')?.textContent || el.getAttribute('data-caption') || '',
        renderHTML: () => ({}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'figure[data-type="image"] img[src]' }, { tag: 'img[src]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const img: any = ['img', { ...HTMLAttributes, alt: node.attrs.caption || HTMLAttributes.alt || '' }];
    if (!node.attrs.caption) return img;
    return ['figure', { 'data-type': 'image', ...(normFloat(node.attrs.float) ? { 'data-float': node.attrs.float } : {}) }, img, ['figcaption', {}, node.attrs.caption]];
  },
  addNodeView() {
    const { noteId } = this.options;
    return ({ node, editor, getPos }) => {
      const fig = document.createElement('figure');
      fig.className = 'img-figure';
      fig.dataset.type = 'image';
      const img = document.createElement('img');
      img.src = node.attrs.src;
      img.alt = node.attrs.caption || node.attrs.alt || '';
      // Moldura com pega no canto para alterar o tamanho (a altura acompanha a proporção)
      const wrap = document.createElement('span');
      wrap.className = 'img-wrap';
      const grip = document.createElement('span');
      grip.className = 'media-resize-corner';
      grip.title = 'Arraste para alterar o tamanho (duplo clique: tamanho original)';
      // Largura pedida (atributo width) = largura da caixa visível, já rodada
      let boxWidth: number | null = Number(node.attrs.width) || null;
      const floating = () => fig.isConnected && getComputedStyle(fig).float !== 'none'; // no telemóvel a imagem ocupa a largura toda
      const room = () => (floating() ? (fig.parentElement?.clientWidth || 0) * (boxWidth ? 0.75 : 0.45) : fig.clientWidth);
      const layout = () => {
        const f = normFloat(node.attrs.float);
        if (f) fig.dataset.float = f; else delete fig.dataset.float;
        fig.classList.toggle('sized', !!boxWidth);
        const q = normRot(node.attrs.rotate);
        wrap.dataset.rotate = String(q);
        if (q === 0 || q === 180) {
          Object.assign(img.style, { width: boxWidth ? boxWidth + 'px' : '', height: '', maxWidth: '', transform: q ? 'rotate(180deg)' : '', transformOrigin: '' });
          Object.assign(wrap.style, { width: '', height: '' });
          return;
        }
        // 90° ou 270°: a imagem fica deitada, por isso a caixa troca largura e altura
        const nw = img.naturalWidth, nh = img.naturalHeight;
        if (!nw || !nh) return; // ainda a carregar: volta a ser chamado no 'load'
        const avail = room() || nh;
        const bw = Math.min(boxWidth || nh, avail);
        const bh = Math.round((bw * nw) / nh);
        Object.assign(img.style, {
          width: bh + 'px', height: bw + 'px', maxWidth: 'none', transformOrigin: 'top left',
          transform: q === 90 ? 'rotate(90deg) translateY(-100%)' : 'rotate(-90deg) translateX(-100%)',
        });
        Object.assign(wrap.style, { width: bw + 'px', height: bh + 'px' });
      };
      const applyWidth = (w: number | null) => { boxWidth = w; layout(); };
      img.addEventListener('load', layout);
      const resizeObs = new ResizeObserver(() => { if (normRot(node.attrs.rotate) % 180) layout(); });
      resizeObs.observe(fig);
      layout();
      const saveWidth = (w: number | null) => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        const cur = editor.state.doc.nodeAt(pos);
        if (cur) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, width: w, height: null }));
      };
      grip.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable) return;
        e.preventDefault();
        e.stopPropagation();
        grip.setPointerCapture(e.pointerId);
        const startX = e.clientX;
        const w0 = wrap.getBoundingClientRect().width;
        const side = floating() && normFloat(node.attrs.float) === 'right' ? -1 : 1; // encostada à direita, cresce para a esquerda
        const maxW = floating() ? (fig.parentElement?.clientWidth || w0) * 0.75 : fig.clientWidth || w0;
        let w: number | null = Number(node.attrs.width) || null;
        wrap.classList.add('resizing');
        const move = (ev: PointerEvent) => {
          const nw = Math.round(Math.min(maxW, Math.max(60, w0 + side * (ev.clientX - startX))));
          w = nw;
          applyWidth(nw);
        };
        const up = () => {
          grip.removeEventListener('pointermove', move);
          grip.removeEventListener('pointerup', up);
          grip.removeEventListener('pointercancel', up);
          wrap.classList.remove('resizing');
          saveWidth(w);
        };
        grip.addEventListener('pointermove', move);
        grip.addEventListener('pointerup', up);
        grip.addEventListener('pointercancel', up);
      });
      grip.addEventListener('dblclick', (e) => { e.preventDefault(); applyWidth(null); saveWidth(null); });
      // Abrir a imagem em ecrã inteiro (com botão de fechar): um toque no telemóvel, duplo clique no computador
      const openFull = () => {
        const src = String(node.attrs.src || '');
        const id = src.match(/\/api\/file\?id=([A-Za-z0-9_-]+)/)?.[1];
        const name = node.attrs.caption || node.attrs.alt || 'Imagem';
        const rotate = normRot(node.attrs.rotate);
        openFileViewer(id ? { id, name, mime: 'image/*', rotate } : { id: '', name, mime: 'image/*', url: src, rotate });
      };
      img.addEventListener('click', () => { if (prefersInAppViewer()) openFull(); });
      img.addEventListener('dblclick', (e) => { e.preventDefault(); openFull(); });
      img.title = 'Duplo clique para ver em ecrã inteiro';
      wrap.append(img, grip);
      const cap = document.createElement('input');
      cap.className = 'img-caption';
      cap.placeholder = 'Adicionar legenda…';
      cap.value = node.attrs.caption || '';
      const auto = document.createElement('button');
      auto.type = 'button';
      auto.className = 'img-autocap';
      auto.textContent = '✨ Legenda automática';
      auto.title = 'Preencher a legenda com o texto reconhecido na imagem (ou o nome do ficheiro)';
      const setCaption = (v: string) => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, caption: v }));
      };
      cap.onchange = () => setCaption(cap.value.trim());
      cap.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); cap.blur(); } e.stopPropagation(); };
      auto.onclick = async () => {
        const id = String(node.attrs.src).match(/id=([A-Za-z0-9_-]+)/)?.[1];
        const f = id ? await db.files.get(id) : undefined;
        const ocr = (f?.ocrText || '').replace(/\s+/g, ' ').trim();
        const text = ocr ? ocr.slice(0, 140) + (ocr.length > 140 ? '…' : '') : (f?.name || '').replace(/\.[a-z0-9]+$/i, '');
        if (!text) { auto.textContent = 'Sem texto reconhecido'; return; }
        cap.value = text;
        setCaption(text);
      };
      const rot = document.createElement('button');
      rot.type = 'button';
      rot.className = 'img-autocap img-rotate';
      rot.textContent = '↻ Rodar';
      rot.title = 'Rodar 90° para a direita';
      rot.onclick = () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null) return;
        const cur = editor.state.doc.nodeAt(pos);
        if (cur) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...cur.attrs, rotate: normRot(cur.attrs.rotate + 90) }));
      };
      const flo = document.createElement('button');
      flo.type = 'button';
      flo.className = 'img-autocap img-float';
      const paintFloat = () => {
        const f = normFloat(node.attrs.float);
        flo.textContent = f === 'right' ? '◨ À direita' : f === 'left' ? '◧ À esquerda' : '◨ Texto à volta';
        flo.title = f === 'right' ? 'Passar a imagem para a esquerda' : f === 'left' ? 'Voltar a ter a imagem sozinha na linha' : 'Pôr a imagem à direita, com o texto à volta';
      };
      paintFloat();
      flo.onclick = () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        const cur = pos == null ? null : editor.state.doc.nodeAt(pos);
        if (!cur) return;
        const f = normFloat(cur.attrs.float);
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos!, undefined, { ...cur.attrs, float: f === 'right' ? 'left' : f === 'left' ? null : 'right' }));
      };
      const ann = document.createElement('button');
      ann.type = 'button';
      ann.className = 'img-autocap img-annotate';
      ann.textContent = '✎ Anotar';
      ann.title = 'Desenhar, escrever, pôr setas ou recortar';
      ann.onclick = async () => {
        const pos = typeof getPos === 'function' ? getPos() : null;
        if (pos == null || !editor.isEditable) return;
        ann.disabled = true;
        try { const { annotateImage } = await import('./annotate'); await annotateImage(editor, pos, noteId); } finally { ann.disabled = false; }
      };
      const bar = document.createElement('div');
      bar.className = 'img-capbar';
      const tools = document.createElement('span'); // com texto à volta, os botões ficam sobre a imagem
      tools.className = 'img-tools';
      tools.append(ann, rot, flo, auto);
      bar.append(cap, tools);
      if (!editor.isEditable) { cap.readOnly = true; ann.remove(); auto.remove(); rot.remove(); flo.remove(); grip.remove(); if (!cap.value) bar.style.display = 'none'; }
      fig.append(wrap, bar);
      img.addEventListener('error', () => explainBrokenImage(img, fig));
      img.addEventListener('load', () => fig.querySelector('.img-broken')?.remove());
      return {
        dom: fig,
        stopEvent: (e) => bar.contains(e.target as globalThis.Node) || e.target === grip,
        ignoreMutation: () => true,
        destroy: () => resizeObs.disconnect(),
        update: (n) => {
          if (n.type.name !== node.type.name) return false;
          node = n;
          if (img.getAttribute('src') !== n.attrs.src) img.src = n.attrs.src;
          applyWidth(Number(n.attrs.width) || null); // também volta a aplicar a rotação
          paintFloat();
          if (document.activeElement !== cap) cap.value = n.attrs.caption || '';
          return true;
        },
      };
    };
  },
});

/** Quando uma imagem não abre: tenta de novo sem a cache local e, se falhar, mostra porquê. */
async function explainBrokenImage(img: HTMLImageElement, fig: HTMLElement) {
  if (img.dataset.retried !== '1') {
    const id = img.src.match(/\/api\/file\?id=([A-Za-z0-9_-]+)/)?.[1];
    if (id) {
      img.dataset.retried = '1';
      // Uma cópia estragada na cache local impede a imagem de aparecer: apaga-a e pede de novo ao servidor
      await caches.open('flynotes-files').then((c) => c.delete('/api/file?id=' + id)).catch(() => {});
      img.src = '/api/file?id=' + id + '&r=' + Date.now();
      return;
    }
  }
  if (fig.querySelector('.img-broken')) return;
  const box = document.createElement('div');
  box.className = 'img-broken';
  box.contentEditable = 'false';
  box.textContent = 'Não foi possível mostrar esta imagem. A verificar…';
  fig.prepend(box);
  let why = '';
  try {
    const r = await fetch(img.src, { cache: 'no-store' });
    const type = r.headers.get('content-type') || '?';
    const buf = new Uint8Array(await r.arrayBuffer());
    const head = Array.from(buf.slice(0, 16));
    const ascii = String.fromCharCode(...head.map((b) => (b >= 32 && b < 127 ? b : 46)));
    const kind = head[0] === 0xff && head[1] === 0xd8 ? 'JPEG' : ascii.startsWith('.PNG') ? 'PNG' : ascii.startsWith('GIF8') ? 'GIF'
      : ascii.slice(4, 12).match(/ftyp(heic|heix|mif1|hevc)/) ? 'HEIC' : ascii.startsWith('%PDF') ? 'PDF' : ascii.startsWith('RIFF') ? 'WEBP'
      : /^\s*[{<]/.test(ascii) ? 'texto' : 'desconhecido';
    why = r.ok
      ? `O servidor enviou ${buf.length < 1024 ? buf.length + ' bytes' : (buf.length / 1024).toFixed(0) + ' KB'} do tipo "${type}", com conteúdo ${kind}.` + (kind === 'HEIC' ? ' As fotografias HEIC (iPhone) só abrem no Safari.' : '')
      : `O servidor respondeu ${r.status}.`;
  } catch (e: any) {
    why = 'Sem ligação ao servidor.';
  }
  box.textContent = 'Não foi possível mostrar esta imagem. ' + why;
}

export const normFloat = (v: unknown): 'left' | 'right' | null => (v === 'left' || v === 'right' ? v : null);

/** Normaliza uma rotação para 0, 90, 180 ou 270. */
export function normRot(v: unknown): 0 | 90 | 180 | 270 {
  const n = Math.round((Number(v) || 0) / 90) * 90;
  return ((((n % 360) + 360) % 360) as 0 | 90 | 180 | 270);
}
