import test from 'node:test';
import assert from 'node:assert/strict';
import { expandSeries, type Repeat } from '../api/_lib/recur.js';
import { canEditAll, editSeries, normalize, removeFromSeries } from '../src/lib/series.js';
import type { CalEvent } from '../src/lib/db.js';

const T = (s: string) => Date.parse(s);
const ev = (start: string, end: string, repeat: Repeat | null, more: Partial<CalEvent> = {}) =>
  ({ id: 'serie1', title: 'Reunião', start: T(start), end: T(end), allDay: 0, createdAt: 1, updatedAt: 1, tz: 'Europe/Lisbon', repeat, ...more }) as CalEvent;
const list = (e: CalEvent, a: string, b: string) => expandSeries(e, T(a), T(b)).map((o) => new Date(o.start).toISOString().slice(0, 16));
const at = (e: CalEvent, day: string) => expandSeries(e, T(day), T(day) + 86399999)[0];
const weekly: Repeat = { freq: 'weekly', interval: 1 };
const tue = () => ev('2027-03-02T10:00Z', '2027-03-02T11:00Z', weekly); // terça, 10:00

test('semanal mantém a hora de Lisboa quando muda a hora (28 de março)', () => {
  assert.deepEqual(list(tue(), '2027-03-20', '2027-04-08'), ['2027-03-23T10:00', '2027-03-30T09:00', '2027-04-06T09:00']);
});
test('de 2 em 2 semanas, à terça e quinta, com fim inclusive', () => {
  const e = ev('2027-03-02T10:00Z', '2027-03-02T11:00Z', { freq: 'weekly', interval: 2, days: [2, 4], until: '2027-03-18' });
  assert.deepEqual(list(e, '2027-01-01', '2028-01-01').map((x) => x.slice(5, 10)), ['03-02', '03-04', '03-16', '03-18']);
});
test('mensal no dia 31 usa o último dia dos meses curtos', () => {
  const e = ev('2027-01-31T10:00Z', '2027-01-31T11:00Z', { freq: 'monthly', interval: 1 });
  assert.deepEqual(list(e, '2027-01-01', '2027-06-01').map((x) => x.slice(5, 10)), ['01-31', '02-28', '03-31', '04-30', '05-31']);
});
test('mensal na 2.ª terça e na última sexta', () => {
  const a = ev('2027-03-09T10:00Z', '2027-03-09T11:00Z', { freq: 'monthly', interval: 1, nth: 2 });
  assert.deepEqual(list(a, '2027-03-01', '2027-06-01').map((x) => x.slice(5, 10)), ['03-09', '04-13', '05-11']);
  const b = ev('2027-03-26T10:00Z', '2027-03-26T11:00Z', { freq: 'monthly', interval: 1, nth: -1 });
  assert.deepEqual(list(b, '2027-03-01', '2027-06-01').map((x) => x.slice(5, 10)), ['03-26', '04-30', '05-28']);
});
test('aniversário a 29 de fevereiro aparece todos os anos', () => {
  const e = ev('2024-02-29T00:00Z', '2024-02-29T23:59:59Z', { freq: 'yearly', interval: 1 }, { allDay: 1 });
  assert.deepEqual(list(e, '2024-01-01', '2028-12-31').map((x) => x.slice(0, 10)), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
});
test('dia todo no verão: começa à meia-noite de Lisboa e acaba no mesmo dia', () => {
  const e = ev('2027-03-01T00:00Z', '2027-03-01T23:59:59Z', { freq: 'monthly', interval: 1 }, { allDay: 1 });
  const o = at(e, '2027-06-01T00:00Z');
  assert.equal(new Date(o.start).toISOString(), '2027-05-31T23:00:00.000Z');
  assert.equal(new Date(o.end).toISOString(), '2027-06-01T22:59:59.000Z');
});
test('evento de vários dias aparece quando o intervalo começa a meio', () => {
  const e = ev('2027-03-01T10:00Z', '2027-03-04T10:00Z', { freq: 'monthly', interval: 1 });
  assert.equal(expandSeries(e, T('2027-04-03'), T('2027-04-03T12:00Z')).length, 1);
});
test('o início passa para o primeiro dia que cumpre a regra; série vazia é recusada', () => {
  assert.equal(new Date(normalize(ev('2027-03-02T10:00Z', '2027-03-02T11:00Z', { ...weekly, days: [4] }))!.start).toISOString().slice(0, 10), '2027-03-04');
  assert.equal(normalize(ev('2027-03-02T10:00Z', '2027-03-02T11:00Z', { ...weekly, days: [4], until: '2027-03-03' })), null);
});

const edit = (m: CalEvent, day: string, patch: Partial<CalEvent>, scope: 'one' | 'next' | 'all', det: CalEvent[] = []) => {
  const o = at(m, day); return editSeries(m, o, { ...m, start: o.start, end: o.end, ...patch }, scope, det, 'novo1')!;
};
test('alterar só um dia: sai da série e os outros ficam iguais', () => {
  const m = { ...tue(), notes: { '2027-03-16': 'nota1' } };
  const { save: [one, s] } = edit(m, '2027-03-16', { title: 'Outra', start: T('2027-03-17T15:00Z'), end: T('2027-03-17T16:00Z') }, 'one');
  assert.equal(one.title, 'Outra'); assert.equal(one.repeat, null); assert.equal(one.seriesId, 'serie1'); assert.equal(one.noteId, 'nota1');
  assert.equal(s.title, 'Reunião');
  assert.deepEqual(list(s, '2027-03-08', '2027-03-26').map((x) => x.slice(5, 10)), ['03-09', '03-23']);
});
test('alterar este e os seguintes: o passado mantém-se e nada se repete', () => {
  const det = { ...tue(), id: 'd1', seriesId: 'serie1', repeat: null, start: T('2027-04-13T12:00Z') };
  const m = { ...tue(), skip: ['2027-03-09', '2027-04-13'] };
  const { save: [n, old, d] } = edit(m, '2027-03-30', { start: T('2027-03-30T14:00Z'), end: T('2027-03-30T15:00Z') }, 'next', [det]);
  assert.deepEqual(list(old, '2027-01-01', '2027-12-31').map((x) => x.slice(5)), ['03-02T10:00', '03-16T10:00', '03-23T10:00']);
  assert.deepEqual(list(n, '2027-03-01', '2027-04-21').map((x) => x.slice(5)), ['03-30T14:00', '04-06T14:00', '04-20T14:00']);
  assert.equal(d.seriesId, 'novo1');
});
test('este e os seguintes, a partir de 28 de fevereiro, não perde o dia 31', () => {
  const m = ev('2027-01-31T10:00Z', '2027-01-31T11:00Z', { freq: 'monthly', interval: 1 });
  const { save: [n] } = edit(m, '2027-02-28', { title: 'X' }, 'next');
  assert.deepEqual(list(n, '2027-01-01', '2027-04-01').map((x) => x.slice(5, 10)), ['02-28', '03-31']);
});
test('alterar todos: nova hora e novo dia em toda a série, sem perder os dias retirados', () => {
  const m = { ...tue(), skip: ['2027-03-09'] };
  const { save: [s] } = edit(m, '2027-03-16', { start: T('2027-03-17T12:00Z'), end: T('2027-03-17T12:30Z') }, 'all');
  assert.equal(s.id, 'serie1');
  assert.deepEqual(list(s, '2027-01-01', '2027-03-25').map((x) => x.slice(5)), ['03-03T12:00', '03-17T12:00', '03-24T12:00']);
});
test('mudar de dia numa série com dois dias por semana só muda esse dia', () => {
  const m = ev('2027-03-02T10:00Z', '2027-03-02T11:00Z', { ...weekly, days: [2, 4] });
  const { save: [s] } = edit(m, '2027-03-11', { start: T('2027-03-12T10:00Z'), end: T('2027-03-12T11:00Z') }, 'all');
  assert.deepEqual(s.repeat!.days, [2, 5]);
  assert.deepEqual(list(s, '2027-03-01', '2027-03-13').map((x) => x.slice(5, 10)), ['03-02', '03-05', '03-09', '03-12']);
});
test('escolher outros dias e mudar a data ao mesmo tempo não perde o início da série', () => {
  const m = ev('2027-03-02T10:00Z', '2027-03-02T11:00Z', { ...weekly, days: [2, 4] });
  const { save: [s] } = edit(m, '2027-03-11', { start: T('2027-03-12T10:00Z'), end: T('2027-03-12T11:00Z'), repeat: { ...weekly, days: [2, 5] } }, 'all');
  assert.deepEqual(list(s, '2027-03-01', '2027-03-10').map((x) => x.slice(5, 10)), ['03-02', '03-05', '03-09']);
});
test('a 2.ª terça passa a 2.ª quarta', () => {
  const m = ev('2027-03-09T10:00Z', '2027-03-09T11:00Z', { freq: 'monthly', interval: 1, nth: 2 });
  const { save: [s] } = edit(m, '2027-04-13', { start: T('2027-04-14T10:00Z'), end: T('2027-04-14T11:00Z') }, 'all');
  assert.deepEqual(list(s, '2027-03-01', '2027-05-31').map((x) => x.slice(5, 10)), ['03-10', '04-14', '05-12']);
});
test('de semanal para mensal a meio: só dali em diante, no dia aberto', () => {
  const m = ev('2027-03-30T10:00Z', '2027-03-30T11:00Z', weekly);
  const monthly: Repeat = { freq: 'monthly', interval: 1 };
  assert.equal(canEditAll(m, '2027-04-13', monthly), false); assert.equal(canEditAll(m, '2027-03-30', monthly), true); assert.equal(canEditAll(m, '2027-04-13', { ...weekly, days: [2, 4] }), true);
  const { save: [n] } = edit(m, '2027-04-13', { repeat: monthly }, 'next');
  assert.deepEqual(list(n, '2027-03-01', '2027-06-20').map((x) => x.slice(5, 10)), ['04-13', '05-13', '06-13']);
});
test('deixar de repetir fica só com o dia aberto', () => {
  const { save: [s] } = edit(tue(), '2027-03-16', { repeat: null }, 'all');
  assert.equal(s.repeat, null); assert.equal(s.start, T('2027-03-16T10:00Z'));
});
test('eliminar: um dia, os seguintes ou todos', () => {
  const det = { ...tue(), id: 'd1', seriesId: 'serie1', repeat: null, start: T('2027-04-13T12:00Z') };
  const o = at(tue(), '2027-03-16');
  assert.deepEqual(list(removeFromSeries(tue(), o, 'one', []).save[0], '2027-03-08', '2027-03-26').map((x) => x.slice(5, 10)), ['03-09', '03-23']);
  const n = removeFromSeries(tue(), o, 'next', [det]);
  assert.deepEqual(list(n.save[0], '2027-01-01', '2028-01-01').length, 2); assert.deepEqual(n.remove, ['d1']);
  assert.deepEqual(removeFromSeries(tue(), o, 'all', [det]).remove, ['serie1', 'd1']);
  assert.deepEqual(removeFromSeries(tue(), at(tue(), '2027-03-02'), 'next', []).remove, ['serie1']);
});
