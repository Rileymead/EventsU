// Date helpers pinned to America/Chicago, independent of the viewer's own time zone.
// Calendar dates are handled as "YYYY-MM-DD" strings.

export const TZ = 'America/Chicago';
export type Range = 'day' | 'week' | 'month';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function parts(d: Date) {
  const p: Record<string, number> = {};
  for (const { type, value } of partsFmt.formatToParts(d)) if (type !== 'literal') p[type] = +value;
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Chicago's UTC offset in minutes at a given instant (e.g. -360 for CST). */
export function chicagoOffset(d: Date): number {
  const p = parts(d);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** The instant at which the Chicago wall clock reads the given local time. */
export function chicagoToDate(ymd: string, hour = 0, minute = 0): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  let t = guess - chicagoOffset(new Date(guess)) * 60000;
  t = guess - chicagoOffset(new Date(t)) * 60000; // second pass settles DST edges
  return new Date(t);
}

/** ISO string with Chicago offset, e.g. 2026-12-08T19:00:00-06:00 */
export function chicagoIso(ymd: string, hour: number, minute = 0): string {
  const d = chicagoToDate(ymd, hour, minute);
  const off = chicagoOffset(d);
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${ymd}T${pad(hour)}:${pad(minute)}:00${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

export function todayYmd(now = new Date()): string {
  return ymdOf(now);
}

export function ymdOf(d: Date): string {
  const p = parts(d);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function addMonths(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}

function weekday(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** [start, end) instants of the Day / Week (Sun–Sat) / Month containing ymd. */
export function rangeBounds(range: Range, ymd: string): { from: Date; to: Date; firstDay: string; lastDay: string } {
  let first = ymd;
  let lastExcl: string;
  if (range === 'day') {
    lastExcl = addDays(ymd, 1);
  } else if (range === 'week') {
    first = addDays(ymd, -weekday(ymd));
    lastExcl = addDays(first, 7);
  } else {
    first = ymd.slice(0, 8) + '01';
    lastExcl = addMonths(first, 1);
  }
  return { from: chicagoToDate(first), to: chicagoToDate(lastExcl), firstDay: first, lastDay: addDays(lastExcl, -1) };
}

export function shiftRange(range: Range, ymd: string, dir: 1 | -1): string {
  if (range === 'day') return addDays(ymd, dir);
  if (range === 'week') return addDays(ymd, 7 * dir);
  return addMonths(ymd, dir);
}

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...o });
const fDayShort = fmt({ weekday: 'short', month: 'short', day: 'numeric' });
const fDayLong = fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const fTime = fmt({ hour: 'numeric', minute: '2-digit' });
const fMonth = fmt({ month: 'long', year: 'numeric' });
const fMonthDay = fmt({ month: 'short', day: 'numeric' });

export function rangeLabel(range: Range, ymd: string): string {
  const b = rangeBounds(range, ymd);
  const noon = (s: string) => chicagoToDate(s, 12);
  if (range === 'day') return fDayShort.format(noon(ymd));
  if (range === 'month') return fMonth.format(noon(ymd));
  return `${fMonthDay.format(noon(b.firstDay))} – ${fMonthDay.format(noon(b.lastDay))}`;
}

export function formatTime(d: Date): string {
  return fTime.format(d).replace(':00', '').replace(' ', ' ');
}

export function formatDayShort(d: Date): string {
  return fDayShort.format(d);
}

/** "Tue, Dec 8 · 7–9 PM" style line for an event. */
export function formatWhen(start: Date, end: Date | null, allDay: boolean, long = false): string {
  const day = long ? fDayLong.format(start) : fDayShort.format(start);
  if (allDay) {
    if (end && ymdOf(new Date(end.getTime() - 1)) !== ymdOf(start)) {
      return `${day} – ${fDayShort.format(new Date(end.getTime() - 1))} · All day`;
    }
    return `${day} · All day`;
  }
  if (!end) return `${day} · ${formatTime(start)}`;
  if (ymdOf(end) !== ymdOf(start)) return `${day} ${formatTime(start)} – ${fDayShort.format(end)} ${formatTime(end)}`;
  return `${day} · ${formatTime(start)} – ${formatTime(end)}`;
}
