import test from 'node:test';
import assert from 'node:assert/strict';
import { expandIcs } from '../api/_lib/ics.js';

const cal = (...ev: string[]) => `BEGIN:VCALENDAR\r\n${ev.map((e) => `BEGIN:VEVENT\r\nUID:u1\r\nSUMMARY:Teste\r\n${e}\r\nEND:VEVENT`).join('\r\n')}\r\nEND:VCALENDAR`;
const run = (ics: string, a: string, b: string) => expandIcs(ics, Date.parse(a), Date.parse(b)).map((e) => new Date(e.start).toISOString().slice(0, 16));

test('reunião semanal mantém a hora local quando muda a hora', () => {
  // 10:00 em Lisboa: 09:00 UTC no verão, 10:00 UTC no inverno (muda a 25/10/2026)
  assert.deepEqual(run(cal('DTSTART;TZID=Europe/Lisbon:20261019T100000\r\nRRULE:FREQ=WEEKLY;COUNT=2'), '2026-10-01', '2026-11-30'), ['2026-10-19T09:00', '2026-10-26T10:00']);
});
test('fuso com nome do Windows (Outlook)', () => {
  assert.deepEqual(run(cal('DTSTART;TZID=GMT Standard Time:20260701T100000'), '2026-06-01', '2026-08-01'), ['2026-07-01T09:00']);
  assert.deepEqual(run(cal('DTSTART;TZID="(UTC+00:00) Dublin, Edinburgh, Lisbon, London":20260701T100000'), '2026-06-01', '2026-08-01'), ['2026-07-01T09:00']);
});
test('segunda terça-feira e última sexta-feira do mês', () => {
  assert.deepEqual(run(cal('DTSTART:20260113T100000Z\r\nRRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3'), '2026-01-01', '2026-12-31'), ['2026-01-13T10:00', '2026-02-10T10:00', '2026-03-10T10:00']);
  assert.deepEqual(run(cal('DTSTART:20260130T100000Z\r\nRRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=2'), '2026-01-01', '2026-12-31'), ['2026-01-30T10:00', '2026-02-27T10:00']);
  assert.deepEqual(run(cal('DTSTART:20260113T100000Z\r\nRRULE:FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2;COUNT=2'), '2026-01-01', '2026-12-31'), ['2026-01-13T10:00', '2026-02-10T10:00']);
});
test('dia 31 salta os meses que não o têm', () => {
  assert.deepEqual(run(cal('DTSTART:20260131T100000Z\r\nRRULE:FREQ=MONTHLY;COUNT=3'), '2026-01-01', '2026-12-31'), ['2026-01-31T10:00', '2026-03-31T10:00', '2026-05-31T10:00']);
});
test('dias úteis, de duas em duas semanas, exceções e fim da série', () => {
  assert.equal(run(cal('DTSTART:20260105T090000Z\r\nRRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR'), '2026-01-05', '2026-01-18T23:00:00Z').length, 10);
  assert.deepEqual(run(cal('DTSTART:20260104T090000Z\r\nRRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,MO;WKST=MO;COUNT=3'), '2026-01-01', '2026-02-28'), ['2026-01-04T09:00', '2026-01-12T09:00', '2026-01-18T09:00']);
  assert.deepEqual(run(cal('DTSTART:20260105T090000Z\r\nEXDATE:20260112T090000Z\r\nRRULE:FREQ=WEEKLY;UNTIL=20260119'), '2026-01-01', '2026-03-01'), ['2026-01-05T09:00', '2026-01-19T09:00']);
});
test('ocorrência alterada substitui a original; anual; séries antigas', () => {
  assert.deepEqual(run(cal('DTSTART:20260105T090000Z\r\nRRULE:FREQ=WEEKLY;COUNT=2', 'RECURRENCE-ID:20260112T090000Z\r\nDTSTART:20260113T150000Z'), '2026-01-01', '2026-02-01'), ['2026-01-05T09:00', '2026-01-13T15:00']);
  assert.deepEqual(run(cal('DTSTART;VALUE=DATE:19850612\r\nRRULE:FREQ=YEARLY'), '2026-01-01', '2026-12-31'), ['2026-06-12T00:00']);
  assert.equal(run(cal('DTSTART;TZID=Europe/Lisbon:20050103T080000\r\nRRULE:FREQ=DAILY'), '2026-01-01', '2026-01-10T23:00:00Z').length, 10);
});
test('texto com ; , e \\n', () => {
  const [e] = expandIcs(cal('DTSTART:20260105T090000Z\r\nLOCATION:Sala A\\; piso 2\\, Lisboa\\nPorta 3'), Date.parse('2026-01-01'), Date.parse('2026-02-01'));
  assert.equal(e.location, 'Sala A; piso 2, Lisboa\nPorta 3');
});
