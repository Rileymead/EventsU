// Shared campus definitions, used by the browser app and by the data scripts.

export type CampusId = 'city' | 'east';

export interface Campus {
  id: CampusId;
  name: string;
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
}

export const CAMPUSES: Record<CampusId, Campus> = {
  city: {
    id: 'city',
    name: 'City Campus',
    // Includes Husker home venues off the main campus: Haymarket Park, Pinnacle
    // Bank Arena, Devaney Center and Barbara Hibner Field (north of the tracks).
    bbox: [-96.7185, 40.8105, -96.688, 40.8405],
    center: [-96.7025, 40.8195],
    zoom: 15.6,
    pitch: 58,
    bearing: -18,
  },
  east: {
    id: 'east',
    name: 'East Campus',
    bbox: [-96.678, 40.8255, -96.652, 40.8395],
    center: [-96.6655, 40.8318],
    zoom: 15.8,
    pitch: 58,
    bearing: -18,
  },
};
