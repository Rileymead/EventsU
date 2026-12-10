import { MapboxOverlay } from '@deck.gl/mapbox';
import { SolidPolygonLayer, PathLayer, LineLayer } from '@deck.gl/layers';
import type { Feature, FeatureCollection, Polygon, MultiPolygon, Position } from 'geojson';
import { THEME, PACK, EXPLORE_PALETTE } from '../theme';

export interface BuildingProps {
  id: string;
  name: string | null;
  shortName: string | null;
  addr: string | null;
  type: string;
  height: number;
  minHeight: number;
  heightEstimated: boolean;
  onCampus: boolean;
  campus: string;
  area: number;
  cx: number;
  cy: number;
}

export type BuildingFeature = Feature<Polygon | MultiPolygon, BuildingProps>;

interface PolyPart {
  props: BuildingProps;
  rings: Position[][];
}
interface Edge {
  props: BuildingProps;
  source: [number, number, number];
  target: [number, number, number];
}
interface RoofPath {
  props: BuildingProps;
  path: [number, number, number][];
}

/** Holographic look: additive blending and no depth writes, so buildings glow through each other. */
const ADDITIVE = {
  depthWriteEnabled: false,
  depthCompare: 'less-equal',
  blend: true,
  blendColorOperation: 'add',
  blendColorSrcFactor: 'src-alpha',
  blendColorDstFactor: 'one',
  blendAlphaOperation: 'add',
  blendAlphaSrcFactor: 'one',
  blendAlphaDstFactor: 'one-minus-src-alpha',
} as const;

const [hr, hg, hb] = THEME.holoRGB;
const [sr, sg, sb] = THEME.scarletRGB;

/** Keep only vertices where the outline turns noticeably — those become vertical edge lines. */
function corners(ring: Position[], minTurnDeg = 28): Position[] {
  const pts = ring.slice(0, -1);
  const out: Position[] = [];
  const cosLat = Math.cos((ring[0][1] * Math.PI) / 180);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const ux = (b[0] - a[0]) * cosLat, uy = b[1] - a[1];
    const vx = (c[0] - b[0]) * cosLat, vy = c[1] - b[1];
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (!lu || !lv) continue;
    const turn = (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)))) * 180) / Math.PI;
    if (turn >= minTurnDeg) out.push(b);
  }
  return out;
}

export class BuildingLayer {
  readonly overlay: MapboxOverlay;
  private parts: PolyPart[] = [];
  private edges: Edge[] = [];
  private roofs: RoofPath[] = [];
  private selected: string | null = null;
  private eventful = new Set<string>();
  private beforeId: string;

  /** Called with the building id when a building that has events is clicked. */
  onClick: ((id: string) => void) | null = null;
  private hoverEventful = false;

  constructor(beforeId: string) {
    this.beforeId = beforeId;
    this.overlay = new MapboxOverlay({
      interleaved: true,
      layers: [],
      getCursor: ({ isDragging }) => (isDragging ? 'grabbing' : this.hoverEventful ? 'pointer' : 'grab'),
    });
  }

  setData(fc: FeatureCollection<Polygon | MultiPolygon, BuildingProps>) {
    this.parts = [];
    this.edges = [];
    this.roofs = [];
    for (const f of fc.features) {
      const p = f.properties;
      const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
      for (const rings of polys) {
        this.parts.push({ props: p, rings });
        const outer = rings[0];
        this.roofs.push({ props: p, path: outer.map((c) => [c[0], c[1], p.height] as [number, number, number]) });
        if (p.onCampus || p.area > 4000) {
          for (const c of corners(outer)) {
            this.edges.push({ props: p, source: [c[0], c[1], p.minHeight], target: [c[0], c[1], p.height] });
          }
        }
      }
    }
    this.render();
  }

  /** Building ids that have events in the current view; they get a warm scarlet tint. */
  setEventful(ids: Iterable<string>) {
    this.eventful = new Set(ids);
    this.render();
  }

  setSelected(id: string | null) {
    this.selected = id;
    this.render();
  }

  private tone(p: BuildingProps): 'selected' | 'event' | 'campus' | 'city' {
    if (p.id === this.selected) return 'selected';
    if (this.eventful.has(p.id)) return 'event';
    return p.onCampus ? 'campus' : 'city';
  }

  private render() {
    if (PACK === 'holo') this.renderHolo();
    else this.renderSolid();
  }

  /** Explore pack: opaque, lit extrusions (like a maps app's 3D view) with crisp roof outlines. */
  private renderSolid() {
    const B = EXPLORE_PALETTE.buildings;
    const ev = this.eventful;
    const trig = [this.selected, ev.size, [...ev].join(',').length];
    const fill = (p: BuildingProps) => {
      const t = this.tone(p);
      return t === 'selected' ? B.selected : t === 'event' ? B.event : t === 'campus' ? B.campus : B.city;
    };
    const edge = (p: BuildingProps) => {
      const t = this.tone(p);
      return t === 'selected' ? B.edgeSelected : t === 'event' ? B.edgeEvent : B.edge;
    };
    this.overlay.setProps({
      layers: [
        new SolidPolygonLayer<PolyPart>({
          id: 'bldg-fill',
          data: this.parts,
          extruded: true,
          getPolygon: (d: PolyPart) => d.rings as any,
          getElevation: (d: PolyPart) => d.props.height,
          getFillColor: (d: PolyPart) => fill(d.props),
          material: { ambient: 0.62, diffuse: 0.5, shininess: 12, specularColor: [40, 40, 40] },
          pickable: true,
          onClick: (info: { object?: PolyPart }) => {
            const id = info.object?.props.id;
            if (id && this.eventful.has(id)) this.onClick?.(id);
            return !!id;
          },
          onHover: (info: { object?: PolyPart }) => {
            const id = info.object?.props.id;
            this.hoverEventful = !!id && this.eventful.has(id);
          },
          transitions: { getFillColor: 250 },
          updateTriggers: { getFillColor: trig },
          beforeId: this.beforeId,
        } as any),
        new PathLayer<RoofPath>({
          id: 'bldg-roof',
          data: this.roofs,
          getPath: (d: RoofPath) => d.path,
          getColor: (d: RoofPath) => edge(d.props),
          getWidth: (d: RoofPath) => (d.props.id === this.selected ? 2 : 1),
          widthUnits: 'pixels',
          widthMinPixels: 1,
          updateTriggers: { getColor: trig, getWidth: trig },
          beforeId: this.beforeId,
        } as any),
      ],
    });
  }

  /** Holo pack: additive glowing glass. */
  private renderHolo() {
    const sel = this.selected;
    const ev = this.eventful;
    const trig = [sel, ev.size, [...ev].join(',').length];
    const fill = (p: BuildingProps): [number, number, number, number] => {
      switch (this.tone(p)) {
        case 'selected': return [sr, sg + 40, sb + 40, 120];
        case 'event': return [sr, sg + 30, sb + 50, 46];
        case 'campus': return [hr * 0.5, hg * 0.75, hb, 58];
        default: return [hr * 0.25, hg * 0.4, hb * 0.7, 20];
      }
    };
    const line = (p: BuildingProps, a: number): [number, number, number, number] => {
      switch (this.tone(p)) {
        case 'selected': return [255, 120, 110, Math.min(255, a * 1.4)];
        case 'event': return [255, 95, 90, a];
        case 'campus': return [hr, hg, hb, a];
        default: return [hr * 0.6, hg * 0.75, hb, a * 0.26];
      }
    };
    const common = { beforeId: this.beforeId, parameters: ADDITIVE as any };

    this.overlay.setProps({
      layers: [
        new SolidPolygonLayer<PolyPart>({
          id: 'bldg-fill',
          data: this.parts,
          extruded: true,
          getPolygon: (d: PolyPart) => d.rings as any,
          getElevation: (d: PolyPart) => d.props.height,
          getFillColor: (d: PolyPart) => fill(d.props),
          material: false,
          pickable: true,
          onClick: (info: { object?: PolyPart }) => {
            const id = info.object?.props.id;
            if (id && this.eventful.has(id)) this.onClick?.(id);
            return !!id;
          },
          onHover: (info: { object?: PolyPart }) => {
            const id = info.object?.props.id;
            this.hoverEventful = !!id && this.eventful.has(id);
          },
          updateTriggers: { getFillColor: trig },
          ...common,
        } as any),
        new PathLayer<RoofPath>({
          id: 'bldg-roof-glow',
          data: this.roofs,
          getPath: (d: RoofPath) => d.path,
          getColor: (d: RoofPath) => line(d.props, 34),
          getWidth: 7,
          widthUnits: 'pixels',
          jointRounded: true,
          updateTriggers: { getColor: trig },
          ...common,
        } as any),
        new LineLayer<Edge>({
          id: 'bldg-edges',
          data: this.edges,
          getSourcePosition: (d: Edge) => d.source,
          getTargetPosition: (d: Edge) => d.target,
          getColor: (d: Edge) => line(d.props, 120),
          getWidth: 1,
          updateTriggers: { getColor: trig },
          ...common,
        } as any),
        new PathLayer<RoofPath>({
          id: 'bldg-roof',
          data: this.roofs,
          getPath: (d: RoofPath) => d.path,
          getColor: (d: RoofPath) => line(d.props, 230),
          getWidth: 1.3,
          widthUnits: 'pixels',
          widthMinPixels: 1,
          updateTriggers: { getColor: trig },
          ...common,
        } as any),
      ],
    });
  }
}

export function labelPoints(fc: FeatureCollection<Polygon | MultiPolygon, BuildingProps>): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: fc.features
      .filter((f) => f.properties.name && (f.properties.onCampus || f.properties.area > 1200))
      .map((f) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [f.properties.cx, f.properties.cy] },
        properties: {
          name: f.properties.name,
          area: f.properties.area,
          major: (f.properties.onCampus && f.properties.area > 2500) || f.properties.type === 'stadium',
        },
      })),
  };
}
