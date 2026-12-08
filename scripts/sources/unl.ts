/**
 * events.unl.edu — the official UNL calendar. Public JSON feed, no login.
 * We request one month at a time (e.g. /2026/12/?format=json) and wait 5 s
 * between requests, as its robots.txt asks (Crawl-delay: 5).
 */
import { USER_AGENT } from '../net.ts';
import { htmlToText, clean } from '../lib/text.ts';
import { categorizeUnl } from '../lib/categorize.ts';
import type { RawEvent } from './types.ts';

const SKIP_TYPES = /^(closure|deadline|holiday)$/i;
const SKIP_CALENDARS = /^holidays & paydays$/i;

export async function fetchUnl(from: Date, to: Date): Promise<RawEvent[]> {
  const months: string[] = [];
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  while (d < to) {
    months.push(`${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
    d.setUTCMonth(d.getUTCMonth() + 1);
  }

  const out = new Map<string, RawEvent>();
  for (const [i, m] of months.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 5000));
    const url = `https://events.unl.edu/${m}/?format=json`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    const json = (await res.json()) as { Events: any[] };
    console.log(`  events.unl.edu ${m}: ${json.Events.length} occurrences`);
    for (const e of json.Events) {
      const r = toRaw(e);
      if (r && new Date(r.end ?? r.start) >= from && new Date(r.start) < to) out.set(r.id, r);
    }
  }
  return [...out.values()];
}

function toRaw(e: any): RawEvent | null {
  const types: string[] = (e.EventTypes ?? []).map((t: any) => t.EventTypeName).filter(Boolean);
  const calendar: string = e.OriginCalendar?.Name ?? '';
  if (types.some((t) => SKIP_TYPES.test(t)) || SKIP_CALENDARS.test(calendar)) return null;
  if (/cancel/i.test(e.Status ?? '') || /cancel/i.test(e.EventStatus ?? '')) return null;

  const dt = e.DateTime ?? {};
  if (!dt.Start) return null;
  const loc = (e.Locations ?? [])[0];
  const locationName = clean(loc?.LocationName || loc?.Address?.BuildingName);
  const room = clean(e.Room || loc?.Address?.Room) || null;
  const webcasts: any[] = e.Webcasts ?? [];
  const instance = (e.WebPages ?? []).find((w: any) => /instance/i.test(w.Title ?? ''))?.URL ?? e.WebPages?.[0]?.URL;
  const url = instance ? (instance.startsWith('//') ? `https:${instance}` : instance) : null;

  const title = clean(e.EventTitle) + (e.EventSubtitle ? `: ${clean(e.EventSubtitle)}` : '');
  const allDay = !!dt.AllDay || dt.TimeMode === 'ALLDAY';
  return {
    id: `unl:${e.EventID}:${dt.DateTimeID ?? dt.Start}`,
    source: 'unl',
    title,
    start: dt.Start,
    end: dt.End || null,
    allDay,
    category: categorizeUnl(types, calendar, title),
    host: hostFromCalendar(calendar),
    description: htmlToText(e.Description || e.ShortDescription),
    url,
    locationText: locationName || null,
    room,
    onlineHint: !locationName && webcasts.length > 0,
    seriesId: dt.IsRecurring ? `unl:${e.EventID}` : undefined,
    recurrence: dt.IsRecurring ? recurrenceLabel(dt.RecursType, dt.RecursUntil) : undefined,
  };
}

/** Calendar names like "Sheldon Museum of Art" are good hosts; personal ones like "jjacobs7event Calendar" are not. */
function hostFromCalendar(name: string): string | null {
  const n = clean(name);
  if (!n || /\w*\d\w*event calendar|^\w*\d+\w* calendar$/i.test(n)) return null;
  return n.replace(/\s+(events\s+)?calendar$/i, '').trim() || null;
}

function recurrenceLabel(type: string | null, until: string | null): string | undefined {
  const t = (type ?? '').toLowerCase();
  const word = t === 'daily' ? 'Daily' : t === 'weekly' ? 'Weekly' : t === 'monthly' ? 'Monthly' : t === 'annually' ? 'Yearly' : 'Repeats';
  if (!until) return word;
  const d = new Date(until.replace(' ', 'T') + '-06:00');
  if (isNaN(d.getTime())) return word;
  return `${word} through ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })}`;
}
