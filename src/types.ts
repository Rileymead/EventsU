// The single event format written by the data scripts (public/data/events.json)
// and read by the browser.

export type Category = 'sports' | 'clubs' | 'academic' | 'career' | 'arts' | 'social' | 'other';
export type SourceId = 'unl' | 'engage' | 'huskers';
export type LocationStatus = 'matched' | 'unmatched' | 'offcampus' | 'online';

export interface EventItem {
  /** Stable id, prefixed with the source, e.g. "unl:177406:204198". */
  id: string;
  source: SourceId;
  /** True when this record is sample data, not a real listing. */
  sample?: boolean;
  title: string;
  /** ISO 8601 with offset. */
  start: string;
  end: string | null;
  allDay: boolean;
  category: Category;
  host: string | null;
  /** Plain text (HTML stripped by the fetch script). */
  description: string;
  /** Link to the original listing. */
  url: string | null;
  /** Location exactly as the source wrote it. */
  locationText: string | null;
  room: string | null;
  /** OSM building id ("way:123") when the alias file matched the location. */
  buildingId: string | null;
  campus: 'city' | 'east' | null;
  locationStatus: LocationStatus;
  /** Occurrences of one repeating event share a seriesId. */
  seriesId?: string;
  /** Human description of the repeat pattern, e.g. "Daily through Dec 29". */
  recurrence?: string;
}

export interface SourceStatus {
  id: SourceId;
  label: string;
  /** live = fetched from the real feed; sample = placeholder data; error = fetch failed. */
  status: 'live' | 'sample' | 'error';
  note: string;
  count: number;
  fetchedAt: string | null;
}

export interface EventsFile {
  generatedAt: string;
  window: { from: string; to: string };
  sources: SourceStatus[];
  /** Names for buildings that OpenStreetMap leaves unnamed (from data/aliases.json). */
  buildingNames?: Record<string, string>;
  events: EventItem[];
}

/** Minimal building info the UI needs (from the OSM GeoJSON). */
export interface BuildingInfo {
  id: string;
  name: string;
  shortName: string | null;
  addr: string | null;
  lng: number;
  lat: number;
  height: number;
  campus: string;
}
