/**
 * Location text -> building matcher. Deterministic and conservative: it never guesses.
 *
 * A location matches a building only when a known name appears in the text as
 * whole words:
 *   - names, short names and street addresses from OpenStreetMap of buildings
 *     INSIDE a UNL campus boundary (two or more words, not shared by another building)
 *   - aliases listed in data/aliases.json
 * One-word aliases (e.g. "NU", "Avery", "Burnett") must start a part
 * of the location (parts are separated by , ; / | ( ) or a spaced dash).
 * If two different buildings match, the event is left unmatched.
 */
import { readFileSync } from 'node:fs';
import type { LocationStatus } from '../../src/types.ts';

export interface AliasFile {
  buildings: { id: string; name: string; aliases: string[]; displayName?: string }[];
  online: string[];
  offCampus: string[];
}

export interface BuildingRec {
  id: string;
  name: string | null;
  shortName: string | null;
  addr: string | null;
  campus: 'city' | 'east';
  onCampus: boolean;
}

export interface MatchResult {
  status: LocationStatus;
  buildingId: string | null;
  campus: 'city' | 'east' | null;
  room: string | null;
  /** Why it did not match (for the report). */
  reason?: string;
}

export function norm(s: string): string {
  return ` ${s} `
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/ street /g, ' st ')
    .replace(/ avenue /g, ' ave ')
    .replace(/ centre /g, ' center ')
    .replace(/\s+/g, ' ')
    .trim();
}

interface Alias {
  text: string; // normalised
  building: string;
  short: boolean;
  source: 'osm' | 'alias';
}

export class Matcher {
  private aliases: Alias[] = [];
  private buildings = new Map<string, BuildingRec>();
  private online: string[];
  private offCampus: string[];
  readonly warnings: string[] = [];

  constructor(buildings: BuildingRec[], file: AliasFile) {
    for (const b of buildings) this.buildings.set(b.id, b);

    // Implicit names from OSM, kept only when unambiguous.
    const implicit = new Map<string, Set<string>>();
    // Off-campus buildings (hotels, venues downtown…) only match through aliases.json,
    // so "Holiday Inn Express – Beatrice" can never land on a Lincoln hotel.
    for (const b of buildings) {
      if (!b.onCampus) continue;
      for (const n of [b.name, b.shortName, b.addr]) {
        if (!n) continue;
        const t = norm(n);
        if (t.split(' ').length < 2) continue;
        if (!implicit.has(t)) implicit.set(t, new Set());
        implicit.get(t)!.add(b.id);
      }
    }
    for (const [text, ids] of implicit) {
      if (ids.size === 1) this.aliases.push({ text, building: [...ids][0], short: false, source: 'osm' });
    }

    // Explicit aliases from the editable file always win over implicit ones.
    for (const entry of file.buildings) {
      const b = this.buildings.get(entry.id);
      if (!b) {
        this.warnings.push(`aliases.json: building id ${entry.id} ("${entry.name}") is not in the OSM data`);
        continue;
      }
      if (b.name && entry.name && norm(b.name) !== norm(entry.name)) {
        this.warnings.push(`aliases.json: ${entry.id} is "${b.name}" in OSM but labelled "${entry.name}"`);
      }
      for (const a of [entry.name, ...entry.aliases]) {
        const text = norm(a);
        if (!text) continue;
        this.aliases = this.aliases.filter((x) => !(x.text === text && x.source === 'osm'));
        const clash = this.aliases.find((x) => x.text === text && x.building !== entry.id);
        if (clash) this.warnings.push(`aliases.json: "${a}" is listed for both ${clash.building} and ${entry.id}`);
        const short = !text.includes(' '); // one-word aliases only count at the start of a location part
        this.aliases.push({ text, building: entry.id, short, source: 'alias' });
      }
    }
    this.aliases.sort((a, b) => b.text.length - a.text.length);
    this.online = file.online.map(norm);
    this.offCampus = file.offCampus.map(norm);
  }

  building(id: string) {
    return this.buildings.get(id);
  }

  /** Display names from aliases.json for buildings OSM leaves unnamed. */
  displayNames(file: AliasFile): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of file.buildings) {
      const b = this.buildings.get(e.id);
      if (!b) continue;
      if (e.displayName) out[e.id] = e.displayName;
      else if (!b.name) out[e.id] = e.name;
    }
    return out;
  }

  match(raw: string | null | undefined, hints: { online?: boolean } = {}): MatchResult {
    const text = (raw ?? '').trim();
    if (!text) {
      return hints.online
        ? { status: 'online', buildingId: null, campus: null, room: null }
        : { status: 'unmatched', buildingId: null, campus: null, room: null, reason: 'no location given' };
    }

    const segments = text
      .split(/[,;:/|()]|\s[-–—]\s|\s[-–—]|[-–—]\s/)
      .map((s) => s.trim())
      .filter(Boolean);

    interface Hit { building: string; seg: number; start: number; end: number; alias: Alias }
    const hits: Hit[] = [];
    segments.forEach((seg, si) => {
      const n = ` ${norm(seg)} `;
      for (const a of this.aliases) {
        let from = 0;
        for (;;) {
          const i = n.indexOf(` ${a.text} `, from);
          if (i < 0) break;
          if (!a.short || i === 0) hits.push({ building: a.building, seg: si, start: i, end: i + a.text.length + 1, alias: a });
          from = i + 1;
        }
      }
    });

    // Drop hits that sit inside a longer hit in the same segment ("Love Library" inside "Love Library South").
    const kept = hits.filter(
      (h) => !hits.some((o) => o !== h && o.seg === h.seg && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start),
    );
    const ids = new Set(kept.map((h) => h.building));

    if (ids.size === 1) {
      const h = kept[0];
      const b = this.buildings.get(h.building)!;
      return { status: 'matched', buildingId: b.id, campus: b.campus, room: roomFrom(segments, h.seg, h.alias.text) };
    }
    if (ids.size > 1) {
      return {
        status: 'unmatched',
        buildingId: null,
        campus: null,
        room: null,
        reason: `ambiguous: ${[...ids].map((id) => this.buildings.get(id)?.name ?? id).join(' / ')}`,
      };
    }

    const n = ` ${norm(text)} `;
    if (hints.online || this.online.some((o) => n.includes(` ${o} `))) {
      return { status: 'online', buildingId: null, campus: null, room: null };
    }
    if (this.offCampus.some((o) => n.includes(` ${o} `))) {
      return { status: 'offcampus', buildingId: null, campus: null, room: null };
    }
    return { status: 'unmatched', buildingId: null, campus: null, room: null, reason: 'no alias' };
  }
}

/** Text left in the matched segment after the building name, if it looks like a room. */
function roomFrom(segments: string[], seg: number, aliasNorm: string): string | null {
  const s = segments[seg];
  // Split after hyphens too, so "Center-Van Brunt" counts as two words like its normalised form.
  const words = s.split(/\s+|(?<=[-–])/).filter(Boolean);
  const aliasWords = aliasNorm.split(' ').length;
  // The alias is usually at the start of the segment; take what follows it.
  const n = norm(s);
  if (!n.startsWith(aliasNorm)) {
    // e.g. "Fitness Room in City Campus Rec Center": the room is before the building name.
    const before = s.slice(0, Math.max(0, s.toLowerCase().indexOf(' in ')));
    return before && before.length <= 40 ? before.trim() : null;
  }
  const rest = words.slice(aliasWords).join(' ').replace(/^[\s,:#-]+/, '').trim();
  // The alias is itself a room ("Regency Suite B"): keep the whole text.
  if (/^[a-z0-9]{1,3}$/i.test(rest) && /\b(suite|room|ballroom|auditorium|lounge)\b/.test(aliasNorm)) return s.trim();
  if (rest && rest.length <= 40) return rest;
  // Otherwise the next segment may be the room ("Nebraska Hall - W183").
  const next = segments[seg + 1];
  if (next && next.length <= 30 && /\d|room|suite|auditorium|lounge|ballroom|theat/i.test(next)) return next;
  return null;
}

export function loadAliasFile(path: URL): AliasFile {
  return JSON.parse(readFileSync(path, 'utf8')) as AliasFile;
}
