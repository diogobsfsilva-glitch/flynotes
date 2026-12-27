// Páginas de PDF: contas puras (ordem, intervalos, nomes) usadas pelo editor de páginas. Sem navegador, para se poderem testar.

/** Uma página do resultado: de que documento vem, que página é nele (a partir de 0) e quanto foi rodada para a direita. */
export interface PageRef { key: string; doc: number; page: number; turn?: number }

/** Leva as páginas escolhidas para antes da posição `to` (posição na lista atual), mantendo a ordem entre elas. */
export function movePages(list: PageRef[], keys: Set<string>, to: number): PageRef[] {
  const moving = list.filter((p) => keys.has(p.key));
  const before = list.slice(0, to).filter((p) => !keys.has(p.key));
  const after = list.slice(to).filter((p) => !keys.has(p.key));
  return [...before, ...moving, ...after];
}

/** Um passo para trás ou para a frente. */
export function nudgePages(list: PageRef[], keys: Set<string>, dir: -1 | 1): PageRef[] {
  const at = list.map((p, i) => (keys.has(p.key) ? i : -1)).filter((i) => i >= 0);
  if (!at.length) return list;
  return dir < 0 ? movePages(list, keys, Math.max(0, at[0] - 1)) : movePages(list, keys, Math.min(list.length, at[at.length - 1] + 2));
}

/** Roda as páginas escolhidas 90° para a direita (1) ou para a esquerda (-1). */
export function turnPages(list: PageRef[], keys: Set<string>, dir: -1 | 1): PageRef[] {
  return list.map((p) => (keys.has(p.key) ? { ...p, turn: ((p.turn || 0) + dir * 90 + 360) % 360 } : p));
}

/** «1-3, 5, 8-» -> [[1,2,3],[5],[8,9,…]]. Cada intervalo dá um PDF. Devolve uma mensagem se não se perceber. */
export function parseRanges(text: string, total: number): number[][] | string {
  const parts = text.split(/[,;]+/).map((x) => x.trim()).filter(Boolean);
  if (!parts.length) return 'Escreva pelo menos um intervalo, por exemplo 1-3, 4-8.';
  const out: number[][] = [];
  for (const p of parts) {
    const m = p.match(/^(\d+)(?:\s*[-–—]\s*(\d*))?$/);
    if (!m) return `Não percebi «${p}». Escreva por exemplo 1-3, 4-8.`;
    const from = +m[1];
    const to = m[2] === undefined ? from : m[2] === '' ? total : +m[2];
    if (from < 1 || to > total || from > total) return `«${p}» sai fora do documento, que tem ${total} ${total === 1 ? 'página' : 'páginas'}.`;
    if (to < from) return `Em «${p}», a primeira página é maior do que a última.`;
    out.push(Array.from({ length: to - from + 1 }, (_, i) => from + i));
  }
  return out;
}

/** [1,2,3,5] -> «1-3, 5» */
export function rangesLabel(nums: number[]): string {
  const s = [...nums].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (s[j + 1] === s[j] + 1) j++;
    out.push(i === j ? String(s[i]) : `${s[i]}-${s[j]}`);
    i = j;
  }
  return out.join(', ');
}

/** «contrato.pdf» + páginas -> «contrato (pág. 1-3).pdf» */
export function partName(name: string, nums: number[]): string {
  const base = name.replace(/\.pdf$/i, '');
  const label = rangesLabel(nums);
  return `${base} (${label.length > 30 ? `${nums.length} páginas` : `pág. ${label}`}).pdf`;
}

/**
 * Agrupa as páginas por documento, com as posições finais de cada uma.
 * As páginas de cada documento têm de ir por ordem crescente: é assim que o motor de PDF as percorre.
 */
export function pagePlan(list: PageRef[]): { doc: number; includePages: number[]; pageIndices: number[] }[] {
  const byDoc = new Map<number, { page: number; at: number }[]>();
  list.forEach((p, at) => { byDoc.set(p.doc, [...(byDoc.get(p.doc) || []), { page: p.page, at }]); });
  return [...byDoc].sort((a, b) => a[0] - b[0]).map(([doc, v]) => {
    v.sort((a, b) => a.page - b.page);
    return { doc, includePages: v.map((x) => x.page), pageIndices: v.map((x) => x.at) };
  });
}
