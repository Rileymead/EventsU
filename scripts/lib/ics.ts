// Minimal iCalendar (RFC 5545) reader: enough for VEVENT feeds.

export interface IcsEvent {
  [prop: string]: { value: string; params: Record<string, string> }[];
}

function unescape(v: string): string {
  return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
}

export function parseIcs(text: string): IcsEvent[] {
  // Unfold continuation lines (a line starting with space or tab continues the previous one).
  const lines = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events: IcsEvent[] = [];
  let cur: IcsEvent | null = null;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {};
    else if (line === 'END:VEVENT') {
      if (cur) events.push(cur);
      cur = null;
    } else if (cur) {
      const m = line.match(/^([A-Z0-9-]+)((?:;[^:]*)?):(.*)$/i);
      if (!m) continue;
      const params: Record<string, string> = {};
      for (const p of m[2].split(';').filter(Boolean)) {
        const [k, ...v] = p.split('=');
        params[k.toUpperCase()] = v.join('=').replace(/^"|"$/g, '');
      }
      const key = m[1].toUpperCase();
      (cur[key] ??= []).push({ value: unescape(m[3]), params });
    }
  }
  return events;
}

/** Parse DTSTART/DTEND values: 20261208T180000Z, 20261208T120000 (with TZID), or 20261208 (all-day). */
export function icsDate(v: { value: string; params: Record<string, string> }): { iso: string; allDay: boolean } | null {
  const s = v.value.trim();
  let m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (m) return { iso: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`, allDay: false };
  m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (m) {
    // Floating or TZID time. This feed's institution is in Chicago; treat it as Chicago local time.
    return { iso: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`, allDay: false };
  }
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return { iso: `${m[1]}-${m[2]}-${m[3]}`, allDay: true };
  return null;
}
