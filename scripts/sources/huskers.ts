/**
 * huskers.com — Nebraska Athletics. No ICS/RSS feed is published; the site's
 * schedule pages load their data from https://huskers.com/website-api/schedule-events
 * (same host, public, no login; robots.txt disallows nothing). Only HOME events
 * (venue_type === "home") are kept; away and neutral-site events are dropped.
 */
import { USER_AGENT } from '../net.ts';
import { chicagoIso, ymdOf } from '../../src/time.ts';
import type { RawEvent } from './types.ts';

const API = 'https://huskers.com/website-api/schedule-events';

export async function fetchHuskers(from: Date, to: Date): Promise<RawEvent[]> {
  const all: any[] = [];
  for (let page = 1; page <= 20; page++) {
    const url = `${API}?filter%5Bupcoming%5D=1&sort=datetime&include=schedule.sport&per_page=100&page=${page}`;
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
    const json = (await res.json()) as { data: any[]; meta?: { last_page?: number } };
    all.push(...json.data);
    const last = json.data.at(-1);
    if (page >= (json.meta?.last_page ?? 1) || (last && new Date(last.datetime) > to)) break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  const home = all.filter((g) => g.venue_type === 'home');
  console.log(`  huskers.com: ${all.length} upcoming events, ${home.length} at home`);

  const out: RawEvent[] = [];
  for (const g of home) {
    if (g.tba === 'date_tba') continue; // no date known yet
    if (g.status && /cancel|postpon/i.test(g.status)) continue;
    const start = new Date(g.datetime);
    if (isNaN(start.getTime()) || start >= to || start < from) continue;

    const sport = g.schedule?.sport ?? {};
    const sportName: string = sport.name ?? 'Nebraska Athletics';
    const opponents = [g.opponent_name, g.second_opponent_name].filter(Boolean).join(' & ');
    const title = opponents
      ? `${sportName}${g.hide_vs_at ? ': ' : ' vs. '}${opponents}${g.is_exhibition ? ' (Exhibition)' : ''}`
      : sportName;

    const timeTba = g.tba === 'time_tba' || g.tba_text === 'TBA';
    const allDay = !!g.is_all_day || timeTba;
    const day = ymdOf(start);
    const locationText = venueText(g, sport);

    const notes = [
      `Home ${/meet|invite|invitational|championship/i.test(title) ? 'event' : 'game'} · ${sportName}`,
      g.is_conference ? 'Conference' : null,
      timeTba ? 'Start time to be announced' : null,
      g.status_text,
      g.more_details_text,
    ].filter(Boolean);

    out.push({
      id: `huskers:${g.id}`,
      source: 'huskers',
      title,
      start: allDay ? chicagoIso(day, 0) : start.toISOString(),
      end: allDay ? chicagoIso(day, 23, 59) : g.datetime_end ? new Date(g.datetime_end).toISOString() : null,
      allDay,
      category: 'sports',
      host: 'Nebraska Athletics',
      description: notes.join('\n'),
      url: sport.slug ? `https://huskers.com/sports/${sport.slug}/schedule` : 'https://huskers.com/all-sports-schedule',
      locationText,
      room: null,
    });
  }
  return out;
}

/**
 * The venue as the source states it. Order: explicit venue, then the part of
 * "location" after "City, St. /", then the sport's own default home venue.
 * A bare "Lincoln, Neb." stays as-is and will be reported as unmatched.
 */
function venueText(g: any, sport: any): string | null {
  if (g.venue) return String(g.venue).trim();
  const loc: string = (g.location ?? '').trim();
  const afterSlash = loc.split(' / ')[1];
  if (afterSlash) return afterSlash.trim();
  if (loc && !/^lincoln, neb(raska|\.)?$/i.test(loc)) return loc;
  if (sport.default_home_game_location) return String(sport.default_home_game_location).trim();
  return loc || null;
}
