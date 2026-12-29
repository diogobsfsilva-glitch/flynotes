// Comandos com «/»: escrever /tabela, /destaque ou /imagem para inserir sem ir aos menus. A estrela põe um comando no topo.
import { Extension, type Editor } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';
import { CALLOUTS } from './blocks';

export interface SlashItem {
  id: string;
  label: string;
  icon: string;
  group: string;
  /** Outras palavras por que se pode procurar. */
  words?: string;
  /** Só aparece quando se escreve alguma coisa. */
  hidden?: boolean;
  run: (editor: Editor) => void;
}
export interface SlashActions {
  onImage: () => void; onFile: () => void; onCamera: () => void; onAudio: () => void; onDictate: () => void;
  onNoteLink: () => void; onDrawing: () => void; onTask: () => void; onEvent: () => void;
}

const c = (e: Editor) => e.chain().focus();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function slashItems(actions: () => SlashActions): SlashItem[] {
  const act = (k: keyof SlashActions) => () => actions()[k]();
  return [
    { id: 'h1', label: 'Título 1', icon: 'H1', group: 'Texto', words: 'titulo cabecalho heading', run: (e) => c(e).setHeading({ level: 1 }).run() },
    { id: 'h2', label: 'Título 2', icon: 'H2', group: 'Texto', words: 'titulo cabecalho heading', run: (e) => c(e).setHeading({ level: 2 }).run() },
    { id: 'h3', label: 'Título 3', icon: 'H3', group: 'Texto', words: 'titulo cabecalho heading', run: (e) => c(e).setHeading({ level: 3 }).run() },
    { id: 'texto', label: 'Texto normal', icon: 'T', group: 'Texto', words: 'paragrafo', run: (e) => c(e).setParagraph().run() },
    { id: 'verificacao', label: 'Lista de verificação', icon: '☑', group: 'Listas', words: 'caixas checklist todo afazeres', run: (e) => c(e).toggleTaskList().run() },
    { id: 'marcas', label: 'Lista com marcas', icon: '•', group: 'Listas', words: 'pontos bullets', run: (e) => c(e).toggleBulletList().run() },
    { id: 'numerada', label: 'Lista numerada', icon: '1.', group: 'Listas', words: 'numeros', run: (e) => c(e).toggleOrderedList().run() },
    { id: 'destaque', label: 'Caixa de destaque', icon: '💡', group: 'Blocos', words: 'callout realce caixa', run: (e) => c(e).setCallout('ideia').run() },
    ...CALLOUTS.slice(1).map((k): SlashItem => ({ id: 'destaque-' + k.kind, label: `Destaque: ${k.label.toLowerCase()}`, icon: k.icon, group: 'Blocos', words: k.label, hidden: true, run: (e) => c(e).setCallout(k.kind).run() })),
    { id: 'seccao', label: 'Secção que abre e fecha', icon: '▸', group: 'Blocos', words: 'secao toggle esconder recolher expandir', run: (e) => c(e).setSection().run() },
    { id: 'tabela', label: 'Tabela', icon: '▦', group: 'Blocos', words: 'table grelha', run: (e) => c(e).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { id: 'citacao', label: 'Citação', icon: '❝', group: 'Blocos', words: 'quote', run: (e) => c(e).toggleBlockquote().run() },
    { id: 'codigo', label: 'Bloco de código', icon: '</>', group: 'Blocos', words: 'code', run: (e) => c(e).toggleCodeBlock().run() },
    { id: 'linha', label: 'Linha divisória', icon: '—', group: 'Blocos', words: 'separador divisor', run: (e) => c(e).setHorizontalRule().run() },
    { id: 'pagina', label: 'Quebra de página', icon: '⤓', group: 'Blocos', words: 'pdf imprimir nova folha', run: (e) => c(e).setPageBreak().run() },
    { id: 'imagem', label: 'Imagem', icon: '🖼️', group: 'Inserir', words: 'foto fotografia', run: act('onImage') },
    { id: 'ficheiro', label: 'Ficheiro / PDF', icon: '📎', group: 'Inserir', words: 'anexo documento video', run: act('onFile') },
    { id: 'digitalizar', label: 'Fotografia / digitalizar', icon: '📷', group: 'Inserir', words: 'camara scan foto', run: act('onCamera') },
    { id: 'desenho', label: 'Desenho', icon: '✏️', group: 'Inserir', words: 'desenhar esboco caneta mao sketch rabisco', run: act('onDrawing') },
    { id: 'audio', label: 'Gravação de áudio', icon: '🎙️', group: 'Inserir', words: 'voz gravar microfone', run: act('onAudio') },
    { id: 'ditado', label: 'Ditado', icon: '🗣️', group: 'Inserir', words: 'voz falar', run: act('onDictate') },
    { id: 'ligacao', label: 'Ligação para nota', icon: '🔗', group: 'Inserir', words: 'link', run: act('onNoteLink') },
    { id: 'hoje', label: 'Data de hoje', icon: '📅', group: 'Inserir', words: 'dia', run: (e) => c(e).insertContent([{ type: 'dateMention', attrs: { date: today() } }, { type: 'text', text: ' ' }]).run() },
    { id: 'hora', label: 'Data e hora', icon: '🕑', group: 'Inserir', words: 'agora', run: (e) => c(e).insertContent(new Date().toLocaleString('pt-PT', { dateStyle: 'long', timeStyle: 'short' }) + ' ').run() },
    { id: 'tarefa', label: 'Tarefa', icon: '✔️', group: 'Inserir', words: 'task prazo', run: act('onTask') },
    { id: 'lembrete', label: 'Lembrete / evento', icon: '🔔', group: 'Inserir', words: 'aviso alarme calendario', run: act('onEvent') },
  ];
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Sem texto: favoritos e depois tudo por grupos. Com texto: o que começa por ele, primeiro no nome e depois nas outras palavras. */
export function filterSlash(all: SlashItem[], query: string, favs: string[]): SlashItem[] {
  const q = norm(query.trim());
  const isFav = (i: SlashItem) => favs.includes(i.id);
  if (!q) return [...favs.flatMap((id) => all.filter((i) => i.id === id)).map((i) => ({ ...i, group: 'Favoritos' })), ...all.filter((i) => !i.hidden && !isFav(i))];
  const rank = (i: SlashItem) => {
    const label = norm(i.label);
    if (label.startsWith(q) || label.replace(/\s/g, '').startsWith(q)) return 0;
    if (label.split(/[\s/:]+/).some((w) => w.startsWith(q))) return 1;
    if (norm(i.words || '').split(' ').some((w) => w.startsWith(q))) return 2;
    return 9;
  };
  return all.map((i) => ({ i, r: rank(i) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || Number(isFav(b.i)) - Number(isFav(a.i))).map((x) => x.i).slice(0, 9);
}

export interface SlashOptions {
  actions: () => SlashActions;
  favourites: () => Promise<string[]>;
  toggleFavourite: (id: string) => Promise<string[]>;
}

export const SlashCommands = Extension.create<SlashOptions>({
  name: 'slashCommands',
  addOptions() { return { actions: () => ({}) as SlashActions, favourites: async () => [], toggleFavourite: async () => [] }; },
  addProseMirrorPlugins() {
    const { favourites, toggleFavourite, actions } = this.options;
    const all = slashItems(actions);
    let favs: string[] = [];
    return [
      Suggestion<SlashItem>({
        editor: this.editor,
        char: '/',
        allowSpaces: true, // «/título 2»
        pluginKey: new PluginKey('slashCommands'),
        allow: ({ editor, state, range }) => editor.isEditable && ['paragraph', 'heading'].includes(state.doc.resolve(range.from).parent.type.name) && !editor.isActive('code'),
        items: () => [], // a lista é calculada na hora (em «show»), para um Enter rápido nunca apanhar a lista vazia
        command: ({ editor, range, props }) => { editor.chain().focus().deleteRange(range).run(); props.run(editor); },
        render: () => {
          let el: HTMLDivElement | null = null;
          let list: SlashItem[] = [];
          let query = '';
          let sel = 0;
          let rect: DOMRect | null | undefined;
          let pick: ((p: SlashItem) => void) | null = null;
          const draw = () => {
            if (!el) return;
            el.replaceChildren();
            el.style.display = list.length ? '' : 'none';
            let group = '';
            list.forEach((it, i) => {
              if (!query && it.group !== group) {
                group = it.group;
                const h = document.createElement('div');
                h.className = 'date-pop-head';
                h.textContent = group;
                el!.append(h);
              }
              const row = document.createElement('div');
              row.className = 'slash-row' + (i === sel ? ' on' : '');
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'menu-item';
              const icon = document.createElement('span');
              icon.className = 'slash-icon';
              icon.textContent = it.icon;
              const name = document.createElement('span');
              name.textContent = it.label;
              b.append(icon, name);
              b.onclick = () => pick?.(it);
              const star = document.createElement('button');
              star.type = 'button';
              const on = favs.includes(it.id);
              star.className = 'slash-star' + (on ? ' on' : '');
              star.textContent = on ? '★' : '☆';
              star.title = on ? 'Tirar dos favoritos' : 'Pôr no topo da lista';
              star.setAttribute('aria-label', `${star.title}: ${it.label}`);
              star.onclick = async () => { favs = await toggleFavourite(it.id); list = filterSlash(all, query, favs); sel = 0; draw(); place(); };
              row.append(b, star);
              el!.append(row);
            });
            el.querySelector('.slash-row.on')?.scrollIntoView({ block: 'nearest' });
          };
          // Abaixo do cursor ou, se não couber (teclado do telemóvel aberto), acima
          const place = () => {
            if (!el || !rect) return;
            const vv = window.visualViewport;
            const top = vv?.offsetTop ?? 0;
            const bottom = top + (vv?.height ?? innerHeight);
            const below = bottom - rect.bottom - 14;
            const above = rect.top - top - 14;
            const up = below < 220 && above > below;
            el.style.maxHeight = Math.max(120, Math.min(340, up ? above : below)) + 'px';
            el.style.left = Math.max(8, Math.min(rect.left, innerWidth - el.offsetWidth - 8)) + 'px';
            el.style.top = (up ? rect.top - el.offsetHeight - 6 : rect.bottom + 6) + 'px';
          };
          const close = () => { el?.remove(); el = null; };
          // «10 / 20» é só texto: um espaço logo a seguir à barra não abre o menu
          const show = (p: any) => { query = p.query.trim(); list = /^\s/.test(p.query) ? [] : filterSlash(all, query, favs); pick = p.command; sel = 0; rect = p.clientRect?.(); draw(); place(); };
          return {
            onStart: (p) => {
              close();
              el = document.createElement('div');
              el.className = 'menu date-pop slash-pop';
              el.onmousedown = (e) => e.preventDefault(); // o cursor fica na nota
              document.body.append(el);
              show(p);
              favourites().then((f) => { if (String(f) === String(favs)) return; favs = f; if (el && !query && !sel) { list = filterSlash(all, query, favs); draw(); place(); } });
            },
            onUpdate: show,
            onKeyDown: ({ event }) => {
              if (!el || !list.length) return false;
              if (event.key === 'ArrowDown') { sel = (sel + 1) % list.length; draw(); return true; }
              if (event.key === 'ArrowUp') { sel = (sel - 1 + list.length) % list.length; draw(); return true; }
              if (event.key === 'Enter' || event.key === 'Tab') { pick?.(list[sel]); return true; }
              if (event.key === 'Escape') { close(); return true; }
              return false;
            },
            onExit: close,
          };
        },
      }),
    ];
  },
});
