// Alterar ou eliminar eventos repetidos: só um dia, esse e os seguintes, ou todos. Funções puras, sem gravar nada.
import type { CalEvent } from './db';
import { DAY, DEFAULT_TZ, dayOf, expandSeries, firstOccurrence, shiftDay, toUtc, toWall, type Occurrence } from '../../api/_lib/recur';

export type Scope = 'one' | 'next' | 'all';
/** Eventos a gravar (por esta ordem) e a eliminar. */
export interface Change { save: CalEvent[]; remove: string[] }

const tzOf = (e: CalEvent) => e.tz || DEFAULT_TZ;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pick = (n: Record<string, string> | undefined, ok: (day: string) => boolean, move = (d: string) => d) =>
  Object.fromEntries(Object.entries(n || {}).filter(([d]) => ok(d)).map(([d, id]) => [move(d), id]));

export const isFirst = (m: CalEvent, day: string) => dayOf(toWall(m.start, tzOf(m))) >= day;

/** Acerta uma série antes de a gravar: o início passa a ser a primeira data que cumpre a regra. Null se não sobrar nenhuma. */
export function normalize(e: CalEvent): CalEvent | null {
  if (!e.repeat) return { ...e, repeat: null, skip: [], notes: {} };
  const first = firstOccurrence(e);
  if (!first) return null;
  const notes = e.noteId ? { ...e.notes, [first.day]: e.noteId } : e.notes || {};
  return { ...e, start: first.start, end: first.end, noteId: null, notes, skip: e.skip || [] };
}

/** Mudar o tipo de repetição a meio só faz sentido dali em diante: «todos» daria dias que não são o que foi aberto. */
export const canEditAll = (m: CalEvent, day: string, r?: CalEvent['repeat']) =>
  !r || isFirst(m, day) || (r.freq === m.repeat?.freq && (r.nth || 0) === (m.repeat.nth || 0));

/** `e` é o evento como ficou na janela: os campos da série, com o início e o fim do dia que foi aberto. */
export function editSeries(m: CalEvent, occ: Occurrence, e: CalEvent, scope: Scope, detached: CalEvent[], newId: string): Change | null {
  const tz = tzOf(m);
  if (scope === 'next' && isFirst(m, occ.day)) scope = 'all';
  if (scope === 'one') {
    const one = { ...e, id: newId, seriesId: m.id, repeat: null, skip: [], notes: {}, noteId: m.notes?.[occ.day] || null, createdAt: Date.now(), updatedAt: 0 };
    return { save: [one, { ...m, skip: [...(m.skip || []), occ.day], notes: pick(m.notes, (d) => d !== occ.day) }], remove: [] };
  }
  const oldWall = toWall(occ.start, tz), newWall = toWall(e.start, tz);
  const moved = Math.round((Date.parse(dayOf(newWall)) - Date.parse(dayOf(oldWall))) / DAY);
  const length = toWall(e.end, tz) - newWall;
  let repeat = e.repeat || null;
  // Em séries com vários dias por semana só avança o dia que foi mudado; os outros ficam
  let move = (d: string) => shiftDay(d, moved);
  if (repeat && moved) {
    const from = new Date(oldWall).getUTCDay(), to = new Date(newWall).getUTCDay();
    const unchanged = same(repeat, m.repeat);
    // O dia 14 passa a 16; a 2.ª terça passa a 2.ª quarta
    repeat = { ...repeat, day: undefined };
    if (repeat.nth) repeat.nth = nthOf(newWall, repeat.nth);
    if (repeat.days?.length) {
      if (unchanged) repeat.days = [...new Set(repeat.days.map((d) => (d === from ? to : d)))].sort();
      move = (d) => (unchanged && new Date(d).getUTCDay() === from ? shiftDay(d, moved) : d);
    }
  }
  if (scope === 'all') {
    if (!repeat) return { save: [{ ...e, id: m.id, repeat: null, skip: [], notes: {}, noteId: m.notes?.[occ.day] || null }], remove: [] };
    const w0 = toWall(m.start, tz), d0 = dayOf(w0);
    const wall = w0 + (newWall - oldWall) - moved * DAY + (Date.parse(move(d0)) - Date.parse(d0));
    const out = normalize({ ...e, id: m.id, tz, noteId: null, repeat, start: toUtc(wall, tz), end: toUtc(wall + length, tz), skip: (m.skip || []).map(move), notes: pick(m.notes, () => true, move) });
    return out && { save: [out], remove: [] };
  }
  // Este e os seguintes: a série antiga termina na véspera e começa outra
  if (repeat && !repeat.nth && !moved && repeat.freq === m.repeat?.freq && !m.repeat.nth && (repeat.freq === 'monthly' || repeat.freq === 'yearly')) {
    repeat = { ...repeat, day: Math.max(new Date(toWall(m.start, tz)).getUTCDate(), m.repeat?.day || 0) };
  }
  const later = (d: string) => d >= occ.day;
  const next = normalize({ ...e, id: newId, tz, repeat, noteId: repeat ? null : m.notes?.[occ.day] || null, createdAt: Date.now(), updatedAt: 0,
    skip: (m.skip || []).filter(later).map(move), notes: pick(m.notes, later, move) });
  if (!next) return null;
  return { save: [next, endBefore(m, occ.day), ...detached.filter((d) => d.start >= occ.start).map((d) => ({ ...d, seriesId: newId }))], remove: [] };
}

export function removeFromSeries(m: CalEvent, occ: Occurrence, scope: Scope, detached: CalEvent[]): Change {
  if (scope === 'next' && isFirst(m, occ.day)) scope = 'all';
  if (scope === 'one') {
    const left = { ...m, skip: [...(m.skip || []), occ.day] };
    // Era o único dia que restava: a série acaba
    if (m.repeat?.until && !expandSeries(left, m.start, Date.parse(m.repeat.until) + 2 * DAY).length) return { save: [], remove: [m.id] };
    return { save: [left], remove: [] };
  }
  if (scope === 'all') return { save: [], remove: [m.id, ...detached.map((d) => d.id)] };
  return { save: [endBefore(m, occ.day)], remove: detached.filter((d) => d.start >= occ.start).map((d) => d.id) };
}

const endBefore = (m: CalEvent, day: string): CalEvent => ({
  ...m, repeat: { ...m.repeat!, until: shiftDay(day, -1) }, skip: (m.skip || []).filter((d) => d < day), notes: pick(m.notes, (d) => d < day),
});

/** Que terça-feira do mês é (1 a 4, ou -1 para a última). */
export function nthOf(wall: number, prefer = 1): number {
  const d = new Date(wall);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const n = Math.ceil(d.getUTCDate() / 7);
  return n === 5 || (prefer === -1 && d.getUTCDate() > last - 7) ? -1 : n;
}
