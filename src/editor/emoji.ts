// Emojis com «:»: escreva :coração, :festa ou :hotel e escolha. A lista (nomes em português) só é carregada na primeira vez.
import { Extension } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';
import { placePop } from './pop';

export type Emoji = [char: string, name: string, words: string];
let all: Emoji[] | null = null;
const load = async () => (all ||= (await import('./emojis.json')).default as unknown as Emoji[]);

/** Os mais usados estão no início da lista e aparecem primeiro. */
const POPULAR = 38;
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const cache = new WeakMap<Emoji[], { e: Emoji; name: string[]; words: string[] }[]>();

/** Primeiro os que se chamam assim, depois os que têm a palavra no nome e por fim os das palavras parecidas. */
export function findEmojis(list: Emoji[], query: string, max = 8): Emoji[] {
  const q = norm(query);
  if (q.length < 2 || /^\d\d$/.test(q)) return []; // «:p» e horas como «:30» não abrem o menu
  let idx = cache.get(list);
  if (!idx) { idx = list.map((e) => ({ e, name: norm(e[1]).split(/[\s:,-]+/), words: norm(e[2]).split(/[\s:,-]+/) })); cache.set(list, idx); }
  const rank = (x: (typeof idx)[number]) => {
    if (x.name[0] === q && x.name.length === 1) return 0;
    if (x.words.includes(q)) return 1;
    if (x.name[0].startsWith(q)) return 2;
    if (x.name.some((w) => w.startsWith(q))) return 3;
    return x.words.some((w) => w.startsWith(q)) ? 4 : 9;
  };
  return idx.map((x, i) => { const r = rank(x); return { e: x.e, r: r > 0 && r < 9 && i < POPULAR ? 0.5 : r, i }; }).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).slice(0, max).map((x) => x.e);
}

export const EmojiSuggest = Extension.create({
  name: 'emojiSuggest',
  addProseMirrorPlugins() {
    return [
      Suggestion<Emoji>({
        editor: this.editor,
        char: ':',
        pluginKey: new PluginKey('emojiSuggest'),
        allow: ({ editor }) => editor.isEditable && !editor.isActive('code') && !editor.isActive('codeBlock'),
        items: () => [],
        command: ({ editor, range, props }) => editor.chain().focus().insertContentAt(range, props[0] + ' ').run(),
        render: () => {
          let el: HTMLDivElement | null = null;
          let list: Emoji[] = [];
          let sel = 0;
          let last: any = null;
          const draw = () => {
            if (!el) return;
            el.replaceChildren();
            el.style.display = list.length ? '' : 'none';
            list.forEach((it, i) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'menu-item' + (i === sel ? ' on' : '');
              const icon = document.createElement('span');
              icon.className = 'slash-icon emoji';
              icon.textContent = it[0];
              const name = document.createElement('span');
              name.textContent = it[1];
              b.append(icon, name);
              b.onclick = () => last?.command(it);
              el!.append(b);
            });
            const rect = last?.clientRect?.();
            if (rect && list.length) placePop(el, rect);
          };
          const show = (p: any) => {
            last = p;
            sel = 0;
            if (all) { list = findEmojis(all, p.query); draw(); }
            else { list = []; draw(); if (p.query.length > 1) load().then(() => { if (el && last === p) show(p); }).catch(() => {}); }
          };
          const close = () => { el?.remove(); el = null; };
          return {
            onStart: (p) => {
              close();
              el = document.createElement('div');
              el.className = 'menu date-pop emoji-pop';
              el.onmousedown = (e) => e.preventDefault();
              document.body.append(el);
              show(p);
            },
            onUpdate: show,
            onKeyDown: ({ event }) => {
              if (!el || !list.length) return false;
              if (event.key === 'ArrowDown') { sel = (sel + 1) % list.length; draw(); return true; }
              if (event.key === 'ArrowUp') { sel = (sel - 1 + list.length) % list.length; draw(); return true; }
              if (event.key === 'Enter' || event.key === 'Tab') { last?.command(list[sel]); return true; }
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
