import { store, type SortKey } from '../store';
import type { Derived, Listing } from '../derive';
import { CATEGORIES, iconSvg, catColor } from '../categories';
import { rangeBounds, rangeLabel, shiftRange, todayYmd, ymdOf, formatDayShort, formatTime, chicagoToDate, type Range } from '../time';
import { $, esc } from './dom';
import { listItemHtml } from './listItem';

export interface PanelHandlers {
  onSelect(key: string): void;
}

const OFF_LABELS = {
  online: 'Online',
  offcampus: 'Off campus',
  unmatched: 'Location not matched',
} as const;

export class Panel {
  private root: HTMLElement;
  private listEl: HTMLElement;
  private lookup = new Map<string, Listing>();
  private scrollToNow = false;

  constructor(root: HTMLElement, private handlers: PanelHandlers) {
    this.root = root;
    root.innerHTML = `
      <button class="sheet-handle" id="sheet-handle" aria-label="Show or hide the event list">
        <span class="grip" aria-hidden="true"></span><span id="sheet-count"></span>
      </button>
      <div class="panel-head">
        <div class="search-row">
          <label class="search">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            <input id="q" type="search" placeholder="Search events" autocomplete="off" aria-label="Search events, hosts and buildings" />
          </label>
          <button class="filter-btn" id="filter-btn" aria-expanded="false" aria-controls="filters" title="Categories and sorting">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
            <span>Filters</span><b id="filter-count" hidden></b>
          </button>
        </div>

        <div class="timebar" role="group" aria-label="Time window">
          <select id="range" aria-label="Time range">
            <option value="day">Day</option>
            <option value="week">Week</option>
            <option value="month">Month</option>
          </select>
          <button class="tb-btn" id="prev" aria-label="Previous">‹</button>
          <label class="tb-date">
            <span id="range-label"></span>
            <input id="date" type="date" aria-label="Pick a date" />
          </label>
          <button class="tb-btn" id="next" aria-label="Next">›</button>
          <button class="tb-btn tb-today" id="today">Today</button>
        </div>

        <div class="filters" id="filters" hidden>
          <div class="filters-k">Categories <button class="linkish" id="cats-all">All</button></div>
          <div class="chips" role="group" aria-label="Categories">
            ${CATEGORIES.map(
              (c) => `<button class="chip" data-cat="${c.id}" aria-pressed="true" style="--c:${catColor(c.id)}">${iconSvg(c.id, 13, 2)}<span>${c.label}</span></button>`,
            ).join('')}
          </div>
          <div class="filters-k">Sort by
            <select id="sort" aria-label="Sort events">
              <option value="time">Start time</option>
              <option value="name">Name</option>
              <option value="building">Building</option>
            </select>
          </div>
          <p class="filters-tip">Tip: double-click a category to show only that one.</p>
        </div>

        <div class="listbar"><span id="count" aria-live="polite"></span></div>
      </div>
      <div class="panel-list" id="list" tabindex="-1"></div>`;
    this.listEl = $('#list', root);
    this.bind();
    this.syncControls();
  }

  private bind() {
    const r = this.root;
    let qTimer: number | undefined;
    $<HTMLInputElement>('#q', r).addEventListener('input', (e) => {
      clearTimeout(qTimer);
      const v = (e.target as HTMLInputElement).value;
      qTimer = window.setTimeout(() => store.set({ query: v }), 120);
    });
    $<HTMLSelectElement>('#range', r).onchange = (e) => store.set({ range: (e.target as HTMLSelectElement).value as Range });
    $<HTMLSelectElement>('#sort', r).onchange = (e) => store.set({ sort: (e.target as HTMLSelectElement).value as SortKey });
    $('#prev', r).onclick = () => store.set({ date: shiftRange(store.state.range, store.state.date, -1) });
    $('#next', r).onclick = () => store.set({ date: shiftRange(store.state.range, store.state.date, 1) });
    $('#today', r).onclick = () => store.set({ date: todayYmd() });
    const date = $<HTMLInputElement>('#date', r);
    date.onchange = () => date.value && store.set({ date: date.value });
    // Open the native picker when the label is clicked (where supported).
    $('.tb-date', r).addEventListener('click', (ev) => {
      if (ev.target !== date) (date as any).showPicker?.();
    });

    r.querySelectorAll<HTMLButtonElement>('.chip').forEach((chip) => {
      chip.onclick = (ev) => {
        const cat = chip.dataset.cat as any;
        const cur = new Set(store.state.categories);
        // Alt/Option-click (or double-click) isolates a single category.
        if ((ev as MouseEvent).altKey) {
          store.set({ categories: new Set([cat]) });
          return;
        }
        if (cur.has(cat)) cur.delete(cat);
        else cur.add(cat);
        store.set({ categories: cur });
      };
      chip.ondblclick = () => store.set({ categories: new Set([chip.dataset.cat as any]) });
    });

    const fbtn = $('#filter-btn', r);
    const drawer = $('#filters', r);
    fbtn.onclick = () => {
      drawer.hidden = !drawer.hidden;
      fbtn.setAttribute('aria-expanded', String(!drawer.hidden));
    };
    $('#cats-all', r).onclick = () => store.set({ categories: new Set(CATEGORIES.map((c) => c.id)) });

    this.listEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-key]');
      if (btn) this.handlers.onSelect(btn.dataset.key!);
      const all = (ev.target as HTMLElement).closest<HTMLElement>('[data-reset-filters]');
      if (all) {
        store.set({ categories: new Set(CATEGORIES.map((c) => c.id)), query: '' });
        $<HTMLInputElement>('#q', this.root).value = '';
      }
    });
  }

  syncControls() {
    const s = store.state;
    const r = this.root;
    $<HTMLSelectElement>('#range', r).value = s.range;
    $<HTMLSelectElement>('#sort', r).value = s.sort;
    $<HTMLInputElement>('#date', r).value = s.date;
    $('#range-label', r).textContent = rangeLabel(s.range, s.date);
    $('#today', r).classList.toggle('is-active', s.date === todayYmd());
    r.querySelectorAll<HTMLButtonElement>('.chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(s.categories.has(chip.dataset.cat as any)));
    });
    // Badge on the Filters button: how many settings differ from the defaults.
    const changed = (s.categories.size < CATEGORIES.length ? 1 : 0) + (s.sort !== 'time' ? 1 : 0);
    const badge = $('#filter-count', r);
    badge.hidden = !changed;
    badge.textContent = s.categories.size < CATEGORIES.length ? `${s.categories.size}/${CATEGORIES.length}` : '1';
  }

  render(d: Derived, otherCampusName = 'East Campus') {
    this.lookup.clear();
    for (const l of d.listings) this.lookup.set(l.key, l);
    const s = store.state;
    const mapped = d.listings.filter((l) => l.building && d.byBuilding.has(l.building.id));
    const offCount = d.listings.length - mapped.length;
    $('#count', this.root).innerHTML = `<b>${d.total}</b> event${d.total === 1 ? '' : 's'}${offCount ? ` · ${offCount} not on map` : ''}`;
    $('#sheet-count', this.root).textContent = `${d.total} event${d.total === 1 ? '' : 's'} · ${rangeLabel(s.range, s.date)}`;

    if (!d.total) {
      this.listEl.innerHTML = `<div class="empty">
        <p>No events match in this ${s.range}.</p>
        <button class="tb-btn tb-clear" data-reset-filters>Clear search & filters</button>
      </div>`;
      return;
    }

    const parts: string[] = [];
    const groupByDay = s.sort === 'time' && s.range !== 'day';
    const groupByBuilding = s.sort === 'building';
    const window_ = rangeBounds(s.range, s.date);
    const now = new Date();
    const todayStart = chicagoToDate(todayYmd());
    const nowInWindow = now >= window_.from && now < window_.to;
    const isPast = (l: Listing) => new Date(l.event.end ?? l.event.start).getTime() < now.getTime();

    // Day each row is listed under: its start, but never before the window, and events still
    // running from an earlier day are listed under Today (as "Ongoing").
    const shownDay = (l: Listing) =>
      nowInWindow && l.start < todayStart && !isPast(l) ? todayStart : l.start < window_.from ? window_.from : l.start;
    let rows = mapped;
    if (s.sort === 'time') {
      rows = mapped
        // Within a day, finished events come first so the "Now" line splits past from upcoming.
        .map((l, i) => ({ l, i, d: ymdOf(shownDay(l)), done: isPast(l) ? 0 : 1 }))
        .sort((a, b) => a.d.localeCompare(b.d) || a.done - b.done || a.i - b.i)
        .map((x) => x.l);
    }

    // With time sorting and "now" inside the window, a "Now" line marks where upcoming events start;
    // the list opens there and earlier events sit above it.
    const nowIdx = s.sort === 'time' && nowInWindow ? rows.findIndex((l) => !isPast(l) && shownDay(l) >= todayStart) : -1;

    let lastDay = '';
    let lastBuilding = '';
    rows.forEach((l, i) => {
      if (groupByBuilding && l.building!.id !== lastBuilding) {
        lastBuilding = l.building!.id;
        const n = d.byBuilding.get(lastBuilding)?.length ?? 0;
        parts.push(`<div class="day-head bldg-head">${esc(l.building!.name)} <span>${n}</span></div>`);
      }
      const shown = shownDay(l);
      if (groupByDay) {
        const day = ymdOf(shown);
        if (day !== lastDay) {
          parts.push(`<div class="day-head">${esc(formatDayShort(shown))}${day === todayYmd() ? ' <span>Today</span>' : ''}</div>`);
          lastDay = day;
        }
      }
      if (i === nowIdx && i > 0) parts.push(`<div class="now-line" id="now-line"><span>Now · ${esc(formatTime(now))}</span></div>`);
      // Rows listed later than they started show "Ongoing" instead of a start time.
      const from = shown > l.start ? shown : window_.from;
      parts.push(listItemHtml(l, { showDay: !groupByDay && s.range !== 'day', selected: l.key === s.selected, windowFrom: from }));
    });
    this.scrollToNow = nowIdx > 0;

    const off = (['online', 'offcampus', 'unmatched'] as const).filter((k) => d.offMap[k].length);
    if (off.length || d.otherCampus.length) {
      parts.push(`<div class="off-head">Not on the map</div>`);
      if (d.otherCampus.length) {
        parts.push(`<details class="off-group" ${d.otherCampus.length <= 4 ? 'open' : ''}>
          <summary>On ${esc(otherCampusName)} <span>${d.otherCampus.length}</span></summary>
          ${d.otherCampus.map((l) => listItemHtml(l, { showDay: s.range !== 'day', selected: l.key === s.selected })).join('')}
        </details>`);
      }
      for (const k of off) {
        parts.push(`<details class="off-group" ${d.offMap[k].length <= 4 ? 'open' : ''}>
          <summary>${OFF_LABELS[k]} <span>${d.offMap[k].length}</span></summary>
          ${d.offMap[k].map((l) => listItemHtml(l, { showDay: s.range !== 'day', selected: l.key === s.selected })).join('')}
        </details>`);
      }
    }
    this.listEl.innerHTML = parts.join('');
    this.listEl.scrollTop = 0;
    if (this.scrollToNow) {
      // Put the "Now" line just under the sticky day header; earlier events stay above.
      const line = $('#now-line', this.listEl);
      const head = this.listEl.querySelector<HTMLElement>('.day-head');
      const top = line.getBoundingClientRect().top - this.listEl.getBoundingClientRect().top;
      this.listEl.scrollTop = Math.max(0, top - (head?.offsetHeight ?? 0) - 2);
    }
  }

  highlight(key: string | null) {
    this.listEl.querySelectorAll('.li.is-selected').forEach((el) => el.classList.remove('is-selected'));
    if (!key) return;
    const el = this.listEl.querySelector<HTMLElement>(`.li[data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.classList.add('is-selected');
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }
}
