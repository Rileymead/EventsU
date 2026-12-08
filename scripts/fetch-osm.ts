/**
 * Downloads building footprints, streets and campus outlines from OpenStreetMap
 * (via the Overpass API) and saves them as local GeoJSON in public/data/.
 *
 *   npm run fetch-osm            # both campuses
 *   npm run fetch-osm -- city    # one campus
 *
 * Map data © OpenStreetMap contributors, ODbL.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import osmtogeojson from 'osmtogeojson';
import centroid from '@turf/centroid';
import area from '@turf/area';
import type { Feature, FeatureCollection, Polygon, MultiPolygon, Position } from 'geojson';
import { CAMPUSES, type CampusId } from '../src/campuses.ts';
import { USER_AGENT } from './net.ts';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const OUT_DIR = new URL('../public/data/', import.meta.url);
const LEVEL_HEIGHT = 3.5; // metres per storey

/** Height guesses (metres) by building=* value when OSM has neither height nor levels. */
const DEFAULT_HEIGHT: Record<string, number> = {
  university: 16, college: 16, school: 12, dormitory: 24, apartments: 18,
  residential: 10, house: 7, detached: 7, garage: 3.5, garages: 3.5, shed: 3,
  parking: 12, stadium: 32, grandstand: 14, sports_hall: 16, sports_centre: 16,
  church: 14, commercial: 10, retail: 7, office: 16, industrial: 9, warehouse: 9,
  greenhouse: 5, roof: 5, service: 4, hospital: 16, civic: 14, public: 12,
  government: 14, hotel: 24, train_station: 8, transportation: 8, kiosk: 3,
};
const FALLBACK_HEIGHT = 10;

async function overpass(query: string): Promise<unknown> {
  let lastErr: unknown;
  for (let round = 0; round < 10; round++) {
    if (round) {
      console.log(`  retrying in ${Math.min(15 * round, 60)}s…`);
      await new Promise((r) => setTimeout(r, Math.min(15_000 * round, 60_000)));
    }
    for (const url of ENDPOINTS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': USER_AGENT },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(180_000),
        });
        const text = await res.text();
        if (!res.ok || !text.trimStart().startsWith('{')) {
          const msg = text.match(/Error<\/strong>:([^<]*)/)?.[1]?.trim() ?? `HTTP ${res.status}`;
          throw new Error(msg.slice(0, 160));
        }
        const json = JSON.parse(text);
        if (json.remark && /error/i.test(json.remark)) throw new Error(json.remark);
        console.log(`  fetched from ${new URL(url).host}`);
        return json;
      } catch (err) {
        console.warn(`  ${new URL(url).host} failed: ${(err as Error).message}`);
        lastErr = err;
      }
    }
  }
  throw lastErr;
}

function parseMetres(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined;
  const m = v.trim().match(/^([\d.]+)\s*(m|meters?|ft|')?$/i);
  if (!m) return undefined;
  const n = parseFloat(m[1]);
  if (!isFinite(n) || n <= 0) return undefined;
  return m[2] && /ft|'/i.test(m[2]) ? n * 0.3048 : n;
}

function parseNum(v: unknown): number | undefined {
  if (typeof v !== 'string') return undefined;
  const n = parseFloat(v);
  return isFinite(n) && n >= 0 ? n : undefined;
}

function estimateHeight(t: Record<string, string>): { height: number; minHeight: number; estimated: boolean } {
  const minHeight = parseMetres(t.min_height) ?? (parseNum(t['building:min_level']) ?? 0) * LEVEL_HEIGHT;
  const h = parseMetres(t.height) ?? parseMetres(t['building:height']);
  if (h) return { height: Math.max(h, minHeight + 1), minHeight, estimated: false };
  const levels = parseNum(t['building:levels']);
  if (levels) {
    const roof = parseNum(t['roof:levels']) ?? 0;
    return { height: Math.max((levels + roof * 0.5) * LEVEL_HEIGHT, minHeight + 1), minHeight, estimated: true };
  }
  const guess = DEFAULT_HEIGHT[t.building] ?? DEFAULT_HEIGHT[t.amenity] ?? FALLBACK_HEIGHT;
  return { height: Math.max(guess, minHeight + 1), minHeight, estimated: true };
}

function pointInRing(p: Position, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pointInPoly(p: Position, g: Polygon | MultiPolygon): boolean {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.some((rings) => pointInRing(p, rings[0]) && !rings.slice(1).some((h) => pointInRing(p, h)));
}

const round = (n: number, d = 6) => Math.round(n * 10 ** d) / 10 ** d;
function roundCoords(c: any): any {
  return typeof c[0] === 'number' ? [round(c[0]), round(c[1])] : c.map(roundCoords);
}

async function fetchCampus(id: CampusId) {
  const campus = CAMPUSES[id];
  const [w, s, e, n] = campus.bbox;
  const bb = `${s},${w},${n},${e}`;
  console.log(`\n${campus.name} (${bb})`);
  const query = `[out:json][timeout:150];
(
  way["building"](${bb});
  relation["building"](${bb});
  way["highway"](${bb});
  way["amenity"="university"](${bb});
  relation["amenity"="university"](${bb});
  way["leisure"~"^(pitch|stadium|track|park)$"](${bb});
);
out body; >; out skel qt;`;
  const osm = await overpass(query);
  const gj = osmtogeojson(osm as any) as FeatureCollection;

  const campusAreas = gj.features.filter(
    (f) =>
      f.properties?.amenity === 'university' &&
      /nebraska/i.test(String(f.properties?.name ?? '')) &&
      (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'),
  ) as Feature<Polygon | MultiPolygon>[];

  const buildings: Feature[] = [];
  const roads: Feature[] = [];
  const grounds: Feature[] = [];

  for (const f of gj.features) {
    const t = (f.properties ?? {}) as Record<string, string>;
    const osmId = String(f.id ?? t.id ?? ''); // e.g. "way/123"
    const gtype = f.geometry.type;
    if (t.building && (gtype === 'Polygon' || gtype === 'MultiPolygon')) {
      const c = centroid(f).geometry.coordinates;
      if (c[0] < w || c[0] > e || c[1] < s || c[1] > n) continue;
      const { height, minHeight, estimated } = estimateHeight(t);
      const onCampus =
        campusAreas.some((a) => pointInPoly(c, a.geometry)) || /university of nebraska|unl\b/i.test(t.operator ?? '');
      const addr = t['addr:housenumber'] && t['addr:street'] ? `${t['addr:housenumber']} ${t['addr:street']}` : undefined;
      buildings.push({
        type: 'Feature',
        id: osmId,
        geometry: { ...f.geometry, coordinates: roundCoords((f.geometry as Polygon).coordinates) } as Polygon,
        properties: {
          id: osmId.replace('/', ':'), // "way:123" — stable id referenced by data/aliases.json
          name: t.name ?? null,
          shortName: t.short_name ?? t.alt_name ?? t.ref ?? null,
          addr: addr ?? null,
          type: t.building,
          height: round(height, 1),
          minHeight: round(minHeight, 1),
          heightEstimated: estimated,
          onCampus,
          campus: id,
          area: Math.round(area(f)),
          cx: round(c[0]),
          cy: round(c[1]),
        },
      });
    } else if (
      t.name &&
      /^(stadium|pitch|track)$/.test(t.leisure ?? '') &&
      (gtype === 'Polygon' || gtype === 'MultiPolygon')
    ) {
      // Named sports venues without a building outline (e.g. Hawks Field) become
      // low "venue" shapes so markers and location aliases can point at them.
      const c = centroid(f).geometry.coordinates;
      if (c[0] >= w && c[0] <= e && c[1] >= s && c[1] <= n) {
        buildings.push({
          type: 'Feature',
          id: osmId,
          geometry: { ...f.geometry, coordinates: roundCoords((f.geometry as Polygon).coordinates) } as Polygon,
          properties: {
            id: osmId.replace('/', ':'),
            name: t.name,
            shortName: t.short_name ?? t.alt_name ?? null,
            addr: null,
            type: `venue:${t.leisure}`,
            height: t.leisure === 'stadium' ? 4 : 1,
            minHeight: 0,
            heightEstimated: true,
            onCampus: campusAreas.some((a) => pointInPoly(c, a.geometry)),
            campus: id,
            area: Math.round(area(f)),
            cx: round(c[0]),
            cy: round(c[1]),
          },
        });
      }
      grounds.push({
        type: 'Feature',
        geometry: { ...f.geometry, coordinates: roundCoords((f.geometry as Polygon).coordinates) } as Polygon,
        properties: { kind: t.leisure, name: t.name ?? null },
      });
    } else if (t.highway && gtype === 'LineString') {
      const cls = /^(motorway|trunk|primary|secondary)/.test(t.highway)
        ? 'major'
        : /^(tertiary|unclassified|residential|living_street)/.test(t.highway)
          ? 'minor'
          : /^(service)/.test(t.highway)
            ? 'service'
            : 'path';
      roads.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: roundCoords((f.geometry as any).coordinates) },
        properties: { cls, name: t.name ?? null },
      });
    } else if (t.leisure && (gtype === 'Polygon' || gtype === 'MultiPolygon')) {
      grounds.push({
        type: 'Feature',
        geometry: { ...f.geometry, coordinates: roundCoords((f.geometry as Polygon).coordinates) } as Polygon,
        properties: { kind: t.leisure, name: t.name ?? null },
      });
    }
  }

  const campusFc: FeatureCollection = {
    type: 'FeatureCollection',
    features: campusAreas.map((a) => ({
      type: 'Feature',
      geometry: { ...a.geometry, coordinates: roundCoords(a.geometry.coordinates) } as Polygon,
      properties: { name: a.properties?.name ?? null },
    })),
  };

  mkdirSync(OUT_DIR, { recursive: true });
  const write = (name: string, features: Feature[] | FeatureCollection) => {
    const fc = Array.isArray(features) ? { type: 'FeatureCollection', features } : features;
    writeFileSync(new URL(`${id}-${name}.geojson`, OUT_DIR), JSON.stringify(fc));
  };
  write('buildings', buildings);
  write('roads', roads);
  write('grounds', grounds);
  write('campus', campusFc);

  const named = buildings.filter((b) => b.properties!.name).length;
  const real = buildings.filter((b) => !b.properties!.heightEstimated).length;
  const lv = buildings.filter((b) => b.properties!.heightEstimated).length;
  console.log(
    `  ${buildings.length} buildings (${named} named, ${buildings.filter((b) => b.properties!.onCampus).length} on campus; ` +
      `${real} with height tags, ${lv} estimated), ${roads.length} road segments, ${grounds.length} grounds, ${campusAreas.length} campus outlines`,
  );
}

const arg = process.argv[2] as CampusId | undefined;
const ids: CampusId[] = arg ? [arg] : ['city', 'east'];
for (const id of ids) await fetchCampus(id);
writeFileSync(
  new URL('osm-meta.json', OUT_DIR),
  JSON.stringify({ fetchedAt: new Date().toISOString(), attribution: '© OpenStreetMap contributors (ODbL)' }, null, 2),
);
