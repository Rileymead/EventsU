import type { Category } from './types';
import { CATEGORIES } from './categories';
import { todayYmd, type Range } from './time';

export type SortKey = 'time' | 'name' | 'building';

export interface State {
  range: Range;
  date: string; // YYYY-MM-DD, America/Chicago
  categories: Set<Category>;
  sort: SortKey;
  query: string;
  /** Selected listing key (event id or series id). */
  selected: string | null;
  /** Building whose event list is open. */
  building: string | null;
}

type Listener = (s: State, prev: State) => void;

class Store {
  state: State = {
    range: 'week',
    date: todayYmd(),
    categories: new Set(CATEGORIES.map((c) => c.id)),
    sort: 'time',
    query: '',
    selected: null,
    building: null,
  };
  private listeners: Listener[] = [];

  set(patch: Partial<State>) {
    const prev = this.state;
    this.state = { ...prev, ...patch };
    for (const l of this.listeners) l(this.state, prev);
  }

  subscribe(l: Listener) {
    this.listeners.push(l);
  }
}

export const store = new Store();
