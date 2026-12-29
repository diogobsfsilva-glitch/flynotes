// Prepara o HTML de uma nota para sair da FlyNotes: preenche o índice e desenha as fórmulas.
export async function readyToExport(html: string): Promise<string> {
  if (!/data-type="(toc|inline-math|block-math)"/.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const heads = Array.from(doc.querySelectorAll('h1, h2, h3')).filter((h) => h.textContent?.trim());
  for (const toc of Array.from(doc.querySelectorAll('div[data-type="toc"]'))) {
    const title = doc.createElement('p');
    title.innerHTML = '<strong>Índice</strong>';
    const ul = doc.createElement('ul');
    heads.forEach((h, i) => {
      h.id ||= 's-' + i;
      const li = doc.createElement('li');
      li.setAttribute('style', `margin-left:${(Number(h.tagName[1]) - 1) * 18}px`);
      const a = doc.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.textContent;
      li.append(a);
      ul.append(li);
    });
    if (heads.length) toc.replaceChildren(title, ul); else toc.remove();
  }
  const maths = Array.from(doc.querySelectorAll('[data-type="inline-math"], [data-type="block-math"]'));
  if (maths.length) {
    const katex = (await import('katex')).default;
    for (const m of maths) {
      // MathML: os navegadores desenham-no sem folhas de estilo nem letras à parte
      m.innerHTML = katex.renderToString(m.getAttribute('data-latex') || '', { displayMode: m.getAttribute('data-type') === 'block-math', output: 'mathml', throwOnError: false, strict: false });
    }
  }
  return doc.body.innerHTML;
}
