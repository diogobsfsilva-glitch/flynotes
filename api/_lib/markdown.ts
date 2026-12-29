// HTML das notas -> Markdown. Usado na exportação (navegador) e na ligação ao Claude e ao Cursor (servidor):
// recebe o elemento já interpretado, para não depender do DOMParser do navegador.
export interface MarkdownLinks {
  file: (id: string) => string;
  image: (src: string) => string;
}

export function toMarkdown(root: any, links: MarkdownLinks): string {
  const walk = (el: any, ctx: { depth: number }): string => {
    if (el.nodeType === 3) return (el.textContent || '').replace(/\s+/g, ' ');
    if (el.nodeType !== 1) return '';
    const kids = (c = ctx): string => Array.from(el.childNodes).map((n) => walk(n, c)).join('');
    const tag = el.tagName.toLowerCase();
    switch (tag) {
      case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
        return '\n' + '#'.repeat(+tag[1]) + ' ' + kids().trim() + '\n\n';
      case 'p': return kids().trim() + '\n\n';
      case 'summary': return kids().trim() ? `**${kids().trim()}**\n\n` : '';
      case 'br': return '  \n';
      case 'strong': case 'b': return `**${kids()}**`;
      case 'em': case 'i': return `*${kids()}*`;
      case 's': case 'del': case 'strike': return `~~${kids()}~~`;
      case 'code': return el.closest('pre') ? kids() : '`' + kids() + '`';
      case 'pre': return '\n```\n' + (el.textContent || '') + '\n```\n\n';
      case 'blockquote': return kids().trim().split('\n').map((l) => '> ' + l).join('\n') + '\n\n';
      case 'a': return `[${kids()}](${el.getAttribute('href') || ''})`;
      case 'img': return `![${el.getAttribute('alt') || ''}](${links.image(el.getAttribute('src') || '')})`;
      case 'hr': return '\n---\n\n';
      case 'ul': case 'ol': {
        const isTask = el.getAttribute('data-type') === 'taskList';
        let i = 0;
        return Array.from(el.children as any[]).map((li) => {
          i++;
          const indent = '  '.repeat(ctx.depth);
          const marker = isTask ? `- [${li.getAttribute('data-checked') === 'true' ? 'x' : ' '}]` : tag === 'ol' ? `${i}.` : '-';
          const inner = Array.from(li.childNodes).map((n) => walk(n, { depth: ctx.depth + 1 })).join('').trim();
          return `${indent}${marker} ${inner}\n`;
        }).join('') + (ctx.depth ? '' : '\n');
      }
      case 'table': {
        const rows = Array.from(el.querySelectorAll('tr') as any[]).map((tr) => Array.from(tr.children as any[]).map((c) => (c.textContent || '').trim().replace(/\|/g, '\\|')));
        if (!rows.length) return '';
        const head = `| ${rows[0].join(' | ')} |\n| ${rows[0].map(() => '---').join(' | ')} |\n`;
        return '\n' + head + rows.slice(1).map((r) => `| ${r.join(' | ')} |`).join('\n') + '\n\n';
      }
      case 'div':
        if (el.getAttribute('data-type') === 'callout') return `${el.getAttribute('data-icon') || ''} ${kids()}`.trim().split('\n').map((l) => ('> ' + l).trimEnd()).join('\n') + '\n\n';
        if (el.getAttribute('data-type') === 'block-math') return `$$${el.getAttribute('data-latex') || ''}$$\n\n`;
        if (el.getAttribute('data-type') === 'toc') return Array.from(root.querySelectorAll('h1, h2, h3') as any[]).filter((h) => (h.textContent || '').trim()).map((h) => `${'  '.repeat(+h.tagName[1] - 1)}- ${h.textContent.trim()}\n`).join('') + '\n';
        if (el.getAttribute('data-type') === 'file') return `[📎 ${el.getAttribute('data-name')}](${links.file(el.getAttribute('data-id') || '')})\n\n`;
        return kids();
      default: return kids();
    }
  };
  return walk(root, { depth: 0 }).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
