import type { BuildingInfo, EventItem, LocationStatus } from './types';
import type { State } from './store';
import { rangeBounds } from './time';

/** One row in the list: a single event, or all occurrences of a repeating one. */
export interface Listing {
  key: string;
  /** Occurrence to show (next upcoming in the window, else the first). */
  event: EventItem;
  occurrences: EventItem[];
  start: Date;
  end: Date | null;
  building: BuildingInfo | null;
}

export interface Derived {
  listings: Listing[];
  byBuilding: Map<string, Listing[]>;
  offMap: Record<Exclude<LocationStatus, 'matched'>, Listing[]>;
  /** Matched to a building on a campus that is not currently shown on the map. */
  otherCampus: Listing[];
  total: number;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function derive(
  events: EventItem[],
  buildings: Map<string, BuildingInfo>,
  s: State,
  campus: string,
  now = new Date(),
): Derived {
  const { from, to } = rangeBounds(s.range, s.date);
  const terms = norm(s.query.trim()).split(/\s+/).filter(Boolean);

  const groups = new Map<string, EventItem[]>();
  for (const e of events) {
    if (!s.categories.has(e.category)) continue;
    const st = new Date(e.start);
    const en = e.end ? new Date(e.end) : new Date(st.getTime() + 60 * 60 * 1000);
    if (!(st < to && en > from)) continue;
    if (terms.length) {
      const b = e.buildingId ? buildings.get(e.buildingId) : undefined;
      const hay = norm(
        [e.title, e.host, e.locationText, e.room, e.description, b?.name, b?.shortName, e.category].filter(Boolean).join(' '),
      );
      if (!terms.every((t) => hay.includes(t))) continue;
    }
    const key = e.seriesId ?? e.id;
    const g = groups.get(key);
    if (g) g.push(e);
    else groups.set(key, [e]);
  }

  const listings: Listing[] = [];
  for (const [key, occ] of groups) {
    occ.sort((a, b) => a.start.localeCompare(b.start));
    const upcoming = occ.find((e) => new Date(e.end ?? e.start) >= now) ?? occ[0];
    const building = upcoming.buildingId ? (buildings.get(upcoming.buildingId) ?? null) : null;
    listings.push({
      key,
      event: upcoming,
      occurrences: occ,
      start: new Date(upcoming.start),
      end: upcoming.end ? new Date(upcoming.end) : null,
      building,
    });
  }

  const byTime = (a: Listing, b: Listing) => a.start.getTime() - b.start.getTime() || a.event.title.localeCompare(b.event.title);
  const cmp: Record<State['sort'], (a: Listing, b: Listing) => number> = {
    time: byTime,
    name: (a, b) => a.event.title.localeCompare(b.event.title, 'en', { sensitivity: 'base' }) || byTime(a, b),
    building: (a, b) =>
      (a.building?.name ?? '￿' + (a.event.locationText ?? '')).localeCompare(b.building?.name ?? '￿' + (b.event.locationText ?? '')) ||
      byTime(a, b),
  };
  listings.sort(cmp[s.sort]);

  const byBuilding = new Map<string, Listing[]>();
  const offMap: Derived['offMap'] = { unmatched: [], offcampus: [], online: [] };
  const otherCampus: Listing[] = [];
  for (const l of listings) {
    if (l.building && l.building.campus !== campus) {
      otherCampus.push(l);
    } else if (l.building) {
      const arr = byBuilding.get(l.building.id);
      if (arr) arr.push(l);
      else byBuilding.set(l.building.id, [l]);
    } else {
      const st = l.event.locationStatus === 'matched' ? 'unmatched' : l.event.locationStatus;
      offMap[st].push(l);
    }
  }
  for (const arr of byBuilding.values()) arr.sort(byTime);

  return { listings, byBuilding, offMap, otherCampus, total: listings.length };
}
