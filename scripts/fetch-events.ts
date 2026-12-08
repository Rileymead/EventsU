/**
 * Fetches every event source, matches locations to buildings and writes one
 * file for the browser: public/data/events.json.
 *
 *   npm run fetch-events             # fetch all sources (≈30 s; UNL asks for 5 s between requests)
 *   npm run fetch-events -- --cached # re-run matching only, from the last raw download
 *                                    # (use this after editing data/aliases.json)
 *
 * Also writes data/unmatched-locations.json: every location text that did not
 * match a building, with counts, so you know which aliases to add.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { USER_AGENT } from './net.ts';
import { Matcher, loadAliasFile, norm, type BuildingRec } from './lib/match.ts';
import { fetchUnl } from './sources/unl.ts';
import { fetchEngage } from './sources/engage.ts';
import { fetchHuskers } from './sources/huskers.ts';
import type { RawEvent } from './sources/types.ts';
import type { EventItem, EventsFile, SourceId, SourceStatus } from '../src/types.ts';
import { addDays, chicagoToDate, todayYmd } from '../src/time.ts';

void USER_AGENT; // net.ts must load first so fetch honours HTTPS_PROXY

const ROOT = new URL('../', import.meta.url);
const OUT = new URL('public/data/events.json', ROOT);
const CACHE = new URL('.cache/', ROOT);
const REPORT = new URL('data/unmatched-locations.json', ROOT);
const cached = process.argv.includes('--cached');

const DAYS_BACK = 7;
const DAYS_AHEAD = 90;
const today = todayYmd();
const from = chicagoToDate(addDays(today, -DAYS_BACK));
const to = chicagoToDate(addDays(today, DAYS_AHEAD + 1));

const SOURCES: { id: SourceId; label: string; feed: string; fetch: (f: Date, t: Date) => Promise<RawEvent[]> }[] = [
  { id: 'unl', label: 'UNL Events', feed: 'events.unl.edu JSON feed', fetch: fetchUnl },
  { id: 'engage', label: 'NvolveU', feed: 'NvolveU public iCalendar feed (next ~30 days)', fetch: fetchEngage },
  { id: 'huskers', label: 'Husker Athletics', feed: 'huskers.com schedule data (home events only)', fetch: fetchHuskers },
];

// ---------- buildings + aliases ----------
const buildings: BuildingRec[] = [];
for (const campus of ['city', 'east'] as const) {
  const file = new URL(`public/data/${campus}-buildings.geojson`, ROOT);
  if (!existsSync(file)) continue;
  for (const f of JSON.parse(readFileSync(file, 'utf8')).features) {
    const p = f.properties;
    buildings.push({ id: p.id, name: p.name, shortName: p.shortName, addr: p.addr, campus, onCampus: p.onCampus });
  }
}
const aliasFile = loadAliasFile(new URL('data/aliases.json', ROOT));
const matcher = new Matcher(buildings, aliasFile);
for (const w of matcher.warnings) console.warn(`! ${w}`);

const previous: EventsFile | null = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;

// ---------- fetch ----------
mkdirSync(CACHE, { recursive: true });
const statuses: SourceStatus[] = [];
const raw: RawEvent[] = [];
for (const src of SOURCES) {
  const cacheFile = new URL(`raw-${src.id}.json`, CACHE);
  console.log(`\n${src.label}`);
  try {
    let events: RawEvent[];
    let fetchedAt: string;
    if (cached) {
      if (!existsSync(cacheFile)) throw new Error('no cached download; run without --cached first');
      ({ events, fetchedAt } = JSON.parse(readFileSync(cacheFile, 'utf8')));
      console.log(`  using cached download from ${fetchedAt}`);
    } else {
      events = await src.fetch(from, to);
      fetchedAt = new Date().toISOString();
      writeFileSync(cacheFile, JSON.stringify({ fetchedAt, events }));
    }
    raw.push(...events);
    statuses.push({ id: src.id, label: src.label, status: 'live', note: src.feed, count: events.length, fetchedAt });
  } catch (err) {
    const msg = (err as Error).message;
    console.error(`  FAILED: ${msg}`);
    // Keep the previous live events for this source rather than showing nothing.
    const prevStatus = previous?.sources.find((s) => s.id === src.id);
    const keep = prevStatus?.status === 'live' ? previous!.events.filter((e) => e.source === src.id && !e.sample) : [];
    statuses.push({
      id: src.id,
      label: src.label,
      status: 'error',
      note: keep.length ? `Fetch failed (${msg}); showing data from ${prevStatus!.fetchedAt}` : `Fetch failed: ${msg}`,
      count: keep.length,
      fetchedAt: prevStatus?.fetchedAt ?? null,
    });
    raw.push(...keep.map((e) => ({ ...e, onlineHint: e.locationStatus === 'online' })));
  }
}

// ---------- match locations ----------
const unmatched = new Map<string, { count: number; sources: Set<string>; reason: string; example: string }>();
const events: EventItem[] = raw.map((r) => {
  const m = matcher.match(r.locationText, { online: r.onlineHint });
  if (m.status === 'unmatched') {
    const key = r.locationText ?? '(none)';
    const u = unmatched.get(key) ?? { count: 0, sources: new Set(), reason: m.reason ?? '', example: r.title };
    u.count++;
    u.sources.add(r.source);
    unmatched.set(key, u);
  }
  return {
    id: r.id,
    source: r.source,
    title: r.title,
    start: r.start,
    // A listing that starts and ends at exactly midnight gave no time: show it as all day.
    end: noTime(r) ? r.start.replace('T00:00:00', 'T23:59:00') : r.end,
    allDay: r.allDay || noTime(r),
    category: r.category,
    host: r.host,
    description: r.description,
    url: r.url,
    locationText: r.locationText,
    room: r.room ?? m.room,
    buildingId: m.buildingId,
    campus: m.campus,
    locationStatus: m.status,
    ...(r.seriesId ? { seriesId: r.seriesId } : {}),
    ...(r.recurrence ? { recurrence: r.recurrence } : {}),
  };
});

// ---------- remove duplicates ----------
// Same title, same start (to the minute) and same place = one event. The record
// with a link and the longer description wins; UNL beats NvolveU beats athletics on ties.
const rank: Record<SourceId, number> = { unl: 0, engage: 1, huskers: 2 };
const score = (e: EventItem) => (e.url ? 1000 : 0) + Math.min(e.description.length, 999) - rank[e.source];
const byKey = new Map<string, EventItem>();
const seenIds = new Set<string>();
let dupes = 0;
for (const e of events) {
  if (seenIds.has(e.id)) {
    dupes++;
    continue;
  }
  seenIds.add(e.id);
  const place = e.buildingId ?? norm(e.locationText ?? '');
  const key = `${norm(e.title)}|${new Date(e.start).toISOString().slice(0, 16)}|${place}`;
  const prev = byKey.get(key);
  if (prev) {
    dupes++;
    if (score(e) > score(prev)) byKey.set(key, e);
  } else byKey.set(key, e);
}
const final = [...byKey.values()].sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
for (const s of statuses) s.count = final.filter((e) => e.source === s.id).length;

const file: EventsFile = {
  generatedAt: new Date().toISOString(),
  window: { from: from.toISOString(), to: to.toISOString() },
  sources: statuses,
  buildingNames: matcher.displayNames(aliasFile),
  events: final,
};
writeFileSync(OUT, JSON.stringify(file));

const report = [...unmatched.entries()]
  .sort((a, b) => b[1].count - a[1].count)
  .map(([location, u]) => ({ location, count: u.count, sources: [...u.sources], reason: u.reason, example: u.example }));
writeFileSync(REPORT, JSON.stringify({ generatedAt: file.generatedAt, note: 'Location texts that matched no building. Add aliases to data/aliases.json, then run: npm run fetch-events -- --cached', unmatched: report }, null, 2) + '\n');

// ---------- summary ----------
const by = (st: string) => final.filter((e) => e.locationStatus === st).length;
console.log(`\n${final.length} events written to public/data/events.json (${dupes} duplicates removed)`);
console.log(`  on the map: ${by('matched')}   online: ${by('online')}   off campus: ${by('offcampus')}   unmatched: ${by('unmatched')}`);
for (const s of statuses) console.log(`  ${s.label.padEnd(17)} ${s.status.padEnd(6)} ${s.count} events`);
console.log(`Unmatched location texts: ${report.length} (see data/unmatched-locations.json)`);

function noTime(r: { start: string; end: string | null }): boolean {
  return /T00:00:00/.test(r.start) && r.end === r.start;
}
