import type { Listing } from '../derive';
import { CATEGORY, iconSvg, catColor } from '../categories';
import { formatDayShort, formatTime } from '../time';
import { esc } from './dom';

export function whereText(l: Listing): string {
  const e = l.event;
  if (l.building) return l.building.name + (e.room ? ` · ${e.room}` : '');
  if (e.locationStatus === 'online') return 'Online';
  return e.locationText || 'Location not listed';
}

/** Short place for list rows: the building only (room and host are in the card). */
function placeText(l: Listing): string {
  const e = l.event;
  if (l.building) return l.building.name;
  if (e.locationStatus === 'online') return 'Online';
  return e.locationText || 'Location not listed';
}

/** Compact row used in the side list and in building cards. */
export function listItemHtml(l: Listing, opts: { showDay?: boolean; selected?: boolean; windowFrom?: Date } = {}): string {
  const e = l.event;
  const c = CATEGORY[e.category];
  const ongoing = opts.windowFrom && l.start < opts.windowFrom;
  const time = ongoing ? 'Ongoing' : e.allDay ? 'All day' : formatTime(l.start);
  const repeat = l.occurrences.length > 1 ? `<span class="li-repeat" title="${esc(e.recurrence ?? 'Repeats')}">↻ ${l.occurrences.length}×</span>` : '';
  const past = new Date(e.end ?? e.start).getTime() < Date.now();
  return `
    <button class="li${opts.selected ? ' is-selected' : ''}${past ? ' is-past' : ''}" data-key="${esc(l.key)}" style="--c:${catColor(e.category)}">
      <span class="li-icon" title="${c.label}">${iconSvg(e.category, 15)}</span>
      <span class="li-main">
        <span class="li-title">${esc(e.title)}</span>
        <span class="li-meta">${esc(placeText(l))}</span>
      </span>
      <span class="li-time">${opts.showDay ? `<span>${formatDayShort(l.start)}</span>` : ''}${time}${repeat}${e.sample ? '<span class="tag-sample">Sample</span>' : ''}</span>
    </button>`;
}
