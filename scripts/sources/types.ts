import type { Category, SourceId } from '../../src/types.ts';

/** What each source adapter returns, before location matching. */
export interface RawEvent {
  id: string;
  source: SourceId;
  title: string;
  start: string;
  end: string | null;
  allDay: boolean;
  category: Category;
  host: string | null;
  description: string;
  url: string | null;
  locationText: string | null;
  room: string | null;
  /** The source says this is online (e.g. a webcast link and no venue). */
  onlineHint?: boolean;
  seriesId?: string;
  recurrence?: string;
}
