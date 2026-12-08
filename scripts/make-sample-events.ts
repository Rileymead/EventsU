/**
 * Writes clearly-labelled SAMPLE events to public/data/events.sample.json so the UI can
 * be developed and demoed without the live feeds. Every record has sample: true,
 * no link to a real listing, and "Sample" in the host name.
 *
 *   npm run sample-events
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { EventItem, EventsFile, Category, SourceId } from '../src/types.ts';
import { chicagoIso, todayYmd, addDays } from '../src/time.ts';

const buildingsFc = JSON.parse(readFileSync(new URL('../public/data/city-buildings.geojson', import.meta.url), 'utf8'));
const byName = new Map<string, string>();
for (const f of buildingsFc.features) if (f.properties.name) byName.set(f.properties.name, f.properties.id);
const bid = (name: string) => {
  const id = byName.get(name);
  if (!id) throw new Error(`Sample data refers to unknown building "${name}"`);
  return id;
};

// Small deterministic PRNG so the sample file is stable for a given day.
let seed = 20261208;
const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

interface Template {
  title: string;
  cat: Category;
  source: SourceId;
  where: string; // building name
  room?: string;
  host: string;
  hours: [number, number, number?]; // start hour, duration hours, start minute
  desc: string;
}

const T: Template[] = [
  { title: 'Sample: Husker Football vs. Sample State', cat: 'sports', source: 'huskers', where: 'Memorial Stadium', host: 'Sample Athletics', hours: [14, 3.5], desc: 'Placeholder home game used to demo the map.' },
  { title: 'Sample: Volleyball Home Match', cat: 'sports', source: 'huskers', where: 'NU Coliseum', host: 'Sample Athletics', hours: [19, 2], desc: 'Placeholder volleyball match.' },
  { title: 'Sample: Basketball Home Game', cat: 'sports', source: 'huskers', where: 'Pinnacle Bank Arena', host: 'Sample Athletics', hours: [19, 2.5], desc: 'Placeholder basketball game at an off-campus home venue.' },
  { title: 'Sample: Intramural Futsal Night', cat: 'sports', source: 'engage', where: 'Campus Recreation Building', host: 'Sample Rec Club', hours: [20, 2], desc: 'Drop-in futsal. Placeholder event.' },
  { title: 'Sample: Robotics Club Build Session', cat: 'clubs', source: 'engage', where: 'Kiewit Hall', room: 'Room 120', host: 'Sample Robotics Club', hours: [18, 2], desc: 'Weekly build session. Placeholder event.' },
  { title: 'Sample: Chess Club Open Play', cat: 'clubs', source: 'engage', where: 'Nebraska Union', room: 'Heritage Room', host: 'Sample Chess Club', hours: [17, 2, 30], desc: 'All skill levels welcome. Placeholder event.' },
  { title: 'Sample: Outdoor Adventures Interest Meeting', cat: 'clubs', source: 'engage', where: 'Lee & Helene Sapp Recreation Facility', host: 'Sample Outdoors Club', hours: [19, 1], desc: 'Placeholder interest meeting.' },
  { title: 'Sample: Math Department Colloquium', cat: 'academic', source: 'unl', where: 'Avery Hall', room: 'Room 115', host: 'Sample Department of Mathematics', hours: [15, 1, 30], desc: 'Guest lecture placeholder.' },
  { title: 'Sample: Research Poster Showcase', cat: 'academic', source: 'unl', where: 'Nebraska Union', room: 'Centennial Room', host: 'Sample Undergraduate Research Office', hours: [10, 4], desc: 'Students present posters. Placeholder event.' },
  { title: 'Sample: Library Citation Workshop', cat: 'academic', source: 'unl', where: 'Don Love Memorial Library', room: 'Room 221', host: 'Sample University Libraries', hours: [13, 1], desc: 'Hands-on workshop. Placeholder event.' },
  { title: 'Sample: Physics Seminar', cat: 'academic', source: 'unl', where: 'Jorgensen Hall', room: 'Room 136', host: 'Sample Physics & Astronomy', hours: [16, 1], desc: 'Weekly seminar placeholder.' },
  { title: 'Sample: Engineering Career Fair', cat: 'career', source: 'unl', where: 'Nebraska Union', room: 'Ballroom', host: 'Sample Career Services', hours: [11, 5], desc: 'Meet employers. Placeholder event.' },
  { title: 'Sample: Resume Review Drop-ins', cat: 'career', source: 'engage', where: 'Andrews Hall', room: 'Room 34', host: 'Sample Pre-Professional Society', hours: [12, 2], desc: 'Bring a printed resume. Placeholder event.' },
  { title: 'Sample: Internship Panel', cat: 'career', source: 'unl', where: 'Howard L. Hawks Hall', room: 'Room 145', host: 'Sample College of Business', hours: [17, 1, 30], desc: 'Students share internship stories. Placeholder event.' },
  { title: 'Sample: Symphony Orchestra Concert', cat: 'arts', source: 'unl', where: 'Lied Center for Performing Arts', host: 'Sample School of Music', hours: [19, 2, 30], desc: 'Evening concert placeholder.' },
  { title: 'Sample: Student Recital', cat: 'arts', source: 'unl', where: 'Westbrook Music Building', room: 'Kimball Recital Hall', host: 'Sample School of Music', hours: [17, 1, 30], desc: 'Placeholder recital.' },
  { title: 'Sample: Gallery Talk', cat: 'arts', source: 'unl', where: 'Sheldon Museum of Art', host: 'Sample Museum', hours: [12, 1], desc: 'Placeholder gallery talk.' },
  { title: 'Sample: Theatre Production', cat: 'arts', source: 'unl', where: 'Temple Building', room: 'Howell Theatre', host: 'Sample Theatre Department', hours: [19, 2, 30], desc: 'Placeholder production.' },
  { title: 'Sample: Film Screening', cat: 'arts', source: 'engage', where: 'Johnny Carson Center for Emerging Media Arts', host: 'Sample Film Society', hours: [20, 2], desc: 'Placeholder screening.' },
  { title: 'Sample: Trivia Night', cat: 'social', source: 'engage', where: 'Nebraska Union', room: 'Crib', host: 'Sample Programming Council', hours: [20, 2], desc: 'Team trivia. Placeholder event.' },
  { title: 'Sample: Residence Hall Game Night', cat: 'social', source: 'engage', where: 'Selleck Hall', host: 'Sample Hall Council', hours: [21, 2], desc: 'Board games and snacks. Placeholder event.' },
  { title: 'Sample: Cultural Food Festival', cat: 'social', source: 'engage', where: 'Willa S. Cather Dining Center', host: 'Sample International Students Club', hours: [17, 3], desc: 'Placeholder food festival.' },
  { title: 'Sample: Blood Drive', cat: 'other', source: 'unl', where: 'Nebraska Union', room: 'Regency Suite', host: 'Sample Health Center', hours: [10, 6], desc: 'Placeholder community event.' },
  { title: 'Sample: Morrill Hall Fossil Day', cat: 'other', source: 'unl', where: 'Morrill Hall', host: 'Sample Natural History Museum', hours: [10, 4], desc: 'Placeholder museum event.' },
  { title: 'Sample: Hackathon Kickoff', cat: 'clubs', source: 'engage', where: 'Schorr Center', host: 'Sample Coding Club', hours: [18, 3], desc: 'Placeholder hackathon.' },
];

const today = todayYmd();
const events: EventItem[] = [];
let n = 0;
const push = (t: Template, ymd: string, extra: Partial<EventItem> = {}) => {
  const [h, dur, min = 0] = t.hours;
  const endMin = h * 60 + min + dur * 60;
  events.push({
    id: `${t.source}:sample-${++n}`,
    source: t.source,
    sample: true,
    title: t.title,
    start: chicagoIso(ymd, h, min),
    end: endMin < 24 * 60 ? chicagoIso(ymd, Math.floor(endMin / 60), endMin % 60) : null,
    allDay: false,
    category: t.cat,
    host: t.host,
    description: `${t.desc} This is sample data, not a real listing.`,
    url: null,
    locationText: t.room ? `${t.where}, ${t.room}` : t.where,
    room: t.room ?? null,
    buildingId: bid(t.where),
    campus: 'city',
    locationStatus: 'matched',
    ...extra,
  });
};

// Spread templates over 7 days back .. 60 days ahead; busier around today.
for (let d = -7; d <= 60; d++) {
  const ymd = addDays(today, d);
  const count = Math.abs(d) <= 7 ? 5 : 2;
  for (let i = 0; i < count; i++) push(pick(T), ymd);
}
// Guarantee a busy Nebraska Union today (several events in one building).
for (const t of T.filter((t) => t.where === 'Nebraska Union')) push(t, today);

// A repeating exhibit: one record per day, shared seriesId.
for (let d = -3; d <= 20; d++) {
  const ymd = addDays(today, d);
  events.push({
    id: `unl:sample-exhibit-${d}`,
    source: 'unl',
    sample: true,
    title: 'Sample: Photography Exhibit',
    start: chicagoIso(ymd, 9),
    end: chicagoIso(ymd, 17),
    allDay: false,
    category: 'arts',
    host: 'Sample Gallery',
    description: 'A repeating placeholder exhibit, shown once in the list. This is sample data, not a real listing.',
    url: null,
    locationText: 'Sheldon Museum of Art',
    room: null,
    buildingId: bid('Sheldon Museum of Art'),
    campus: 'city',
    locationStatus: 'matched',
    seriesId: 'unl:sample-exhibit',
    recurrence: `Daily through ${new Date(chicagoIso(addDays(today, 20), 12)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' })}`,
  });
}

// Events that must NOT appear on the map.
const off = (title: string, status: EventItem['locationStatus'], loc: string | null, d: number, src: SourceId, cat: Category) =>
  events.push({
    id: `${src}:sample-off-${++n}`,
    source: src,
    sample: true,
    title,
    start: chicagoIso(addDays(today, d), 18),
    end: chicagoIso(addDays(today, d), 19),
    allDay: false,
    category: cat,
    host: 'Sample Organization',
    description: 'Placeholder event without a mappable campus location. This is sample data, not a real listing.',
    url: null,
    locationText: loc,
    room: null,
    buildingId: null,
    campus: null,
    locationStatus: status,
  });
off('Sample: Virtual Study Hall (Zoom)', 'online', 'Zoom', 0, 'engage', 'academic');
off('Sample: Webinar on Grad School', 'online', 'Online', 2, 'unl', 'career');
off('Sample: Away Game Watch Party', 'offcampus', 'Downtown Lincoln restaurant', 1, 'engage', 'social');
off('Sample: Volunteer Day at Food Bank', 'offcampus', '4400 Sample Ave, Lincoln', 4, 'engage', 'other');
off('Sample: Club Meeting (room TBA)', 'unmatched', 'TBA', 0, 'engage', 'clubs');
off('Sample: Study Group', 'unmatched', 'The usual spot', 3, 'engage', 'academic');

// Drop accidental repeats (same title at the same time) from the random spread.
const seen = new Set<string>();
for (let i = events.length - 1; i >= 0; i--) {
  const k = events[i].title + events[i].start;
  if (seen.has(k)) events.splice(i, 1);
  else seen.add(k);
}
events.sort((a, b) => a.start.localeCompare(b.start));

const now = new Date().toISOString();
const file: EventsFile = {
  generatedAt: now,
  window: { from: chicagoIso(addDays(today, -7), 0), to: chicagoIso(addDays(today, 60), 0) },
  sources: [
    { id: 'unl', label: 'UNL Events', status: 'sample', note: 'Sample data', count: events.filter((e) => e.source === 'unl').length, fetchedAt: null },
    { id: 'engage', label: 'NvolveU', status: 'sample', note: 'Sample data', count: events.filter((e) => e.source === 'engage').length, fetchedAt: null },
    { id: 'huskers', label: 'Husker Athletics', status: 'sample', note: 'Sample data', count: events.filter((e) => e.source === 'huskers').length, fetchedAt: null },
  ],
  events,
};
writeFileSync(new URL('../public/data/events.sample.json', import.meta.url), JSON.stringify(file, null, 1));
console.log(`Wrote ${events.length} SAMPLE events to public/data/events.sample.json (open the app with ?sample to use it)`);
