// Repetições: motor comum aos calendários iCal, aos eventos da FlyNotes e aos avisos do servidor.
// Também é usado no navegador: não pode depender do Node.
export const DAY = 86400000;
export const DEFAULT_TZ = 'Europe/Lisbon';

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
export function toUtc(wall: number, tz?: string): number {
  if (!tz) return wall;
  const guess = wall - offsetAt(wall, tz);
  return wall - offsetAt(guess, tz);
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const nums = (v?: string) => (v ? v.split(',').map(Number).filter(Number.isFinite) : null);

/** Gera as ocorrências (hora local) por ordem, um período de cada vez. */
export function* occurrences(start: number, r: Record<string, string>, limit: number): Generator<number> {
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


// ---------- Eventos da FlyNotes ----------
export interface Repeat {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number; // de N em N
  days?: number[]; // semanal: dias da semana (0 = domingo); por omissão, o do início
  nth?: number; // mensal: 1 a 4, ou -1 (último) -> «na 2.ª terça-feira»
  day?: number; // mensal/anual: dia pretendido (31 passa ao último dia nos meses mais curtos)
  until?: string | null; // último dia, inclusive (AAAA-MM-DD)
}
export interface Series { start: number; end: number; repeat?: Repeat | null; skip?: string[]; tz?: string }
export interface Occurrence { start: number; end: number; day: string }

/** Instante -> hora local do fuso, guardada como se fosse UTC. */
export const toWall = (utc: number, tz: string) => utc + offsetAt(Math.floor(utc / 1000) * 1000, tz);
export const dayOf = (wall: number) => new Date(wall).toISOString().slice(0, 10);
export const shiftDay = (day: string, n: number) => dayOf(Date.parse(day) + n * DAY);

function ruleOf(r: Repeat, wall: number): Record<string, string> {
  const d = new Date(wall);
  const out: Record<string, string> = { FREQ: r.freq.toUpperCase(), INTERVAL: String(Math.max(1, Math.round(r.interval) || 1)) };
  if (r.freq === 'weekly') out.BYDAY = (r.days?.length ? r.days : [d.getUTCDay()]).map((x) => DAYS[x]).join(',');
  if (r.freq === 'monthly' && r.nth) { out.BYDAY = r.nth + DAYS[d.getUTCDay()]; return out; }
  if (r.freq === 'monthly' || r.freq === 'yearly') {
    // 29, 30 e 31 não existem em todos os meses: fica o último dia que existir
    const day = Math.max(d.getUTCDate(), r.day || 0);
    out.BYMONTHDAY = day <= 28 ? String(day) : Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',');
    out.BYSETPOS = '-1';
    if (r.freq === 'yearly') out.BYMONTH = String(d.getUTCMonth() + 1);
  }
  return out;
}

/** Ocorrências que tocam no intervalo [from, to]. Um evento sem repetição devolve-se a si próprio. */
export function expandSeries(e: Series, from: number, to: number): Occurrence[] {
  const tz = e.tz || DEFAULT_TZ;
  const wall = toWall(e.start, tz);
  if (!e.repeat) return e.end >= from && e.start <= to ? [{ start: e.start, end: e.end, day: dayOf(wall) }] : [];
  const length = Math.max(0, toWall(e.end, tz) - wall); // em hora local: não varia quando muda a hora
  const skip = new Set(e.skip || []);
  const out: Occurrence[] = [];
  for (const w of occurrences(wall, ruleOf(e.repeat, wall), to + 2 * DAY)) {
    const day = dayOf(w);
    if (e.repeat.until && day > e.repeat.until) break;
    if (w + length < from - 2 * DAY || skip.has(day)) continue;
    const start = toUtc(w, tz);
    if (start > to) break;
    const end = toUtc(w + length, tz);
    if (end >= from) out.push({ start, end, day });
  }
  return out;
}

/** Primeira data que cumpre a regra a partir do início (ex.: início à segunda, repete à quarta). Null se a série ficar vazia. */
export function firstOccurrence(e: Series): Occurrence | null {
  return expandSeries({ ...e, skip: [] }, e.start, e.start + (e.repeat?.freq === 'yearly' ? 400 : 62) * Math.max(1, e.repeat?.interval || 1) * DAY)[0] || null;
}
