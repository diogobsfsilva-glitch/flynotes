// Roda páginas de um PDF acabado de escrever pelo pdf.js, que sabe copiar páginas mas não rodá-las.
// O pdf.js escreve sempre cada página como «… /Rotate 0 /MediaBox […». Muda-se só esse número, no mesmo espaço
// (os espaços à volta são dispensáveis em PDF), por isso nada mais no ficheiro sai do sítio, nem num PDF com palavra-passe.
// Quem chama confirma sempre o resultado: se uma versão futura do pdf.js escrever de outra forma, dá erro em vez de estragar o PDF.

const fail = () => new Error('formato de PDF inesperado');
const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };

/** Posição, no ficheiro, de cada objeto pedido (lida do índice que está no fim do PDF). */
async function offsets(bytes: Uint8Array, nums: number[]): Promise<Map<number, number>> {
  const tail = latin(bytes.subarray(-64)).match(/startxref\s+(\d+)\s+%%EOF\s*$/);
  if (!tail) throw fail();
  const text = latin(bytes.subarray(+tail[1]));
  const end = text.lastIndexOf('\nendstream');
  const head = [...text.matchAll(/\/Length (\d+)>> stream\n/g)].find((m) => m.index + m[0].length + +m[1] === end);
  const dict = head && text.slice(0, head.index);
  const w = dict?.match(/\/W \[(\d+) (\d+) (\d+)\]/)?.slice(1).map(Number);
  const index = dict?.match(/\/Index \[([\d ]+)\]/)?.[1].split(' ').map(Number);
  if (!head || !dict || !w || !index) throw fail();
  let data = bytes.slice(+tail[1] + end - +head[1], +tail[1] + end);
  if (dict.includes('/FlateDecode')) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const want = new Set(nums);
  const out = new Map<number, number>();
  const int = (at: number, size: number) => { let v = 0; for (let i = 0; i < size; i++) v = v * 256 + data[at + i]; return v; };
  let at = 0;
  for (let i = 0; i < index.length; i += 2) {
    for (let n = index[i]; n < index[i] + index[i + 1]; n++, at += w[0] + w[1] + w[2]) if (want.has(n) && data[at] === 1) out.set(n, int(at + w[0], w[1]));
  }
  return out;
}

/** Devolve uma cópia com a rotação (0, 90, 180 ou 270) de cada página indicada pelo número do seu objeto. */
export async function setRotations(bytes: Uint8Array<ArrayBuffer>, angles: Map<number, number>): Promise<Uint8Array<ArrayBuffer>> {
  const out = bytes.slice();
  const at = await offsets(bytes, [...angles.keys()]);
  for (const [num, angle] of angles) {
    const start = at.get(num);
    if (start === undefined) throw fail();
    const text = latin(bytes.subarray(start, start + 65536));
    const m = text.match(/ \/Rotate \d+ \/MediaBox \[/);
    if (!text.startsWith(`${num} 0 obj\n<<`) || !m || text.indexOf('endobj') < m.index!) throw fail();
    const now = `/Rotate ${angle}/MediaBox[`.padStart(m[0].length, ' ');
    if (now.length !== m[0].length) throw fail();
    for (let i = 0; i < now.length; i++) out[start + m.index! + i] = now.charCodeAt(i);
  }
  return out;
}
