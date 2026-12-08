import 'maplibre-gl/dist/maplibre-gl.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './styles.css';

import maplibregl from 'maplibre-gl';
import type { FeatureCollection, Polygon, MultiPolygon } from 'geojson';
import { CAMPUSES, type CampusId } from './campuses';
import { buildStyle } from './map/style';
import { BuildingLayer, labelPoints, type BuildingProps } from './map/buildings';

const TZ = 'America/Chicago';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let campusId: CampusId = 'city';

const campus = CAMPUSES[campusId];
const [w, s, e, n] = campus.bbox;
const pad = 0.012;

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

const buildings = new BuildingLayer('street-labels');
map.addControl(buildings.overlay as unknown as maplibregl.IControl);

async function loadBuildings(id: CampusId) {
  const url = `${import.meta.env.BASE_URL}data/${id}-buildings.geojson`;
  const fc = (await (await fetch(url)).json()) as FeatureCollection<Polygon | MultiPolygon, BuildingProps>;
  buildings.setData(fc);
  const src = map.getSource('building-labels') as maplibregl.GeoJSONSource | undefined;
  src?.setData(labelPoints(fc));
  return fc;
}

map.on('load', async () => {
  await loadBuildings(campusId);
  document.body.classList.add('ready');
  if (intro) {
    map.flyTo({ ...camera(), duration: 3200, essential: true, curve: 1.2 });
  }
});

function camera() {
  const c = CAMPUSES[campusId];
  return { center: c.center, zoom: c.zoom, pitch: c.pitch, bearing: c.bearing };
}

// ---------- HUD controls ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ease = { duration: reducedMotion ? 0 : 700 };

$('zoom-in').onclick = () => map.zoomIn(ease);
$('zoom-out').onclick = () => map.zoomOut(ease);
$('compass').onclick = () => map.easeTo({ bearing: 0, ...ease });
$('tilt').onclick = () => map.easeTo({ pitch: map.getPitch() > 10 ? 0 : CAMPUSES[campusId].pitch, ...ease });
$('reset-view').onclick = () => map.flyTo({ ...camera(), duration: reducedMotion ? 0 : 1800, essential: true });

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
