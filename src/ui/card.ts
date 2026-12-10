import type { Listing } from '../derive';
import type { BuildingInfo, SourceId } from '../types';
import { CATEGORY, iconSvg, catColor } from '../categories';
import { formatWhen, formatDayShort, formatTime } from '../time';
import { esc, safeUrl } from './dom';
import { listItemHtml, whereText } from './listItem';
import { forecastFor, weatherIcon, type Weather } from '../weather';
import type { EventItem } from '../types';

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
  weather: Weather | null = null;
  private current: Listing | null = null;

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
      const dates = t.closest<HTMLElement>('[data-all-dates]');
      if (dates) {
        root.querySelectorAll('.occ .is-extra').forEach((el) => el.classList.remove('is-extra'));
        dates.remove();
        return;
      }
      if (t.closest('[data-ics]') && this.current) return downloadIcs(this.current.event);
      const share = t.closest<HTMLElement>('[data-share]');
      if (share && this.current) return void shareEvent(this.current, share);
      const item = t.closest<HTMLElement>('[data-key]');
      if (item) this.handlers.onSelect(item.dataset.key!);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !root.hidden) this.handlers.onClose();
    });
    this.enableSwipe();
  }

  /** Phones: drag the card's top (grabber or header) down to dismiss it, like a sheet. */
  private enableSwipe() {
    const phone = matchMedia('(max-width: 760px)');
    let startY = 0;
    let dy = 0;
    let active = false;
    this.root.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (!phone.matches || !t.closest('.card-grip, .card-top') || t.closest('button, a')) return;
      active = true;
      startY = e.clientY;
      dy = 0;
      this.root.setPointerCapture(e.pointerId);
      this.root.classList.add('is-dragging');
    });
    this.root.addEventListener('pointermove', (e) => {
      if (!active) return;
      dy = Math.max(0, e.clientY - startY);
      this.root.style.transform = `translateY(${dy}px)`;
    });
    const end = () => {
      if (!active) return;
      active = false;
      this.root.classList.remove('is-dragging');
      this.root.style.transform = '';
      if (dy > 90) this.handlers.onClose();
    };
    this.root.addEventListener('pointerup', end);
    this.root.addEventListener('pointercancel', end);
  }

  hide() {
    this.root.classList.remove('is-open');
    this.root.hidden = true;
  }

  private show(html: string) {
    this.root.innerHTML = `<div class="card-frame"><div class="card-grip" aria-hidden="true"></div>${html}</div>`;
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
            .map((o, i) => `<span${i >= 6 ? ' class="is-extra"' : ''}>${formatDayShort(new Date(o.start))}${o.allDay ? '' : ' ' + formatTime(new Date(o.start))}</span>`)
            .join('')}</span>${l.occurrences.filter((o) => new Date(o.end ?? o.start).getTime() >= now).length > 6 ? '<button class="linkish" data-all-dates>Show all dates</button>' : ''}</span></div>`
      : '';
    const desc = e.description?.trim();
    const long = (desc?.length ?? 0) > 280;
    this.current = l;

    const rel = relativeTime(l.start, l.end, e.allDay);
    const fc = this.weather && e.locationStatus !== 'online' && (l.end ?? l.start).getTime() >= now - 3600_000 ? forecastFor(this.weather, l.start, e.allDay) : null;
    const weatherRow = fc
      ? `<div class="card-row"><span class="card-k">Weather</span><span class="card-wx">${weatherIcon(fc.code, fc.isDay, 18)} <b>${fc.temp}F</b> ${esc(fc.label)}${fc.pop !== null && fc.pop >= 20 ? `<span class="muted"> · ${fc.pop}% chance of precipitation</span>` : ''}<span class="muted small wx-note">${fc.allDay ? 'Forecast high / low for the day' : 'Forecast for the start time'}</span></span></div>`
      : '';
    const directions = l.building
      ? `https://www.google.com/maps/dir/?api=1&destination=${l.building.lat.toFixed(6)},${l.building.lng.toFixed(6)}&travelmode=walking`
      : e.locationStatus === 'offcampus' && e.locationText
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.locationText + ', Lincoln, NE')}`
        : null;
    const addr = l.building?.addr ? `<div class="muted small">${esc(l.building.addr)}</div>` : '';

    this.show(`
      <div class="card-top" style="--c:${catColor(e.category)}">
        ${opts.fromBuilding ? `<button class="card-back" data-back="${esc(opts.fromBuilding.id)}">‹ ${esc(opts.fromBuilding.name)} (${opts.buildingCount})</button>` : ''}
        <button class="card-close" data-close aria-label="Close">×</button>
        <div class="card-tags">
          <span class="cat-tag">${iconSvg(e.category, 13, 2)} ${c.label}</span>
          ${e.sample ? '<span class="tag-sample" title="Placeholder data, not a real event">Sample data</span>' : ''}
        </div>
        <h2 class="card-title">${esc(e.title)}</h2>
      </div>
      <div class="card-body">
        <div class="card-row"><span class="card-k">When</span><span>${esc(formatWhen(l.start, l.end, e.allDay, true))}${rel ? `<span class="card-rel ${rel.cls}">${rel.text}</span>` : ''}</span></div>
        ${others}
        <div class="card-row"><span class="card-k">Where</span><span>${where}${addr}${rawLoc}</span></div>
        ${statusNote}
        ${e.host ? `<div class="card-row"><span class="card-k">Host</span><span>${esc(e.host)}</span></div>` : ''}
        ${weatherRow}
        <div class="card-actions">
          ${directions ? `<a class="act" href="${esc(directions)}" target="_blank" rel="noopener">${ACT_ICONS.directions}Directions</a>` : ''}
          <button class="act" data-ics>${ACT_ICONS.calendar}Add to calendar</button>
          <button class="act" data-share>${ACT_ICONS.share}<span>Share</span></button>
        </div>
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
    this.current = null;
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

const ACT_ICONS = {
  directions: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2.5 21.5 12 12 21.5 2.5 12z"/><path d="M9 14v-2.5h5.5M12.5 9l2.5 2.5-2.5 2.5" stroke-linecap="round"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="5" width="17" height="15.5" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4M12 13v5M9.5 15.5h5" stroke-linecap="round"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/></svg>',
};

function relativeTime(start: Date, end: Date | null, allDay: boolean): { text: string; cls: string } | null {
  const now = Date.now();
  const s = start.getTime();
  const e = (end ?? new Date(s + 3600_000)).getTime();
  if (now >= s && now < e) return { text: 'Happening now', cls: 'is-now' };
  if (now >= e) return { text: 'Already ended', cls: 'is-past' };
  const mins = Math.round((s - now) / 60000);
  if (allDay) {
    const days = Math.ceil((s - now) / 86400000);
    return { text: days <= 1 ? 'Tomorrow' : `In ${days} days`, cls: '' };
  }
  if (mins < 60) return { text: `Starts in ${mins} min`, cls: 'is-soon' };
  if (mins < 24 * 60) return { text: `Starts in ${Math.round(mins / 60)} hr`, cls: 'is-soon' };
  const days = Math.round(mins / 1440);
  return { text: `In ${days} day${days === 1 ? '' : 's'}`, cls: '' };
}

const icsText = (t: string) => t.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsUtc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsDate = (iso: string) => iso.slice(0, 10).replace(/-/g, '');

/** Build a one-event .ics file and download it (opens in Outlook, Apple or Google Calendar). */
function downloadIcs(e: EventItem) {
  const start = new Date(e.start);
  const end = e.end ? new Date(e.end) : new Date(start.getTime() + 3600_000);
  const nextDay = (iso: string) => {
    const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10).replace(/-/g, '');
  };
  const where = [e.room, e.locationText].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EventU//Campus Event Map//EN',
    'BEGIN:VEVENT',
    `UID:${e.id.replace(/[^\w.-]/g, '-')}@eventu`,
    `DTSTAMP:${icsUtc(new Date())}`,
    ...(e.allDay
      ? [`DTSTART;VALUE=DATE:${icsDate(e.start)}`, `DTEND;VALUE=DATE:${nextDay(e.end ?? e.start)}`]
      : [`DTSTART:${icsUtc(start)}`, `DTEND:${icsUtc(end)}`]),
    `SUMMARY:${icsText(e.title)}`,
    ...(where ? [`LOCATION:${icsText(where)}`] : []),
    `DESCRIPTION:${icsText([e.host ? `Host: ${e.host}` : '', e.description.slice(0, 1500), e.url ?? ''].filter(Boolean).join('\n\n'))}`,
    ...(e.url ? [`URL:${e.url}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${e.title.replace(/[^\w -]+/g, '').trim().slice(0, 60) || 'event'}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Share a link that opens the app on this event (native share sheet on phones, else copy). */
async function shareEvent(l: Listing, btn: HTMLElement) {
  const url = new URL(location.href);
  url.searchParams.set('event', l.key);
  url.hash = '';
  const link = url.toString();
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: l.event.title, url: link });
      return;
    }
    await navigator.clipboard.writeText(link);
    const label = btn.querySelector('span')!;
    label.textContent = 'Link copied';
    setTimeout(() => (label.textContent = 'Share'), 2000);
  } catch {
    prompt('Copy this link:', link);
  }
}
