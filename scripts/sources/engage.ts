/**
 * NvolveU (Campus Labs Engage) — student organisation events.
 *
 * Uses the public iCalendar feed https://unl.campuslabs.com/engage/events.ics.
 * We deliberately do NOT use Engage's JSON API (/engage/api/...): the site's
 * robots.txt disallows it for automated clients. The ICS feed covers roughly
 * the next 30 days of public events.
 */
import { USER_AGENT } from '../net.ts';
import { parseIcs, icsDate } from '../lib/ics.ts';
import { htmlToText, clean } from '../lib/text.ts';
import { categorizeEngage } from '../lib/categorize.ts';
import { chicagoIso } from '../../src/time.ts';
import type { RawEvent } from './types.ts';

export const ENGAGE_ICS = 'https://unl.campuslabs.com/engage/events.ics';

export async function fetchEngage(from: Date, to: Date): Promise<RawEvent[]> {
  const res = await fetch(ENGAGE_ICS, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`${ENGAGE_ICS} -> HTTP ${res.status}`);
  const items = parseIcs(await res.text());
  console.log(`  NvolveU ICS: ${items.length} events`);
  const out: RawEvent[] = [];
  for (const it of items) {
    const v = (k: string) => it[k]?.[0]?.value ?? '';
    const s = it.DTSTART?.[0] && icsDate(it.DTSTART[0]);
    if (!s) continue;
    const e = it.DTEND?.[0] && icsDate(it.DTEND[0]);
    const toIso = (x: { iso: string; allDay: boolean }) =>
      x.allDay ? chicagoIso(x.iso, 0) : x.iso.endsWith('Z') ? x.iso : chicagoIso(x.iso.slice(0, 10), +x.iso.slice(11, 13), +x.iso.slice(14, 16));
    const start = toIso(s);
    const end = e ? toIso(e) : null;
    if (new Date(end ?? start) < from || new Date(start) >= to) continue;
    if (/cancel/i.test(v('STATUS'))) continue;

    const url = v('URL') || (v('UID').startsWith('http') ? v('UID') : '');
    const idNum = url.match(/event\/(\d+)/)?.[1] ?? v('UID');
    const cats = (it.CATEGORIES ?? []).flatMap((c) => c.value.split(',')).map((c) => c.trim()).filter(Boolean);
    const title = clean(v('SUMMARY'));
    const host = clean(v('X-HOSTS')) || null;
    const location = clean(v('LOCATION'));
    out.push({
      id: `engage:${idNum}`,
      source: 'engage',
      title,
      start,
      end,
      allDay: s.allDay,
      category: categorizeEngage(cats, title),
      host,
      description: tidyDescription(htmlToText(v('DESCRIPTION'))),
      url: url || null,
      locationText: location || null,
      room: null,
    });
  }
  return out;
}

/** Drop the boilerplate the feed appends ("Hosted by: …", "Additional Information can be found at: …"). */
function tidyDescription(s: string): string {
  return s
    .replace(/\n*Hosted by:[^\n]*$/im, '')
    .replace(/\n*Additional Information can be found at:\s*\S+\s*$/i, '')
    .replace(/\n*Hosted by:[^\n]*$/im, '')
    .trim();
}
