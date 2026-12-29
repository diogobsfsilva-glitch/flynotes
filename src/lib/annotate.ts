// Modelo das anotações (setas, formas, texto, caneta, marcador): serve para imagens, PDF e desenhos.
// As coordenadas são as da página como se vê no ecrã: pontos num PDF; numa imagem, o lado maior mede 1000.

export type Tool = 'pen' | 'marker' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text';
export interface Shape {
  id: string;
  /** Página, a contar de 0 (0 nas imagens). */
  p: number;
  t: Tool;
  c: string;
  /** Espessura do traço ou, no texto, tamanho da letra. */
  w: number;
  /** Caneta e marcador: todos os pontos. Formas: dois cantos. Texto: canto superior esquerdo. */
  pts: number[];
  s?: string;
}
export interface Box { x: number; y: number; w: number; h: number }
export interface AnnotDoc { shapes: Shape[]; crop?: Box }
/** Fica guardado com o ficheiro anotado, para as anotações poderem ser mudadas mais tarde. */
export interface AnnotMeta extends AnnotDoc { v: 1; base: string | null; rot?: number; w?: number; h?: number }

export type Measure = (text: string, size: number) => number;
/** Um traço contínuo: o primeiro ponto e, a seguir, retas [x, y] ou curvas [c1x, c1y, c2x, c2y, x, y]. */
export type Sub = number[][];

export const LINE = 1.35; // altura de linha do texto (a mesma que o motor de PDF usa)
export const MARKER_ALPHA = 0.5;
const K = 0.5523; // quarto de círculo em curva de Bézier
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Tira os pontos que não fazem diferença (Ramer-Douglas-Peucker), para o traço ocupar pouco. */
export function simplify(pts: number[], tol: number): number[] {
  const n = pts.length / 2;
  if (n < 3) return pts.map(r2);
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, best = tol;
    for (let i = a + 1; i < b; i++) {
      const d = distToSeg(pts[i * 2], pts[i * 2 + 1], pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1]);
      if (d > best) { best = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(r2(pts[i * 2]), r2(pts[i * 2 + 1]));
  return out;
}

export function distToSeg(x: number, y: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1, dy = y2 - y1;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len)) : 0;
  return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
}

/** Linha suave que passa por todos os pontos (Catmull-Rom). */
function smooth(pts: number[]): Sub {
  const n = pts.length / 2;
  const at = (i: number) => { const k = Math.max(0, Math.min(n - 1, i)); return [pts[k * 2], pts[k * 2 + 1]]; };
  if (n === 1) return [at(0), [pts[0] + 0.01, pts[1]]]; // um toque é um ponto
  if (n === 2) return [at(0), at(1)];
  const out: Sub = [at(0)];
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]]);
  }
  return out;
}

/** Os traços de uma forma. São os mesmos no ecrã, na imagem guardada e no PDF. */
export function strokes(s: Shape): Sub[] {
  const [x1, y1, x2, y2] = s.pts;
  switch (s.t) {
    case 'pen': case 'marker': return [smooth(s.pts)];
    case 'line': return [[[x1, y1], [x2, y2]]];
    case 'arrow': {
      const len = Math.hypot(x2 - x1, y2 - y1);
      const head = Math.min(len * 0.6, 8 + s.w * 3);
      const a = Math.atan2(y2 - y1, x2 - x1);
      const wing = (k: number) => [x2 - head * Math.cos(a + k), y2 - head * Math.sin(a + k)];
      return [[[x1, y1], [x2, y2]], [wing(0.5), [x2, y2], wing(-0.5)]];
    }
    case 'rect': return [[[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1], [x2, y1]]]; // repete o primeiro lado para o canto fechar bem
    case 'ellipse': {
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
      const [a, b] = [rx * K, ry * K];
      return [[[cx + rx, cy], [cx + rx, cy + b, cx + a, cy + ry, cx, cy + ry], [cx - a, cy + ry, cx - rx, cy + b, cx - rx, cy],
        [cx - rx, cy - b, cx - a, cy - ry, cx, cy - ry], [cx + a, cy - ry, cx + rx, cy - b, cx + rx, cy]]];
    }
    default: return [];
  }
}

export const svgPath = (subs: Sub[]) => subs.map((sub) => sub.map((p, i) => (i ? (p.length === 2 ? 'L' : 'C') : 'M') + p.map(r2).join(' ')).join('')).join('');

/** Transforma curvas em retas curtas. */
export function flatten(sub: Sub, steps = 8): number[] {
  const out = [...sub[0]];
  for (let i = 1; i < sub.length; i++) {
    const p = sub[i];
    if (p.length === 2) { out.push(p[0], p[1]); continue; }
    const x0 = out[out.length - 2], y0 = out[out.length - 1];
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t;
      const f = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
      out.push(f(x0, p[0], p[2], p[4]), f(y0, p[1], p[3], p[5]));
    }
  }
  return out;
}

/** Contorno do traço do marcador. No PDF, só uma área preenchida deixa ver o texto por baixo como um marcador a sério. */
export function markerOutline(s: Shape): number[] {
  const raw = flatten(strokes(s)[0]);
  const pts = [raw[0], raw[1]];
  for (let i = 2; i < raw.length; i += 2) if (Math.hypot(raw[i] - pts[pts.length - 2], raw[i + 1] - pts[pts.length - 1]) > s.w * 0.05) pts.push(raw[i], raw[i + 1]);
  if (pts.length === 2) pts.push(raw[0] + 0.01, raw[1]);
  const n = pts.length / 2, h = s.w / 2;
  const dir = (i: number) => { const a = Math.max(0, i), b = Math.min(n - 1, i + 1); return Math.atan2(pts[b * 2 + 1] - pts[a * 2 + 1], pts[b * 2] - pts[a * 2]); };
  const out: number[] = [];
  const arc = (x: number, y: number, from: number, to: number) => {
    const k = Math.max(1, Math.ceil(Math.abs(to - from) / 0.4));
    for (let i = 0; i <= k; i++) { const a = from + ((to - from) * i) / k; out.push(r2(x + h * Math.cos(a)), r2(y + h * Math.sin(a))); }
  };
  const turn = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  // Um lado para a frente, meia-volta na ponta, e o outro lado para trás; nas curvas por fora o canto é redondo
  for (let i = 0; i < n; i++) {
    const a = dir(Math.min(i, n - 2)), b = i ? dir(i - 1) : a, d = turn(a - b);
    arc(pts[i * 2], pts[i * 2 + 1], b - Math.PI / 2, b - Math.PI / 2 + d);
  }
  const end = dir(n - 2);
  arc(pts[n * 2 - 2], pts[n * 2 - 1], end - Math.PI / 2, end + Math.PI / 2);
  for (let i = n - 1; i >= 0; i--) {
    const a = dir(Math.min(i, n - 2)), b = i ? dir(i - 1) : a, d = turn(b - a);
    arc(pts[i * 2], pts[i * 2 + 1], a + Math.PI / 2, a + Math.PI / 2 + d);
  }
  arc(pts[0], pts[1], dir(0) + Math.PI / 2, dir(0) + (3 * Math.PI) / 2);
  return out;
}

export function textBox(s: Shape, measure: Measure): Box {
  const lines = (s.s || '').split('\n');
  return { x: s.pts[0], y: s.pts[1], w: Math.max(s.w * 0.5, ...lines.map((l) => measure(l, s.w))), h: lines.length * LINE * s.w };
}

/** Área ocupada, sem contar com a espessura do traço. */
export function bounds(s: Shape, measure: Measure): Box {
  if (s.t === 'text') return textBox(s, measure);
  let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.pts.length; i += 2) {
    x1 = Math.min(x1, s.pts[i]); x2 = Math.max(x2, s.pts[i]);
    y1 = Math.min(y1, s.pts[i + 1]); y2 = Math.max(y2, s.pts[i + 1]);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** O ponto toca na forma? `tol` é a folga para o dedo ou o rato. */
export function hits(s: Shape, x: number, y: number, tol: number, measure: Measure): boolean {
  if (s.t === 'text') { const b = textBox(s, measure); return x >= b.x - tol && x <= b.x + b.w + tol && y >= b.y - tol && y <= b.y + b.h + tol; }
  const reach = tol + s.w / 2;
  return strokes(s).some((sub) => {
    const p = flatten(sub, 6);
    for (let i = 0; i + 3 < p.length; i += 2) if (distToSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach) return true;
    return false;
  });
}
/** A forma de cima que está nesse ponto da página. */
export const topAt = (list: Shape[], p: number, x: number, y: number, tol: number, measure: Measure) => {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].p === p && hits(list[i], x, y, tol, measure)) return list[i];
  return null;
};

export const moved = (s: Shape, dx: number, dy: number): Shape => ({ ...s, pts: s.pts.map((v, i) => r2(v + (i % 2 ? dy : dx))) });

/** Pontos por onde se puxa uma forma escolhida: as pontas das linhas e os cantos do resto. */
export function handles(s: Shape, measure: Measure): [number, number][] {
  if (s.t === 'line' || s.t === 'arrow') return [[s.pts[0], s.pts[1]], [s.pts[2], s.pts[3]]];
  const b = bounds(s, measure);
  return [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
}

/** Puxa a pega `i` de `s` (a forma como estava no início) para x, y. */
export function pulled(s: Shape, i: number, x: number, y: number, measure: Measure): Shape {
  if (s.t === 'line' || s.t === 'arrow') { const pts = [...s.pts]; pts[i * 2] = r2(x); pts[i * 2 + 1] = r2(y); return { ...s, pts }; }
  const h = handles(s, measure);
  const [ax, ay] = h[(i + 2) % 4]; // o canto oposto fica parado
  const [bx, by] = h[i];
  if (s.t === 'rect' || s.t === 'ellipse') return { ...s, pts: [ax, ay, x, y].map(r2) };
  const kx = bx === ax ? 1 : (x - ax) / (bx - ax), ky = by === ay ? 1 : (y - ay) / (by - ay);
  if (s.t === 'text') { // o texto cresce por igual
    const k = Math.max(0.2, Math.min(20, Math.max(kx, ky)));
    const b = textBox(s, measure);
    return { ...s, w: r2(s.w * k), pts: [r2(ax === b.x ? b.x : ax - b.w * k), r2(ay === b.y ? b.y : ay - b.h * k)] };
  }
  const [fx, fy] = [Math.max(0.05, kx), Math.max(0.05, ky)];
  return { ...s, pts: s.pts.map((v, n) => r2(n % 2 ? ay + (v - ay) * fy : ax + (v - ax) * fx)) };
}

/** Recorte válido: dentro da imagem e com um tamanho mínimo; a imagem inteira é «sem recorte». */
export function cleanCrop(c: Box | undefined, w: number, h: number): Box | undefined {
  if (!c) return undefined;
  const min = Math.min(20, w, h);
  const x = Math.max(0, Math.min(c.x, w - min)), y = Math.max(0, Math.min(c.y, h - min));
  const cw = Math.max(min, Math.min(c.x + c.w, w) - x), ch = Math.max(min, Math.min(c.y + c.h, h) - y);
  if (x < 1 && y < 1 && cw > w - 1 && ch > h - 1) return undefined;
  return { x: r2(x), y: r2(y), w: r2(cw), h: r2(ch) };
}
/** Puxa um lado, um canto (ex.: «nw») ou, com «move», o recorte todo. */
export function pullCrop(c: Box, part: string, dx: number, dy: number, w: number, h: number): Box {
  if (part === 'move') return { ...c, x: Math.max(0, Math.min(w - c.w, c.x + dx)), y: Math.max(0, Math.min(h - c.h, c.y + dy)) };
  const min = Math.min(20, w, h);
  let [x1, y1, x2, y2] = [c.x, c.y, c.x + c.w, c.y + c.h];
  if (part.includes('w')) x1 = Math.max(0, Math.min(x2 - min, x1 + dx));
  if (part.includes('e')) x2 = Math.min(w, Math.max(x1 + min, x2 + dx));
  if (part.includes('n')) y1 = Math.max(0, Math.min(y2 - min, y1 + dy));
  if (part.includes('s')) y2 = Math.min(h, Math.max(y1 + min, y2 + dy));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
/** Caracteres que a letra normal dos PDF sabe escrever (português, €, aspas…); emojis e outros alfabetos não. */
export const plainText = (s: string) => /^[\n\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]*$/.test(s);

/** Uma forma no formato que o pdf.js grava como anotação. `at` converte um ponto do ecrã em coordenadas do PDF. */
export function pdfAnnotation(s: Shape, rotation: number, at: (x: number, y: number) => number[], measure: Measure): Record<string, any> {
  const all = (pts: number[]) => { const o: number[] = []; for (let i = 0; i < pts.length; i += 2) o.push(...at(pts[i], pts[i + 1]).map(r2)); return o; };
  const around = (pts: number[], pad: number) => {
    const b = bounds({ ...s, t: 'pen', pts }, measure);
    return [b.x - pad, b.y - pad, b.x + b.w + pad, b.y + b.h + pad].map(r2);
  };
  const base = { pageIndex: s.p, color: rgb(s.c), rotation, opacity: 1 };
  if (s.t === 'text') {
    const b = textBox(s, measure);
    return { ...base, annotationType: 3, fontSize: s.w, value: s.s, rect: around(all([b.x, b.y, b.x + b.w * 1.02 + 1, b.y + b.h]), 0) };
  }
  const line = (sub: Sub) => sub.flatMap((p, i) => { const q = all(p); return i && q.length === 6 ? q : [NaN, NaN, NaN, NaN, q[q.length - 2], q[q.length - 1]]; });
  if (s.t === 'marker') {
    const pts = all(markerOutline(s));
    const outline: number[] = [];
    for (let i = 0; i < pts.length; i += 2) outline.push(NaN, NaN, NaN, NaN, pts[i], pts[i + 1]);
    return { ...base, annotationType: 9, opacity: MARKER_ALPHA, thickness: s.w, rect: around(pts, 1), outlines: { outline, points: [all(flatten(strokes(s)[0], 3))] } };
  }
  const subs = strokes(s);
  const flat = subs.map((x) => all(flatten(x)));
  return { ...base, annotationType: 15, thickness: s.w, rect: around(flat.flat(), s.w / 2 + 1), paths: { lines: subs.map(line), points: flat } };
}
