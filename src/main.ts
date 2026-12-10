import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import './styles.css';
import './ui.css';
import './packs/common.css';
import './packs/explore.css';

import maplibregl from 'maplibre-gl';
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import { CAMPUSES, type CampusId } from './campuses';
import { buildStyle, dataUrl } from './map/style';
import { BuildingLayer, labelPoints, type BuildingProps } from './map/buildings';
import { EventMarkers } from './map/markers';
import { store, type SortKey } from './store';
import { derive, type Derived, type Listing } from './derive';
import { Panel } from './ui/panel';
import { Card } from './ui/card';
import { Sheet } from './ui/sheet';
import { esc } from './ui/dom';
import { initStylePanel } from './ui/stylePanel';
import { PACK } from './theme';
import { CATEGORIES } from './categories';
import { TZ, todayYmd, ymdOf, type Range } from './time';
import { loadWeather, renderWeather } from './weather';
import type { BuildingInfo, Category, EventsFile } from './types';

type BuildingFC = FeatureCollection<Polygon | MultiPolygon, BuildingProps>;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- State from the URL (?campus=east&range=day&date=2026-12-10&cats=sports,arts&q=…&sort=name) ----------
const params = new URLSearchParams(location.search);
let campusId: CampusId = params.get('campus') === 'east' ? 'east' : 'city';
{
  const range = params.get('range') as Range | null;
  const date = params.get('date');
  const cats = params.get('cats');
  const sort = params.get('sort') as SortKey | null;
  const valid = new Set<string>(CATEGORIES.map((c) => c.id));
  store.state = {
    ...store.state,
    range: range && ['day', 'week', 'month'].includes(range) ? range : store.state.range,
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : store.state.date,
    categories: cats ? new Set(cats.split(',').filter((c): c is Category => valid.has(c))) : store.state.categories,
    sort: sort && ['time', 'name', 'building'].includes(sort) ? sort : store.state.sort,
    query: params.get('q') ?? '',
  };
}

/** Mirror filters into the query string so a view can be bookmarked or shared. */
function writeUrl() {
  const s = store.state;
  const parts: string[] = [];
  const add = (k: string, v?: string) => parts.push(v === undefined ? k : `${k}=${encodeURIComponent(v)}`);
  if (params.has('sample')) add('sample');
  if (params.has('theme')) add('theme', PACK);
  if (campusId !== 'city') add('campus', campusId);
  if (s.range !== 'week') add('range', s.range);
  if (s.date !== todayYmd()) add('date', s.date);
  if (s.categories.size !== CATEGORIES.length) add('cats', [...s.categories].join(','));
  if (s.sort !== 'time') add('sort', s.sort);
  if (s.query) add('q', s.query);
  history.replaceState(null, '', `${location.pathname}${parts.length ? `?${parts.join('&')}` : ''}${location.hash}`);
}

// ---------- Map ----------
const bounds = (id: CampusId): maplibregl.LngLatBoundsLike => {
  const [w, s, e, n] = CAMPUSES[id].bbox;
  const pad = 0.012;
  return [
    [w - pad, s - pad],
    [e + pad, n + pad],
  ];
};
const camera = () => {
  const c = CAMPUSES[campusId];
  return { center: c.center, zoom: c.zoom, pitch: c.pitch, bearing: c.bearing };
};

// A camera in the URL (#zoom/lat/lng/bearing/pitch) skips the intro fly-in.
const hasHash = /^#[\d.]+\//.test(location.hash);
const intro = !reducedMotion && !hasHash;
const start = CAMPUSES[campusId];

const map = new maplibregl.Map({
  hash: true,
  container: 'map',
  style: buildStyle(campusId),
  center: start.center,
  zoom: intro ? start.zoom - 1.6 : start.zoom,
  pitch: intro ? 20 : start.pitch,
  bearing: intro ? start.bearing - 40 : start.bearing,
  minZoom: 13.5,
  maxZoom: 19.5,
  maxPitch: 78,
  maxBounds: bounds(campusId),
  attributionControl: false,
  canvasContextAttributes: { antialias: true },
} as maplibregl.MapOptions);
(window as any).__map = map; // handy for debugging in the console

const buildingLayer = new BuildingLayer('street-labels');
map.addControl(buildingLayer.overlay as unknown as maplibregl.IControl);

// ---------- Data ----------
const buildings = new Map<string, BuildingInfo>();
const footprints = new Map<CampusId, Promise<BuildingFC>>();
let eventsFile: EventsFile | null = null;
let derived: Derived = { listings: [], byBuilding: new Map(), offMap: { online: [], offcampus: [], unmatched: [] }, otherCampus: [], total: 0 };
const lookup = new Map<string, Listing>();

async function loadJson<T>(path: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json() as Promise<T>;
}

/** Apply names from events.json (unnamed buildings, display-name overrides) to the footprints. */
function withNames(fc: BuildingFC): BuildingFC {
  const names = eventsFile?.buildingNames ?? {};
  for (const f of fc.features) if (names[f.properties.id]) f.properties.name = names[f.properties.id];
  return fc;
}

/** Buildings of one campus: footprints for the 3D layer, plus name/position info for the UI. */
function loadBuildings(id: CampusId): Promise<BuildingFC> {
  if (!footprints.has(id)) {
    footprints.set(
      id,
      loadJson<BuildingFC>(`data/${id}-buildings.geojson`).then((fc) => {
        for (const f of fc.features) {
          const p = f.properties;
          if (buildings.has(p.id)) continue;
          buildings.set(p.id, {
            id: p.id,
            name: eventsFile?.buildingNames?.[p.id] ?? p.name ?? p.addr ?? 'Unnamed building',
            shortName: p.shortName,
            addr: p.addr,
            lng: p.cx,
            lat: p.cy,
            height: p.height,
            campus: p.campus,
          });
        }
        return fc;
      }),
    );
  }
  return footprints.get(id)!;
}

const other = (id: CampusId): CampusId => (id === 'city' ? 'east' : 'city');
const currentReady = loadBuildings(campusId);
// The other campus's buildings are loaded too (names/positions), so its events can be listed.
const otherReady = loadBuildings(other(campusId)).catch(() => null);
// ?sample loads the labelled sample file instead of the real feeds.
const eventsPath = params.has('sample') ? 'data/events.sample.json' : 'data/events.json';
const eventsReady = loadJson<EventsFile>(eventsPath).catch((err) => {
  console.error(err);
  return null;
});

// ---------- UI ----------
const panel = new Panel($('panel'), { onSelect: (key) => selectListing(key) });
const sheet = new Sheet($('panel'), $('sheet-handle'), () => {});
const card = new Card($('card'), {
  onClose: () => closeCard(),
  onSelect: (key) => selectListing(key),
  onBackToBuilding: (id) => openBuilding(id),
});
const markers = new EventMarkers(map, { onBuilding: (id) => openBuilding(id) });
buildingLayer.onClick = (id) => openBuilding(id);
const qInput = $<HTMLInputElement>('q');
qInput.value = store.state.query;
qInput.addEventListener('focus', () => sheet.state !== 'full' && sheet.set('full'));

function recompute() {
  if (!eventsFile) return;
  derived = derive(eventsFile.events, buildings, store.state, campusId);
  lookup.clear();
  for (const l of derived.listings) lookup.set(l.key, l);
  panel.render(derived, CAMPUSES[other(campusId)].name);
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
    writeUrl();
  }
});

/** Pixels the side panel / card / bottom sheet cover, so fly-to centres the target in the visible map. */
function viewPadding(): maplibregl.PaddingOptions {
  if (sheet.mobile) {
    const cardEl = $('card');
    const covered = cardEl.hidden ? sheet.visibleHeight() : Math.min(cardEl.offsetHeight, window.innerHeight * 0.62);
    return { top: 80, bottom: covered + 20, left: 0, right: 0 };
  }
  const panelW = $('panel').offsetWidth + 24;
  const cardW = $('card').hidden ? 0 : $('card').offsetWidth + 24;
  return { top: 60, bottom: 40, left: panelW, right: cardW };
}

function flyToBuilding(b: BuildingInfo) {
  map.flyTo({
    center: [b.lng, b.lat],
    zoom: Math.max(map.getZoom(), sheet.mobile ? 16.8 : 17.1),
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
  // An event on the other campus: switch campus first, then select it there.
  if (l.building && l.building.campus !== campusId) {
    void switchCampus(l.building.campus as CampusId, false).then(() => selectListing(key));
    return;
  }
  const count = l.building ? (derived.byBuilding.get(l.building.id)?.length ?? 0) : 0;
  const fromBuilding = l.building && count > 1 ? l.building : undefined;
  store.set({ selected: key, building: l.building?.id ?? null });
  panel.highlight(key);
  if (sheet.mobile) sheet.set('peek');
  card.showEvent(l, { fromBuilding, buildingCount: count });
  setSelectedBuilding(l.building?.id ?? null);
  if (l.building) flyToBuilding(l.building);
}

function openBuilding(id: string) {
  const ls = derived.byBuilding.get(id);
  const b = buildings.get(id);
  if (!ls?.length || !b) return;
  if (ls.length === 1) return selectListing(ls[0].key);
  store.set({ selected: null, building: id });
  panel.highlight(null);
  if (sheet.mobile) sheet.set('peek');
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

// ---------- Campus toggle ----------
let switching: Promise<void> | null = null;
async function switchCampus(id: CampusId, longFlight = true) {
  if (id === campusId) return switching ?? undefined;
  closeCard();
  campusId = id;
  syncCampusUi();
  switching = (async () => {
    const fc = await loadBuildings(id);
    for (const name of ['campus', 'grounds', 'roads']) {
      (map.getSource(name) as maplibregl.GeoJSONSource).setData(dataUrl(id, name));
    }
    (map.getSource('building-labels') as maplibregl.GeoJSONSource).setData(labelPoints(withNames(fc)));
    buildingLayer.setData(fc);
    recompute();
    writeUrl();
    map.setMaxBounds(null);
    await new Promise<void>((resolve) => {
      map.once('moveend', () => resolve());
      map.flyTo({ ...camera(), padding: viewPadding(), duration: reducedMotion ? 0 : longFlight ? 2200 : 1300, essential: true });
    });
    map.setMaxBounds(bounds(id));
  })();
  await switching;
  switching = null;
}

function syncCampusUi() {
  $('campus-name').textContent = CAMPUSES[campusId].name;
  document.querySelectorAll<HTMLButtonElement>('[data-campus]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.campus === campusId)));
}
document.querySelectorAll<HTMLButtonElement>('[data-campus]').forEach((b) => {
  b.onclick = () => void switchCampus(b.dataset.campus as CampusId);
});
syncCampusUi();

// ---------- Data status badge ----------
function showSourceBadge(f: EventsFile) {
  const sample = f.sources.filter((s) => s.status === 'sample');
  const errors = f.sources.filter((s) => s.status === 'error');
  const badge = $('data-badge');
  badge.hidden = false;
  badge.classList.toggle('is-live', !sample.length && !errors.length);
  badge.classList.toggle('is-error', !sample.length && errors.length > 0);
  badge.textContent = sample.length === f.sources.length ? 'Sample data' : sample.length ? 'Partly sample' : errors.length ? 'Feed issue' : 'Live';
  badge.title = 'Where the events come from';
  const when = new Date(f.generatedAt).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('data-detail').innerHTML =
    f.sources
      .map((s) => `<li class="src-${s.status}"><b>${esc(s.label)}</b> ${s.status === 'live' ? `${s.count} events` : esc(s.note)}</li>`)
      .join('') + `<li class="src-when">Updated ${esc(when)} CT</li>`;
}

// ---------- Start ----------
map.on('load', async () => {
  try {
    const fc = await currentReady;
    buildingLayer.setData(fc);
    (map.getSource('building-labels') as maplibregl.GeoJSONSource | undefined)?.setData(labelPoints(fc));
  } catch (err) {
    console.error(err);
  }
  await otherReady;
  eventsFile = await eventsReady;
  if (eventsFile) {
    for (const [id, name] of Object.entries(eventsFile.buildingNames ?? {})) {
      const b = buildings.get(id);
      if (b) b.name = name;
    }
    // Show the alias file's display names on the map labels too.
    const fc = await currentReady.catch(() => null);
    if (fc) (map.getSource('building-labels') as maplibregl.GeoJSONSource | undefined)?.setData(labelPoints(withNames(fc)));
    showSourceBadge(eventsFile);
    recompute();
  } else {
    $('list').innerHTML = '<div class="empty"><p>Could not load events.json. Run <code>npm run fetch-events</code>.</p></div>';
  }
  document.body.classList.add('ready');
  // A shared link (?event=…) opens that event.
  const shared = params.get('event');
  if (shared && eventsFile) {
    const ev = eventsFile.events.find((e) => (e.seriesId ?? e.id) === shared);
    if (ev) {
      const day = ymdOf(new Date(ev.start));
      if (!lookup.has(shared)) store.set({ date: day, range: 'week', categories: new Set(CATEGORIES.map((c) => c.id)), query: '' });
      if (ev.campus && ev.campus !== campusId) await switchCampus(ev.campus, false);
      selectListing(shared);
      return;
    }
  }
  if (intro) map.flyTo({ ...camera(), padding: viewPadding(), duration: 3200, essential: true, curve: 1.2 });
});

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
initStylePanel($('map-style'), $('style-panel'));

const compassIcon = $('compass').querySelector('svg')!;
const tiltBtn = $('tilt');
function syncControls() {
  compassIcon.style.transform = `rotate(${-map.getBearing()}deg)`;
  tiltBtn.textContent = map.getPitch() > 10 ? '3D' : '2D';
  // Explore pack: like a maps app, the compass only shows once the map is rotated.
  $('compass').classList.toggle('is-north', Math.abs(map.getBearing()) < 0.5);
}
map.on('rotate', syncControls);
map.on('pitch', syncControls);
syncControls();

// "/" focuses search, like many sites.
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !(e.target as HTMLElement).closest('input, select, textarea')) {
    e.preventDefault();
    qInput.focus();
  }
});

// ---------- Weather (Open-Meteo, no key) ----------
const wxBtn = $('weather');
const wxPanel = $('weather-panel');
async function refreshWeather() {
  const w = await loadWeather();
  card.weather = w;
  renderWeather(wxBtn, wxPanel, w);
}
wxBtn.onclick = () => {
  // Line the drop-down up under the weather button.
  const header = wxBtn.closest('header')!.getBoundingClientRect();
  const btn = wxBtn.getBoundingClientRect();
  const left = Math.max(0, Math.min(btn.left - header.left, window.innerWidth - header.left - 258));
  wxPanel.style.setProperty('--wx-left', `${left}px`);
  wxPanel.hidden = !wxPanel.hidden;
  wxBtn.setAttribute('aria-expanded', String(!wxPanel.hidden));
};
document.addEventListener('click', (e) => {
  if (!wxPanel.hidden && !(e.target as HTMLElement).closest('#weather, #weather-panel')) {
    wxPanel.hidden = true;
    wxBtn.setAttribute('aria-expanded', 'false');
  }
});
void refreshWeather();
setInterval(refreshWeather, 30 * 60_000);

// ---------- Clock (America/Chicago) ----------
const clockFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', hour: 'numeric', minute: '2-digit' });
const tick = () => ($('clock').textContent = clockFmt.format(new Date()));
tick();
setInterval(tick, 15_000);
// Refresh "happening now" pulses once a minute.
setInterval(() => eventsFile && markers.setData(derived.byBuilding, buildings), 60_000);
