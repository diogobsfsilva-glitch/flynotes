// Leitor de calendários iCal (.ics) com expansão de eventos recorrentes (RRULE) num intervalo de datas.
// As repetições são calculadas em hora local do evento e só depois convertidas: uma reunião às 10:00
// continua às 10:00 quando muda a hora.
import { DAY, DEFAULT_TZ, occurrences, toUtc } from './recur.js';

export interface IcsEvent { uid: string; title: string; start: number; end: number; allDay: boolean; location?: string; description?: string }

function unfold(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}
const unescape = (v: string) => v.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

interface When { wall: number; tz?: string; allDay: boolean }
function parseWhen(value: string, params: Record<string, string>): When {
  const m = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return { wall: Date.parse(value), allDay: false };
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h) return { wall: Date.UTC(+y, +mo - 1, +d), allDay: true };
  return { wall: Date.UTC(+y, +mo - 1, +d, +h, +mi, +(s || 0)), allDay: false, tz: z ? undefined : params.TZID || DEFAULT_TZ };
}
const instant = (w: When) => toUtc(w.wall, w.tz);

interface Raw { props: Record<string, { value: string; params: Record<string, string> }[]> }

function parseBlocks(text: string): Raw[] {
  const out: Raw[] = [];
  let cur: Raw | null = null;
  let depth = 0;
  for (const line of unfold(text).split('\n')) {
    if (line === 'BEGIN:VEVENT') { cur = { props: {} }; depth = 0; continue; }
    if (line === 'END:VEVENT') { if (cur) out.push(cur); cur = null; continue; }
    if (!cur) continue;
    if (line.startsWith('BEGIN:')) { depth++; continue; }
    if (line.startsWith('END:')) { depth--; continue; }
    if (depth > 0) continue; // ignora VALARM
    // Os parâmetros entre aspas podem ter «:» e «;», ex.: TZID="(UTC+00:00) Dublin, Lisbon"
    const m = line.match(/^([^;:]+)((?:;[^=;:]+=(?:"[^"]*"|[^";:]*))*):(.*)$/);
    if (!m) continue;
    const params: Record<string, string> = {};
    for (const p of m[2].matchAll(/;([^=]+)=("[^"]*"|[^";:]*)/g)) params[p[1].toUpperCase()] = p[2].replace(/^"|"$/g, '');
    (cur.props[m[1].toUpperCase()] ||= []).push({ value: m[3], params });
  }
  return out;
}

export function expandIcs(text: string, from: number, to: number): IcsEvent[] {
  const events: IcsEvent[] = [];
  const overrides = new Map<string, Set<number>>();
  const blocks = parseBlocks(text);
  // Ocorrências alteradas individualmente (RECURRENCE-ID) substituem a original
  for (const b of blocks) {
    const rid = b.props['RECURRENCE-ID']?.[0];
    if (!rid) continue;
    const uid = b.props.UID?.[0]?.value || '';
    if (!overrides.has(uid)) overrides.set(uid, new Set());
    overrides.get(uid)!.add(instant(parseWhen(rid.value, rid.params)));
  }
  for (const b of blocks) {
    const ds = b.props.DTSTART?.[0];
    if (!ds) continue;
    if ((b.props.STATUS?.[0]?.value || '').toUpperCase() === 'CANCELLED') continue;
    const start = parseWhen(ds.value, ds.params);
    if (!Number.isFinite(start.wall)) continue;
    const t0 = instant(start);
    const de = b.props.DTEND?.[0];
    let end = de ? instant(parseWhen(de.value, de.params)) : t0 + (start.allDay ? DAY : 3600000);
    const dur = b.props.DURATION?.[0]?.value;
    if (!de && dur) {
      const m = dur.match(/P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/);
      if (m) end = t0 + ((+m[1] || 0) * 7 * 86400 + (+m[2] || 0) * 86400 + (+m[3] || 0) * 3600 + (+m[4] || 0) * 60) * 1000;
    }
    const length = Math.max(0, (end || t0) - t0);
    const uid = b.props.UID?.[0]?.value || Math.random().toString(36);
    const base = {
      title: unescape(b.props.SUMMARY?.[0]?.value || '(sem título)'),
      allDay: start.allDay,
      location: b.props.LOCATION?.[0] ? unescape(b.props.LOCATION[0].value) : undefined,
      description: b.props.DESCRIPTION?.[0] ? unescape(b.props.DESCRIPTION[0].value).slice(0, 2000) : undefined,
    };
    const exdates = new Set<number>();
    for (const ex of b.props.EXDATE || []) for (const v of ex.value.split(',')) exdates.add(instant(parseWhen(v, ex.params)));
    const isOverride = !!b.props['RECURRENCE-ID'];
    const push = (t: number) => {
      if (exdates.has(t) || (!isOverride && overrides.get(uid)?.has(t))) return;
      if (t + length < from || t > to) return;
      events.push({ ...base, uid: uid + '@' + t, start: t, end: t + length });
    };
    const rrule = isOverride ? undefined : b.props.RRULE?.[0]?.value;
    if (!rrule) { push(t0); continue; }
    const r: Record<string, string> = Object.fromEntries(rrule.split(';').map((p) => p.split('=').map((x) => x.trim().toUpperCase())));
    const count = r.COUNT ? +r.COUNT : Infinity;
    const u = r.UNTIL ? parseWhen(r.UNTIL, ds.params) : null;
    // Uma data sem hora inclui esse dia inteiro
    const until = u ? (u.allDay && !start.allDay ? toUtc(u.wall + DAY - 1000, start.tz) : instant(u)) : Infinity;
    let n = 0;
    for (const wall of occurrences(start.wall, r, Math.min(to, until) + 2 * DAY)) {
      if (++n > count) break;
      // Só converte o fuso perto do intervalo pedido ou do fim da série
      if (wall < from - length - 2 * DAY && wall < until - 2 * DAY) continue;
      const t = toUtc(wall, start.tz);
      if (t > until || t > to) break;
      push(t);
    }
  }
  return events.sort((a, b) => a.start - b.start).slice(0, 3000);
}
