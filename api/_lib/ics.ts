// Leitor de calendários iCal (.ics) com expansão de eventos recorrentes (RRULE) num intervalo de datas.
// As repetições são calculadas em hora local do evento e só depois convertidas: uma reunião às 10:00
// continua às 10:00 quando muda a hora.
export interface IcsEvent { uid: string; title: string; start: number; end: number; allDay: boolean; location?: string; description?: string }

const DAY = 86400000;
const DEFAULT_TZ = 'Europe/Lisbon';

function unfold(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}
const unescape = (v: string) => v.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

// O Outlook usa nomes de fusos do Windows, que o JavaScript não conhece
const WINDOWS_TZ: Record<string, string> = {
  'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik', 'W. Europe Standard Time': 'Europe/Berlin',
  'Romance Standard Time': 'Europe/Paris', 'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw',
  'GTB Standard Time': 'Europe/Bucharest', 'FLE Standard Time': 'Europe/Kiev', 'E. Europe Standard Time': 'Europe/Chisinau', 'Turkey Standard Time': 'Europe/Istanbul',
  'Russian Standard Time': 'Europe/Moscow', 'Azores Standard Time': 'Atlantic/Azores', 'Cape Verde Standard Time': 'Atlantic/Cape_Verde', 'UTC': 'UTC',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'Pacific Standard Time': 'America/Los_Angeles',
  'E. South America Standard Time': 'America/Sao_Paulo', 'W. Central Africa Standard Time': 'Africa/Lagos', 'South Africa Standard Time': 'Africa/Johannesburg', 'Morocco Standard Time': 'Africa/Casablanca',
  'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh', 'India Standard Time': 'Asia/Kolkata', 'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo', 'Singapore Standard Time': 'Asia/Singapore',
};
const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tzid: string): Intl.DateTimeFormat {
  let f = formatters.get(tzid);
  if (f) return f;
  const make = (timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  try { f = make(WINDOWS_TZ[tzid] || tzid); } catch { f = make(DEFAULT_TZ); }
  formatters.set(tzid, f);
  return f;
}
function offsetAt(utc: number, tz: string) {
  const p = Object.fromEntries(formatter(tz).formatToParts(new Date(utc)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - utc;
}
/** Hora local («wall», guardada como se fosse UTC) de um fuso -> instante real. */
function toUtc(wall: number, tz?: string): number {
  if (!tz) return wall;
  const guess = wall - offsetAt(wall, tz);
  return wall - offsetAt(guess, tz);
}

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

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const nums = (v?: string) => (v ? v.split(',').map(Number).filter(Number.isFinite) : null);

/** Gera as ocorrências (hora local) por ordem, um período de cada vez. */
function* occurrences(start: number, r: Record<string, string>, limit: number): Generator<number> {
  const s = new Date(start);
  const time = start - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
  const interval = Math.max(1, +(r.INTERVAL || 1) || 1);
  const byDay = r.BYDAY ? r.BYDAY.split(',').map((d) => ({ n: parseInt(d, 10) || 0, wd: DAYS.indexOf(d.slice(-2)) })).filter((d) => d.wd >= 0) : null;
  const byMonthDay = nums(r.BYMONTHDAY), byMonth = nums(r.BYMONTH), setPos = nums(r.BYSETPOS);
  const y0 = s.getUTCFullYear(), m0 = s.getUTCMonth(), d0 = s.getUTCDate();

  // Dias de um mês que cumprem a regra
  const inMonth = (y: number, m: number): number[] => {
    const first = new Date(Date.UTC(y, m, 1));
    y = first.getUTCFullYear(); m = first.getUTCMonth();
    if (byMonth && !byMonth.includes(m + 1)) return [];
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const days: number[] = [];
    for (let d = 1; d <= last; d++) {
      if (byMonthDay && !byMonthDay.some((x) => (x > 0 ? x : last + 1 + x) === d)) continue;
      if (byDay) {
        const wd = new Date(Date.UTC(y, m, d)).getUTCDay();
        const nth = Math.ceil(d / 7), fromEnd = -Math.ceil((last - d + 1) / 7);
        if (!byDay.some((b) => b.wd === wd && (!b.n || b.n === nth || b.n === fromEnd))) continue;
      }
      if (!byDay && !byMonthDay && d !== d0) continue; // dia 31 não existe em todos os meses: salta
      days.push(Date.UTC(y, m, d) + time);
    }
    return days;
  };

  for (let i = 0; i < 40000; i++) {
    let days: number[];
    let from: number;
    if (r.FREQ === 'DAILY') {
      from = start + i * interval * DAY;
      const d = new Date(from);
      const ok = (!byDay || byDay.some((b) => b.wd === d.getUTCDay())) && (!byMonth || byMonth.includes(d.getUTCMonth() + 1)) && (!byMonthDay || byMonthDay.includes(d.getUTCDate()));
      days = ok ? [from] : [];
    } else if (r.FREQ === 'WEEKLY') {
      const wkst = Math.max(0, DAYS.indexOf(r.WKST || 'MO'));
      from = start - ((s.getUTCDay() - wkst + 7) % 7) * DAY + i * interval * 7 * DAY;
      const wds = byDay ? byDay.map((b) => b.wd) : [s.getUTCDay()];
      days = wds.map((wd) => from + ((wd - wkst + 7) % 7) * DAY).filter((t) => !byMonth || byMonth.includes(new Date(t).getUTCMonth() + 1));
    } else if (r.FREQ === 'MONTHLY') {
      from = Date.UTC(y0, m0 + i * interval, 1);
      days = inMonth(y0, m0 + i * interval);
    } else if (r.FREQ === 'YEARLY') {
      from = Date.UTC(y0 + i * interval, 0, 1);
      days = (byMonth ? byMonth.map((m) => m - 1) : [m0]).flatMap((m) => inMonth(y0 + i * interval, m));
    } else { yield start; return; }
    if (from > limit) return;
    days.sort((a, b) => a - b);
    if (setPos) days = [...new Set(setPos.map((p) => days[p > 0 ? p - 1 : days.length + p]).filter((t) => t !== undefined))].sort((a, b) => a - b);
    for (const t of days) if (t >= start) yield t;
  }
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
