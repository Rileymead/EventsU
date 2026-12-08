import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './styles.css';
import './ui.css';

import maplibregl from 'maplibre-gl';
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import { CAMPUSES, type CampusId } from './campuses';
import { buildStyle } from './map/style';
import { BuildingLayer, labelPoints, type BuildingProps } from './map/buildings';
import { EventMarkers } from './map/markers';
import { store } from './store';
import { derive, type Derived, type Listing } from './derive';
import { Panel } from './ui/panel';
import { Card } from './ui/card';
import { esc } from './ui/dom';
import { TZ } from './time';
import type { BuildingInfo, EventsFile } from './types';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const campusId: CampusId = 'city';
const campus = CAMPUSES[campusId];
const [w, s, e, n] = campus.bbox;
const pad = 0.012;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// A camera in the URL (#zoom/lat/lng/bearing/pitch) skips the intro fly-in.
const hasHash = /^#[\d.]+\//.test(location.hash);
const intro = !reducedMotion && !hasHash;

const map = new maplibregl.Map({
  hash: true,
  container: 'map',
  style: buildStyle(campusId),
  center: campus.center,
  zoom: intro ? campus.zoom - 1.6 : campus.zoom,
  pitch: intro ? 20 : campus.pitch,
  bearing: intro ? campus.bearing - 40 : campus.bearing,
  minZoom: 13.5,
  maxZoom: 19.5,
  maxPitch: 78,
  maxBounds: [
    [w - pad, s - pad],
    [e + pad, n + pad],
  ],
  attributionControl: false,
  canvasContextAttributes: { antialias: true },
} as maplibregl.MapOptions);
(window as any).__map = map; // handy for debugging in the console

const buildingLayer = new BuildingLayer('street-labels');
map.addControl(buildingLayer.overlay as unknown as maplibregl.IControl);

// ---------- Data ----------
const buildings = new Map<string, BuildingInfo>();
let eventsFile: EventsFile | null = null;
let derived: Derived = { listings: [], byBuilding: new Map(), offMap: { online: [], offcampus: [], unmatched: [] }, otherCampus: [], total: 0 };
const lookup = new Map<string, Listing>();

async function loadJson<T>(path: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

async function loadBuildings(id: CampusId) {
  const fc = await loadJson<FeatureCollection<Polygon | MultiPolygon, BuildingProps>>(`data/${id}-buildings.geojson`);
  for (const f of fc.features) {
    const p = f.properties;
    buildings.set(p.id, {
      id: p.id,
      name: p.name ?? p.addr ?? 'Unnamed building',
      shortName: p.shortName,
      addr: p.addr,
      lng: p.cx,
      lat: p.cy,
      height: p.height,
      campus: p.campus,
    });
  }
  return fc;
}

const buildingsReady = loadBuildings(campusId);
// The other campus's buildings are loaded for names only, so its events can be listed.
const otherReady = loadBuildings(campusId === 'city' ? 'east' : 'city').catch(() => null);
// ?sample loads the labelled sample file instead of the real feeds.
const eventsPath = new URLSearchParams(location.search).has('sample') ? 'data/events.sample.json' : 'data/events.json';
const eventsReady = loadJson<EventsFile>(eventsPath).catch((err) => {
  console.error(err);
  return null;
});

// ---------- UI ----------
const panel = new Panel($('panel'), { onSelect: (key) => selectListing(key) });
const card = new Card($('card'), {
  onClose: () => closeCard(),
  onSelect: (key) => selectListing(key),
  onBackToBuilding: (id) => openBuilding(id),
});
const markers = new EventMarkers(map, { onBuilding: (id) => openBuilding(id) });
buildingLayer.onClick = (id) => openBuilding(id);

function recompute() {
  if (!eventsFile) return;
  derived = derive(eventsFile.events, buildings, store.state, campusId);
  lookup.clear();
  for (const l of derived.listings) lookup.set(l.key, l);
  panel.render(derived);
  markers.setData(derived.byBuilding, buildings);
  buildingLayer.setEventful(derived.byBuilding.keys());

  // Keep the open card consistent with the new filters.
  const st = store.state;
  if (st.selected && !lookup.has(st.selected)) closeCard();
  else if (!st.selected && st.building) {
    const ls = derived.byBuilding.get(st.building);
    if (ls?.length) card.showBuilding(buildings.get(st.building)!, ls, null);
    else closeCard();
  }
}

store.subscribe((st, prev) => {
  panel.syncControls();
  if (
    st.range !== prev.range ||
    st.date !== prev.date ||
    st.categories !== prev.categories ||
    st.sort !== prev.sort ||
    st.query !== prev.query
  ) {
    recompute();
  }
});

/** Pixels the side panel / card cover, so fly-to centres the target in the visible part of the map. */
function viewPadding(): maplibregl.PaddingOptions {
  const mobile = window.innerWidth < 760;
  if (mobile) {
    const cardEl = $('card');
    const sheet = cardEl.hidden ? 0 : Math.min(cardEl.offsetHeight, window.innerHeight * 0.6);
    return { top: 70, bottom: sheet + 30, left: 0, right: 0 };
  }
  const panelW = $('panel').offsetWidth + 24;
  const cardW = $('card').hidden ? 0 : $('card').offsetWidth + 24;
  return { top: 60, bottom: 40, left: panelW, right: cardW };
}

function flyToBuilding(b: BuildingInfo) {
  const zoom = Math.max(map.getZoom(), 17.1);
  map.flyTo({
    center: [b.lng, b.lat],
    zoom,
    pitch: Math.max(map.getPitch(), 52),
    padding: viewPadding(),
    duration: reducedMotion ? 0 : 1600,
    curve: 1.3,
    essential: true,
  });
}

function setSelectedBuilding(id: string | null) {
  buildingLayer.setSelected(id);
  markers.setSelected(id);
}

function selectListing(key: string) {
  const l = lookup.get(key);
  if (!l) return;
  const fromBuilding = l.building && (derived.byBuilding.get(l.building.id)?.length ?? 0) > 1 ? l.building : undefined;
  store.set({ selected: key, building: l.building?.id ?? null });
  panel.highlight(key);
  card.showEvent(l, { fromBuilding, buildingCount: fromBuilding ? derived.byBuilding.get(fromBuilding.id)!.length : 0 });
  const here = l.building && l.building.campus === campusId ? l.building : null;
  setSelectedBuilding(here?.id ?? null);
  if (here) flyToBuilding(here);
}

function openBuilding(id: string) {
  const ls = derived.byBuilding.get(id);
  const b = buildings.get(id);
  if (!ls?.length || !b) return;
  if (ls.length === 1) return selectListing(ls[0].key);
  store.set({ selected: null, building: id });
  panel.highlight(null);
  card.showBuilding(b, ls, null);
  setSelectedBuilding(id);
  flyToBuilding(b);
}

function closeCard() {
  card.hide();
  store.set({ selected: null, building: null });
  panel.highlight(null);
  setSelectedBuilding(null);
}

function showSourceBadge(f: EventsFile) {
  const sample = f.sources.filter((s) => s.status === 'sample');
  const errors = f.sources.filter((s) => s.status === 'error');
  const badge = $('data-badge');
  if (!sample.length && !errors.length) {
    badge.hidden = true;
    return;
  }
  badge.hidden = false;
  badge.classList.toggle('is-error', !sample.length && errors.length > 0);
  badge.textContent = sample.length === f.sources.length ? 'Sample data' : sample.length ? 'Partly sample data' : 'Some feeds failed';
  badge.title = f.sources.map((s) => `${s.label}: ${s.status === 'live' ? 'live' : s.status} (${s.note})`).join('\n');
  $('data-detail').innerHTML = f.sources
    .map((s) => `<li class="src-${s.status}"><b>${esc(s.label)}</b> ${s.status === 'live' ? `${s.count} events` : esc(s.note)}</li>`)
    .join('');
}

map.on('load', async () => {
  const fc = await buildingsReady;
  buildingLayer.setData(fc);
  (map.getSource('building-labels') as maplibregl.GeoJSONSource | undefined)?.setData(labelPoints(fc));
  await otherReady;
  eventsFile = await eventsReady;
  if (eventsFile) {
    for (const [id, name] of Object.entries(eventsFile.buildingNames ?? {})) {
      const b = buildings.get(id);
      if (b) b.name = name;
    }
    showSourceBadge(eventsFile);
    recompute();
  } else {
    $('list').innerHTML = '<div class="empty"><p>Could not load events.json. Run <code>npm run fetch-events</code>.</p></div>';
  }
  document.body.classList.add('ready');
  if (intro) map.flyTo({ ...camera(), padding: viewPadding(), duration: 3200, essential: true, curve: 1.2 });
});

function camera() {
  const c = CAMPUSES[campusId];
  return { center: c.center, zoom: c.zoom, pitch: c.pitch, bearing: c.bearing };
}

// ---------- HUD controls ----------
const ease = { duration: reducedMotion ? 0 : 700 };
$('zoom-in').onclick = () => map.zoomIn(ease);
$('zoom-out').onclick = () => map.zoomOut(ease);
$('compass').onclick = () => map.easeTo({ bearing: 0, ...ease });
$('tilt').onclick = () => map.easeTo({ pitch: map.getPitch() > 10 ? 0 : CAMPUSES[campusId].pitch, ...ease });
$('reset-view').onclick = () => {
  closeCard();
  map.flyTo({ ...camera(), padding: viewPadding(), duration: reducedMotion ? 0 : 1800, essential: true });
};
$('data-badge').onclick = () => $('data-detail').classList.toggle('is-open');

const compassIcon = $('compass').querySelector('svg')!;
const tiltBtn = $('tilt');
function syncControls() {
  compassIcon.style.transform = `rotate(${-map.getBearing()}deg)`;
  tiltBtn.textContent = map.getPitch() > 10 ? '3D' : '2D';
}
map.on('rotate', syncControls);
map.on('pitch', syncControls);
syncControls();

// ---------- Clock (America/Chicago) ----------
const clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' });
const tick = () => ($('clock').textContent = clockFmt.format(new Date()));
tick();
setInterval(tick, 15_000);
// Refresh "happening now" state once a minute.
setInterval(() => eventsFile && markers.setData(derived.byBuilding, buildings), 60_000);
