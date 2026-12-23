// Etiquetar a nota enquanto se escreve: «#» abre a lista de etiquetas; ao escolher, a nota fica etiquetada e o texto «#…» sai.
import { Extension } from '@tiptap/core';
import Suggestion from '@tiptap/suggestion';
import { PluginKey } from '@tiptap/pm/state';

export interface TagSuggestItem { name: string; css?: string; create?: boolean }
export interface TagSuggestOptions {
  items: (query: string) => TagSuggestItem[] | Promise<TagSuggestItem[]>;
  onPick: (name: string) => void;
}

export const TagSuggest = Extension.create<TagSuggestOptions>({
  name: 'tagSuggest',
  addOptions() { return { items: () => [], onPick: () => {} }; },
  addProseMirrorPlugins() {
    const { items, onPick } = this.options;
    return [
      Suggestion<TagSuggestItem>({
        editor: this.editor,
        char: '#',
        pluginKey: new PluginKey('tagSuggest'),
        allow: ({ editor }) => editor.isEditable && !editor.isActive('codeBlock') && !editor.isActive('code'),
        items: ({ query }) => items(query),
        command: ({ editor, range, props }) => { editor.chain().focus().deleteRange(range).run(); onPick(props.name); },
        render: () => {
          let el: HTMLDivElement | null = null;
          let list: TagSuggestItem[] = [];
          let sel = 0;
          let pick: ((p: TagSuggestItem) => void) | null = null;
          const draw = () => {
            if (!el) return;
            el.replaceChildren();
            el.style.display = list.length ? '' : 'none';
            const h = document.createElement('div');
            h.className = 'date-pop-head';
            h.textContent = 'Etiquetar esta nota';
            el.append(h);
            list.forEach((it, i) => {
              const b = document.createElement('button');
              b.type = 'button';
              b.className = 'menu-item' + (i === sel ? ' on' : '');
              const dot = document.createElement('span');
              dot.className = 'tag-dot' + (it.css ? '' : ' none');
              if (it.css) dot.style.setProperty('--tc', it.css);
              const name = document.createElement('span');
              name.textContent = it.create ? `Criar “${it.name}”` : it.name;
              b.append(dot, name);
              b.onmousedown = (e) => { e.preventDefault(); pick?.(it); };
              el!.append(b);
            });
          };
          const place = (r?: DOMRect | null) => {
            if (!el || !r) return;
            el.style.left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
            const below = r.bottom + 6;
            el.style.top = (below + el.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - el.offsetHeight - 6) : below) + 'px';
          };
          const close = () => { el?.remove(); el = null; };
          return {
            onStart: (p) => { close(); el = document.createElement('div'); el.className = 'menu date-pop'; document.body.append(el); list = p.items; pick = p.command; sel = 0; draw(); place(p.clientRect?.()); },
            onUpdate: (p) => { list = p.items; pick = p.command; sel = 0; draw(); place(p.clientRect?.()); },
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
