// Texture packs: whole-app looks. Each pack sets the map colours (here), the 3D building
// treatment (map/buildings.ts) and the UI skin (CSS scoped by <html data-pack>).
//
//   explore  – clean, light/dark "maps app" look with solid shaded buildings (default)
//   holo     – the original holographic night HUD
//
// The pack and appearance are chosen before first paint by the inline script in index.html
// (from ?theme=, then localStorage), which writes data-pack / data-scheme on <html>.

export type PackId = 'explore' | 'holo';
export type Appearance = 'auto' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';
type RGBA = [number, number, number, number];

export const PACKS: { id: PackId; label: string; blurb: string }[] = [
  { id: 'explore', label: 'Explore', blurb: 'Clean map, light or dark' },
  { id: 'holo', label: 'Hologram', blurb: 'Glowing night HUD' },
];

const root = document.documentElement;
export const PACK: PackId = root.dataset.pack === 'holo' ? 'holo' : 'explore';
export const SCHEME: Scheme = root.dataset.scheme === 'light' ? 'light' : 'dark';
export const APPEARANCE: Appearance = (['auto', 'light', 'dark'] as const).find((a) => a === root.dataset.appearance) ?? 'auto';

const STORE_PACK = 'eventu-pack';
const STORE_APPEARANCE = 'eventu-appearance';

/** Save a new pack / appearance and reload (the camera is kept in the URL hash). */
export function choose(next: { pack?: PackId; appearance?: Appearance }) {
  try {
    if (next.pack) localStorage.setItem(STORE_PACK, next.pack);
    if (next.appearance) localStorage.setItem(STORE_APPEARANCE, next.appearance);
  } catch {
    /* storage blocked: the URL param below still applies for this visit */
  }
  const url = new URL(location.href);
  if (next.pack) url.searchParams.set('theme', next.pack);
  // replaceState + reload: a plain navigation to the same URL with a #hash would not reload.
  history.replaceState(null, '', url.toString());
  location.reload();
}

// ---------- Original holographic palette ----------
export const THEME = {
  bg: '#070d1c',
  bgDeep: '#040812',
  scarlet: '#d00000',
  scarletRGB: [208, 0, 0] as const,
  cream: '#f5f1e7',
  holo: '#7fd4ff',
  holoRGB: [127, 212, 255] as const,
  streetMajor: '#2b5687',
  streetMinor: '#1f4068',
  streetService: '#172f4f',
  path: '#14283f',
  label: '#6d8bb0',
};

// ---------- Map palette used by map/style.ts ----------
export interface MapPalette {
  land: string;
  campus: string;
  campusOpacity: number;
  campusLine: string;
  campusLineOpacity: number;
  park: string;
  pitch: string;
  groundsLine: string;
  path: string;
  service: string;
  minor: string;
  major: string;
  /** Road outline drawn under the fill (null: no casing, holo uses a glow instead). */
  casing: string | null;
  label: string;
  labelHalo: string;
  poi: string;
  poiHalo: string;
  /** Sky/fog colours seen on the horizon when the map is tilted (null: none). */
  sky: { sky: string; horizon: string; fog: string } | null;
}

export interface BuildingPalette {
  campus: RGBA;
  city: RGBA;
  event: RGBA;
  selected: RGBA;
  /** Roof outline colours. */
  edge: RGBA;
  edgeEvent: RGBA;
  edgeSelected: RGBA;
}

const EXPLORE = {
  light: {
    map: {
      land: '#f2efe9',
      campus: '#ebe3d6',
      campusOpacity: 1,
      campusLine: '#d8cab4',
      campusLineOpacity: 0.9,
      park: '#cde8b9',
      pitch: '#bfe3a8',
      groundsLine: '#b3d79c',
      path: '#c8c1b4',
      service: '#ffffff',
      minor: '#ffffff',
      major: '#fff3c4',
      casing: '#d9d3c7',
      label: '#76767c',
      labelHalo: '#ffffff',
      poi: '#3a3a3c',
      poiHalo: '#ffffff',
      sky: { sky: '#bcd6f2', horizon: '#e9eef3', fog: '#f2efe9' },
    } satisfies MapPalette,
    buildings: {
      campus: [236, 233, 228, 255],
      city: [228, 226, 222, 255],
      event: [255, 214, 206, 255],
      selected: [255, 104, 88, 255],
      edge: [196, 192, 185, 255],
      edgeEvent: [232, 140, 128, 255],
      edgeSelected: [214, 40, 28, 255],
    } satisfies BuildingPalette,
    themeColor: '#f2efe9',
  },
  dark: {
    map: {
      land: '#1e1f22',
      campus: '#26262a',
      campusOpacity: 1,
      campusLine: '#38383d',
      campusLineOpacity: 0.9,
      park: '#1d3326',
      pitch: '#21402c',
      groundsLine: '#2a4a35',
      path: '#47474d',
      service: '#3a3a3f',
      minor: '#3f3f45',
      major: '#56544a',
      casing: '#161618',
      label: '#8e8e94',
      labelHalo: '#1e1f22',
      poi: '#e5e5ea',
      poiHalo: '#1e1f22',
      sky: { sky: '#0f1a2b', horizon: '#2a3242', fog: '#1e1f22' },
    } satisfies MapPalette,
    buildings: {
      campus: [70, 70, 76, 255],
      city: [58, 58, 63, 255],
      event: [112, 56, 58, 255],
      selected: [255, 69, 58, 255],
      edge: [92, 92, 99, 255],
      edgeEvent: [190, 92, 88, 255],
      edgeSelected: [255, 140, 128, 255],
    } satisfies BuildingPalette,
    themeColor: '#1e1f22',
  },
};

export const EXPLORE_PALETTE = EXPLORE[SCHEME];

export const THEME_COLOR = PACK === 'holo' ? THEME.bg : EXPLORE_PALETTE.themeColor;
