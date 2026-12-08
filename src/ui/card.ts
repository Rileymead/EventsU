import type { Listing } from '../derive';
import type { BuildingInfo, SourceId } from '../types';
import { CATEGORY, iconSvg } from '../categories';
import { formatWhen, formatDayShort, formatTime } from '../time';
import { esc, safeUrl } from './dom';
import { listItemHtml, whereText } from './listItem';

const SOURCE_LABEL: Record<SourceId, string> = {
  unl: 'UNL Events calendar',
  engage: 'NvolveU',
  huskers: 'Husker Athletics',
};

const STATUS_NOTE = {
  online: 'Online event',
  offcampus: 'Off campus: not shown on the map',
  unmatched: 'This location could not be matched to a campus building, so it is not shown on the map',
} as const;

export interface CardHandlers {
  onClose(): void;
  onSelect(key: string): void;
  onBackToBuilding(buildingId: string): void;
}

/** The HUD card on the right: either one event, or every event in a building. */
export class Card {
  constructor(
    private root: HTMLElement,
    private handlers: CardHandlers,
  ) {
    root.addEventListener('click', (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('[data-close]')) return this.handlers.onClose();
      const back = t.closest<HTMLElement>('[data-back]');
      if (back) return this.handlers.onBackToBuilding(back.dataset.back!);
      const more = t.closest<HTMLElement>('[data-more]');
      if (more) {
        root.querySelector('.card-desc')?.classList.add('is-open');
        more.remove();
        return;
      }
      const item = t.closest<HTMLElement>('[data-key]');
      if (item) this.handlers.onSelect(item.dataset.key!);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !root.hidden) this.handlers.onClose();
    });
  }

  hide() {
    this.root.classList.remove('is-open');
    this.root.hidden = true;
  }

  private show(html: string) {
    this.root.innerHTML = `<div class="card-frame">${html}</div>`;
    this.root.hidden = false;
    // restart entry animation
    this.root.classList.remove('is-open');
    void this.root.offsetWidth;
    this.root.classList.add('is-open');
    this.root.querySelector<HTMLElement>('.card-close')?.focus({ preventScroll: true });
  }

  showEvent(l: Listing, opts: { fromBuilding?: BuildingInfo; buildingCount?: number } = {}) {
    const e = l.event;
    const c = CATEGORY[e.category];
    const url = safeUrl(e.url);
    const where = l.building
      ? `${esc(l.building.name)}${e.room ? `<span class="muted"> · ${esc(e.room)}</span>` : ''}`
      : esc(e.locationStatus === 'online' ? e.locationText || 'Online' : e.locationText || 'Not listed');
    const statusNote = e.locationStatus !== 'matched' ? `<div class="card-note">${STATUS_NOTE[e.locationStatus]}</div>` : '';
    const rawLoc =
      l.building && e.locationText && e.locationText !== l.building.name
        ? `<div class="muted small">Listed as “${esc(e.locationText)}”</div>`
        : '';
    const now = Date.now();
    const others = l.occurrences.length > 1
      ? `<div class="card-row"><span class="card-k">Repeats</span><span>${esc(e.recurrence ?? `${l.occurrences.length} times`)}
          <span class="occ">${l.occurrences
            .filter((o) => new Date(o.end ?? o.start).getTime() >= now)
            .slice(0, 6)
            .map((o) => `<span>${formatDayShort(new Date(o.start))}${o.allDay ? '' : ' ' + formatTime(new Date(o.start))}</span>`)
            .join('')}</span></span></div>`
      : '';
    const desc = e.description?.trim();
    const long = (desc?.length ?? 0) > 280;

    this.show(`
      <div class="card-top" style="--c:${c.color}">
        ${opts.fromBuilding ? `<button class="card-back" data-back="${esc(opts.fromBuilding.id)}">‹ ${esc(opts.fromBuilding.name)} (${opts.buildingCount})</button>` : ''}
        <button class="card-close" data-close aria-label="Close">×</button>
        <div class="card-tags">
          <span class="cat-tag">${iconSvg(e.category, 13, 2)} ${c.label}</span>
          ${e.sample ? '<span class="tag-sample" title="Placeholder data, not a real event">Sample data</span>' : ''}
        </div>
        <h2 class="card-title">${esc(e.title)}</h2>
      </div>
      <div class="card-body">
        <div class="card-row"><span class="card-k">When</span><span>${esc(formatWhen(l.start, l.end, e.allDay, true))}</span></div>
        ${others}
        <div class="card-row"><span class="card-k">Where</span><span>${where}${rawLoc}</span></div>
        ${statusNote}
        ${e.host ? `<div class="card-row"><span class="card-k">Host</span><span>${esc(e.host)}</span></div>` : ''}
        ${desc ? `<div class="card-desc${long ? '' : ' is-open'}">${esc(desc).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>')}</div>${long ? '<button class="linkish" data-more>Show more</button>' : ''}` : ''}
      </div>
      <div class="card-foot">
        ${
          url
            ? `<a class="btn-primary" href="${esc(url)}" target="_blank" rel="noopener">View original listing <span aria-hidden="true">↗</span></a>`
            : `<span class="muted small">${e.sample ? 'Sample data: there is no original listing.' : 'No link provided by the source.'}</span>`
        }
        <span class="card-src">via ${SOURCE_LABEL[e.source]}</span>
      </div>`);
  }

  showBuilding(b: BuildingInfo, listings: Listing[], selectedKey: string | null) {
    this.show(`
      <div class="card-top card-top-bldg">
        <button class="card-close" data-close aria-label="Close">×</button>
        <div class="card-tags"><span class="cat-tag bldg-tag">Building</span></div>
        <h2 class="card-title">${esc(b.name)}</h2>
        ${b.addr ? `<div class="muted small">${esc(b.addr)}</div>` : ''}
      </div>
      <div class="card-body">
        <div class="bldg-count"><b>${listings.length}</b> event${listings.length === 1 ? '' : 's'} in this time window</div>
        <div class="bldg-list">${listings.map((l) => listItemHtml(l, { showDay: true, selected: l.key === selectedKey })).join('')}</div>
      </div>`);
  }
}

export { whereText };
