import maplibregl from 'maplibre-gl';
import Supercluster, { type PointFeature } from 'supercluster';
import type { BuildingInfo, Category } from '../types';
import type { Listing } from '../derive';
import { iconSvg, catColor } from '../categories';

interface PointProps {
  buildingId: string;
  count: number;
  category: Category;
  live: boolean;
}
interface ClusterProps {
  count: number;
  live: boolean;
  cats: Partial<Record<Category, number>>;
}

export interface MarkerHandlers {
  onBuilding(buildingId: string): void;
}

const CLUSTER_MAX_ZOOM = 15.5;

/** Floating, pulsing HTML markers: one per building, clustered when zoomed out. */
export class EventMarkers {
  private map: maplibregl.Map;
  private handlers: MarkerHandlers;
  private index = new Supercluster<PointProps, ClusterProps>({
    radius: 52,
    maxZoom: Math.floor(CLUSTER_MAX_ZOOM),
    map: (p) => ({ count: p.count, live: p.live, cats: { [p.category]: p.count } }),
    reduce: (acc, p) => {
      acc.count += p.count;
      acc.live = acc.live || p.live;
      for (const [k, v] of Object.entries(p.cats)) acc.cats[k as Category] = (acc.cats[k as Category] ?? 0) + (v ?? 0);
    },
  });
  private markers = new Map<string, { marker: maplibregl.Marker; sig: string }>();
  private selected: string | null = null;
  /** False until setData: the cluster index can't be queried before it has been loaded. */
  private loaded = false;

  constructor(map: maplibregl.Map, handlers: MarkerHandlers) {
    this.map = map;
    this.handlers = handlers;
    map.on('moveend', () => this.sync());
  }

  setData(byBuilding: Map<string, Listing[]>, buildings: Map<string, BuildingInfo>, now = new Date()) {
    const pts: PointFeature<PointProps>[] = [];
    for (const [id, ls] of byBuilding) {
      const b = buildings.get(id);
      if (!b) continue;
      const live = ls.some((l) => l.start <= now && (l.end ?? l.start) > now);
      pts.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [b.lng, b.lat] },
        properties: { buildingId: id, count: ls.length, category: dominant(ls), live },
      });
    }
    this.index.load(pts);
    this.loaded = true;
    this.sync();
  }

  setSelected(buildingId: string | null) {
    this.selected = buildingId;
    for (const [key, { marker }] of this.markers) {
      marker.getElement().classList.toggle('is-selected', key === `b:${buildingId}`);
    }
  }

  private sync() {
    if (!this.loaded) return;
    const z = this.map.getZoom();
    const bounds = this.map.getBounds();
    const pad = 0.01;
    const features = this.index.getClusters(
      [bounds.getWest() - pad, bounds.getSouth() - pad, bounds.getEast() + pad, bounds.getNorth() + pad],
      Math.floor(z),
    );
    const seen = new Set<string>();
    for (const f of features) {
      const p = f.properties as (PointProps | ClusterProps) & { cluster?: boolean; cluster_id?: number };
      const key = p.cluster ? `c:${p.cluster_id}` : `b:${(p as PointProps).buildingId}`;
      const sig = JSON.stringify(p);
      seen.add(key);
      const existing = this.markers.get(key);
      if (existing && existing.sig === sig) continue;
      existing?.marker.remove();
      const el = p.cluster ? this.clusterEl(p as ClusterProps, f.geometry.coordinates as [number, number], p.cluster_id!) : this.pointEl(p as PointProps);
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(f.geometry.coordinates as [number, number])
        .addTo(this.map);
      this.markers.set(key, { marker, sig });
    }
    for (const [key, { marker }] of this.markers) {
      if (!seen.has(key)) {
        marker.remove();
        this.markers.delete(key);
      }
    }
  }

  private pointEl(p: PointProps): HTMLElement {
    const el = document.createElement('button');
    el.className = `mk${p.live ? ' is-live' : ''}${p.buildingId === this.selected ? ' is-selected' : ''}`;
    el.style.setProperty('--c', catColor(p.category));
    el.style.setProperty('--d', `${(hash(p.buildingId) % 1000) / 1000}`);
    el.setAttribute('aria-label', `${p.count} event${p.count > 1 ? 's' : ''} here`);
    el.innerHTML = `
      <span class="mk-float">
        <span class="mk-head">${iconSvg(p.category, 18, 2)}${p.count > 1 ? `<span class="mk-count">${p.count}</span>` : ''}</span>
        <span class="mk-stem"></span>
      </span>
      <span class="mk-base"></span>`;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.handlers.onBuilding(p.buildingId);
    });
    return el;
  }

  private clusterEl(p: ClusterProps, at: [number, number], clusterId: number): HTMLElement {
    const el = document.createElement('button');
    el.className = `mk mk-cluster${p.live ? ' is-live' : ''}`;
    const total = Object.values(p.cats).reduce((a, b) => a + (b ?? 0), 0) || 1;
    // Conic ring shows the category mix of the cluster.
    let acc = 0;
    const stops = Object.entries(p.cats)
      .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
      .map(([k, v]) => {
        const s = (acc / total) * 360;
        acc += v ?? 0;
        return `${catColor(k as Category)} ${s}deg ${(acc / total) * 360}deg`;
      })
      .join(', ');
    el.style.setProperty('--ring', `conic-gradient(${stops})`);
    el.setAttribute('aria-label', `${p.count} events in this area. Zoom in`);
    el.innerHTML = `
      <span class="mk-float">
        <span class="mk-hex"><span>${p.count}</span></span>
        <span class="mk-stem"></span>
      </span>
      <span class="mk-base"></span>`;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const zoom = Math.min(this.index.getClusterExpansionZoom(clusterId) + 0.6, CLUSTER_MAX_ZOOM + 1.2);
      this.map.flyTo({ center: at, zoom: Math.max(zoom, this.map.getZoom() + 1), duration: 1100, essential: true });
    });
    return el;
  }
}

function dominant(ls: Listing[]): Category {
  return ls[0].event.category; // earliest event in the building sets the colour
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
