import maplibregl, { type StyleSpecification } from 'maplibre-gl';
import { THEME, PACK, EXPLORE_PALETTE } from '../theme';
import type { CampusId } from '../campuses';

const base = import.meta.env.BASE_URL;
// Absolute URLs (MapLibre requires them). Built by string concatenation so the
// {fontstack}/{range} placeholders are not percent-encoded.
const root = new URL(base, window.location.href).href;
const abs = (p: string) => root + p;

/**
 * Map label glyphs. Each range is stored as JSON ({"pbf": "<base64>"}) in public/fonts/<font-slug>/,
 * not as raw .pbf files in folders with spaces, so any static host serves them (some hosts refuse
 * unknown file types). This protocol turns them back into the binary MapLibre expects; a range we
 * don't ship comes back empty, so those characters are simply left out.
 */
const GLYPHS = 'eventu-glyphs';
maplibregl.addProtocol(GLYPHS, async (params) => {
  const [stack, range] = params.url.slice(`${GLYPHS}://`.length).split('/');
  const slug = decodeURIComponent(stack).split(',')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const res = await fetch(abs(`fonts/${slug}/${range}.json`));
  if (!res.ok) return { data: new ArrayBuffer(0) };
  const bin = atob(((await res.json()) as { pbf: string }).pbf);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { data: bytes.buffer };
});
const glyphs = `${GLYPHS}://{fontstack}/{range}`;

export const dataUrl = (campus: CampusId, name: string) => abs(`data/${campus}-${name}.json`);

/** MapLibre style: no basemap tiles at all, only our local GeoJSON. */
export function buildStyle(campus: CampusId): StyleSpecification {
  return PACK === 'holo' ? holoStyle(campus) : exploreStyle(campus);
}

/** Original holographic night style. */
function holoStyle(campus: CampusId): StyleSpecification {
  const data = (name: string) => abs(`data/${campus}-${name}.json`);
  return {
    version: 8,
    glyphs,
    sources: {
      campus: { type: 'geojson', data: data('campus') },
      grounds: { type: 'geojson', data: data('grounds') },
      roads: { type: 'geojson', data: data('roads') },
      // Filled in at runtime with one point per named building.
      'building-labels': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': THEME.bg } },
      {
        id: 'campus-fill',
        type: 'fill',
        source: 'campus',
        paint: { 'fill-color': THEME.scarlet, 'fill-opacity': 0.045 },
      },
      {
        id: 'grounds-fill',
        type: 'fill',
        source: 'grounds',
        paint: { 'fill-color': '#0f2b3f', 'fill-opacity': 0.55 },
      },
      {
        id: 'grounds-line',
        type: 'line',
        source: 'grounds',
        paint: { 'line-color': '#1d4a66', 'line-width': 0.8, 'line-opacity': 0.7 },
      },
      {
        id: 'roads-path',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'cls'], 'path'],
        minzoom: 15,
        paint: {
          'line-color': THEME.path,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.4, 18, 1.2],
          'line-dasharray': [2, 2],
        },
      },
      {
        id: 'roads-service',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'cls'], 'service'],
        paint: {
          'line-color': THEME.streetService,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.4, 18, 2.5],
        },
      },
      {
        id: 'roads-glow',
        type: 'line',
        source: 'roads',
        filter: ['in', ['get', 'cls'], ['literal', ['major', 'minor']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': THEME.streetMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3, 18, 14],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 14, 3, 18, 10],
          'line-opacity': 0.22,
        },
      },
      {
        id: 'roads-minor',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'cls'], 'minor'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': THEME.streetMinor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 18, 4],
        },
      },
      {
        id: 'roads-major',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'cls'], 'major'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': THEME.streetMajor,
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1, 18, 6],
        },
      },
      {
        id: 'campus-outline',
        type: 'line',
        source: 'campus',
        paint: {
          'line-color': THEME.scarlet,
          'line-width': 1.2,
          'line-opacity': 0.38,
          'line-dasharray': [4, 3],
        },
      },
      {
        id: 'street-labels',
        type: 'symbol',
        source: 'roads',
        minzoom: 15.5,
        filter: ['all', ['==', ['typeof', ['get', 'name']], 'string'], ['in', ['get', 'cls'], ['literal', ['major', 'minor']]]],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['upcase', ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': 9.5,
          'text-letter-spacing': 0.18,
          'text-max-angle': 30,
          'symbol-spacing': 320,
        },
        paint: {
          'text-color': THEME.label,
          'text-opacity': 0.75,
          'text-halo-color': THEME.bg,
          'text-halo-width': 1.4,
        },
      },
      {
        id: 'building-labels',
        type: 'symbol',
        source: 'building-labels',
        minzoom: 15.2,
        filter: ['any', ['>=', ['zoom'], 16.6], ['get', 'major']],
        layout: {
          'text-field': ['upcase', ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 15, 9, 18, 12],
          'text-letter-spacing': 0.12,
          'text-max-width': 9,
          'text-padding': 4,
          'symbol-sort-key': ['-', 0, ['get', 'area']],
        },
        paint: {
          'text-color': THEME.cream,
          'text-opacity': 0.62,
          'text-halo-color': THEME.bgDeep,
          'text-halo-width': 1.6,
          'text-halo-blur': 0.5,
        },
      },
    ],
  };
}

/** "Explore" pack: a clean maps-app look with cased roads, green grounds and sentence-case labels. */
function exploreStyle(campus: CampusId): StyleSpecification {
  const P = EXPLORE_PALETTE.map;
  const data = (name: string) => abs(`data/${campus}-${name}.json`);
  const roadW = (cls: string, z14: number, z18: number) => ({
    filter: ['==', ['get', 'cls'], cls] as any,
    layout: { 'line-cap': 'round', 'line-join': 'round' } as const,
    width: ['interpolate', ['exponential', 1.5], ['zoom'], 14, z14, 18, z18] as any,
    // Outline: the same curve, a little wider.
    casing: ['interpolate', ['exponential', 1.5], ['zoom'], 14, z14 + 0.8, 18, z18 + 2.4] as any,
  });
  const major = roadW('major', 2.2, 15);
  const minor = roadW('minor', 1.2, 9);
  const service = roadW('service', 0.5, 4);
  const casing = P.casing ?? P.land;

  return {
    version: 8,
    glyphs,
    ...(P.sky
      ? {
          sky: {
            'sky-color': P.sky.sky,
            'horizon-color': P.sky.horizon,
            'fog-color': P.sky.fog,
            'sky-horizon-blend': 0.6,
            'horizon-fog-blend': 0.7,
            'fog-ground-blend': 0.85,
            'atmosphere-blend': 0,
          },
        }
      : {}),
    sources: {
      campus: { type: 'geojson', data: data('campus') },
      grounds: { type: 'geojson', data: data('grounds') },
      roads: { type: 'geojson', data: data('roads') },
      'building-labels': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': P.land } },
      { id: 'campus-fill', type: 'fill', source: 'campus', paint: { 'fill-color': P.campus, 'fill-opacity': P.campusOpacity } },
      {
        id: 'grounds-fill',
        type: 'fill',
        source: 'grounds',
        paint: {
          'fill-color': ['match', ['get', 'kind'], 'park', P.park, P.pitch],
          'fill-outline-color': P.groundsLine,
        },
      },
      {
        id: 'roads-path',
        type: 'line',
        source: 'roads',
        filter: ['==', ['get', 'cls'], 'path'],
        minzoom: 15,
        paint: {
          'line-color': P.path,
          'line-width': ['interpolate', ['linear'], ['zoom'], 15, 0.6, 18, 1.6],
          'line-dasharray': [2, 1.6],
        },
      },
      { id: 'roads-service-case', type: 'line', source: 'roads', filter: service.filter, layout: service.layout, minzoom: 15, paint: { 'line-color': casing, 'line-width': service.casing } },
      { id: 'roads-minor-case', type: 'line', source: 'roads', filter: minor.filter, layout: minor.layout, paint: { 'line-color': casing, 'line-width': minor.casing } },
      { id: 'roads-major-case', type: 'line', source: 'roads', filter: major.filter, layout: major.layout, paint: { 'line-color': casing, 'line-width': major.casing } },
      { id: 'roads-service', type: 'line', source: 'roads', filter: service.filter, layout: service.layout, paint: { 'line-color': P.service, 'line-width': service.width } },
      { id: 'roads-minor', type: 'line', source: 'roads', filter: minor.filter, layout: minor.layout, paint: { 'line-color': P.minor, 'line-width': minor.width } },
      { id: 'roads-major', type: 'line', source: 'roads', filter: major.filter, layout: major.layout, paint: { 'line-color': P.major, 'line-width': major.width } },
      {
        id: 'campus-outline',
        type: 'line',
        source: 'campus',
        paint: { 'line-color': P.campusLine, 'line-width': 1.5, 'line-opacity': P.campusLineOpacity },
      },
      {
        id: 'street-labels',
        type: 'symbol',
        source: 'roads',
        minzoom: 15,
        filter: ['all', ['==', ['typeof', ['get', 'name']], 'string'], ['in', ['get', 'cls'], ['literal', ['major', 'minor']]]],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 15, 10, 18, 12.5],
          'text-max-angle': 30,
          'symbol-spacing': 340,
        },
        paint: { 'text-color': P.label, 'text-halo-color': P.labelHalo, 'text-halo-width': 1.4 },
      },
      {
        id: 'building-labels',
        type: 'symbol',
        source: 'building-labels',
        minzoom: 15.2,
        filter: ['any', ['>=', ['zoom'], 16.6], ['get', 'major']],
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 15, 10.5, 18, 13],
          'text-max-width': 8,
          'text-padding': 4,
          'symbol-sort-key': ['-', 0, ['get', 'area']],
        },
        paint: { 'text-color': P.poi, 'text-halo-color': P.poiHalo, 'text-halo-width': 1.6 },
      },
    ],
  } as StyleSpecification;
}
