/**
 * Lincoln weather from Open-Meteo (free, no API key; data CC BY 4.0, open-meteo.com).
 * One request gives current conditions, hourly and daily forecasts for 16 days.
 * Cached in localStorage for 30 minutes.
 */
import { TZ } from './time';

const URL_ =
  'https://api.open-meteo.com/v1/forecast?latitude=40.8195&longitude=-96.7025' +
  '&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,is_day' +
  '&hourly=temperature_2m,weather_code,precipitation_probability' +
  '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
  '&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=America%2FChicago&forecast_days=16&timeformat=unixtime';
const CACHE_KEY = 'eventu-weather-v1';
const MAX_AGE = 30 * 60 * 1000;

export interface Weather {
  fetchedAt: number;
  current: { temp: number; feels: number; code: number; wind: number; isDay: boolean };
  hourly: { time: number[]; temp: number[]; code: number[]; pop: (number | null)[] };
  daily: { time: number[]; code: number[]; max: number[]; min: number[]; pop: (number | null)[] };
}

export async function loadWeather(force = false): Promise<Weather | null> {
  if (!force) {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as Weather | null;
      if (c && Date.now() - c.fetchedAt < MAX_AGE) return c;
    } catch {
      /* ignore bad cache */
    }
  }
  try {
    const res = await fetch(URL_);
    if (!res.ok) throw new Error(`weather HTTP ${res.status}`);
    const j = await res.json();
    const w: Weather = {
      fetchedAt: Date.now(),
      current: {
        temp: j.current.temperature_2m,
        feels: j.current.apparent_temperature,
        code: j.current.weather_code,
        wind: j.current.wind_speed_10m,
        isDay: !!j.current.is_day,
      },
      hourly: {
        time: j.hourly.time.map((t: number) => t * 1000),
        temp: j.hourly.temperature_2m,
        code: j.hourly.weather_code,
        pop: j.hourly.precipitation_probability,
      },
      daily: {
        time: j.daily.time.map((t: number) => t * 1000),
        code: j.daily.weather_code,
        max: j.daily.temperature_2m_max,
        min: j.daily.temperature_2m_min,
        pop: j.daily.precipitation_probability_max,
      },
    };
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(w));
    } catch {
      /* storage full or blocked */
    }
    return w;
  } catch (err) {
    console.warn('Weather unavailable:', err);
    return null;
  }
}

type Kind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

/** WMO weather code → kind + label. */
export function describe(code: number): { kind: Kind; label: string } {
  if (code === 0) return { kind: 'clear', label: 'Clear' };
  if (code === 1) return { kind: 'partly', label: 'Mostly clear' };
  if (code === 2) return { kind: 'partly', label: 'Partly cloudy' };
  if (code === 3) return { kind: 'cloudy', label: 'Cloudy' };
  if (code === 45 || code === 48) return { kind: 'fog', label: 'Fog' };
  if (code >= 51 && code <= 57) return { kind: 'drizzle', label: 'Drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: 'rain', label: code >= 65 && code <= 67 ? 'Heavy rain' : 'Rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', label: 'Snow' };
  if (code >= 95) return { kind: 'storm', label: 'Thunderstorms' };
  return { kind: 'cloudy', label: 'Cloudy' };
}

const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 7 9.5 4.3 4.3 0 0 0 7 18z"/>';
const ICONS: Record<Kind, (day: boolean) => string> = {
  clear: (day) =>
    day
      ? '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>'
      : '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>',
  partly: (day) =>
    (day
      ? '<circle cx="8.5" cy="8.5" r="3"/><path d="M8.5 2.5v1.4M2.5 8.5h1.4M4.3 4.3l1 1M12.7 4.3l-1 1"/>'
      : '<path d="M11 6.5A4 4 0 0 1 6 11.5 4 4 0 1 0 11 6.5z"/>') +
    '<path d="M9 20h8a3.5 3.5 0 0 0 .3-7A4.6 4.6 0 0 0 9 12.5 3.8 3.8 0 0 0 9 20z"/>',
  cloudy: () => CLOUD,
  fog: () => '<path d="M4 9h16M3 13h18M5 17h14"/>',
  drizzle: () => '<path d="M7 14h10a3.5 3.5 0 0 0 .3-7A4.8 4.8 0 0 0 7 6.8 3.6 3.6 0 0 0 7 14z"/><path d="M9 17.5v1M13 17.5v1M17 17.5v1"/>',
  rain: () => '<path d="M7 13.5h10a3.5 3.5 0 0 0 .3-7A4.8 4.8 0 0 0 7 6.3 3.6 3.6 0 0 0 7 13.5z"/><path d="m9 16.5-1 3M13 16.5l-1 3M17 16.5l-1 3"/>',
  snow: () => '<path d="M7 13.5h10a3.5 3.5 0 0 0 .3-7A4.8 4.8 0 0 0 7 6.3 3.6 3.6 0 0 0 7 13.5z"/><path d="M9 17v3M7.7 18.5h2.6M15 17v3M13.7 18.5h2.6"/>',
  storm: () => '<path d="M7 13.5h10a3.5 3.5 0 0 0 .3-7A4.8 4.8 0 0 0 7 6.3 3.6 3.6 0 0 0 7 13.5z"/><path d="m12.5 14-2 4h3l-2 4"/>',
};

export function weatherIcon(code: number, isDay = true, size = 18): string {
  const { kind } = describe(code);
  return `<svg class="wx-ico wx-${kind}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind](isDay)}</svg>`;
}

const deg = (n: number) => `${Math.round(n)}°`;

export interface EventForecast {
  code: number;
  label: string;
  temp: string;
  pop: number | null;
  isDay: boolean;
  allDay: boolean;
}

/** Forecast for an event: the hour it starts, or the whole day for all-day events. Null if out of range. */
export function forecastFor(w: Weather, start: Date, allDay: boolean): EventForecast | null {
  const t = start.getTime();
  if (allDay) {
    const ymd = start.toLocaleDateString('en-CA', { timeZone: TZ });
    const i = w.daily.time.findIndex((d) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ }) === ymd);
    if (i < 0) return null;
    const { label } = describe(w.daily.code[i]);
    return { code: w.daily.code[i], label, temp: `${deg(w.daily.max[i])} / ${deg(w.daily.min[i])}`, pop: w.daily.pop[i], isDay: true, allDay: true };
  }
  const h = w.hourly.time;
  if (!h.length || t < h[0] - 3600_000 || t > h[h.length - 1] + 3600_000) return null;
  let best = 0;
  for (let i = 1; i < h.length; i++) if (Math.abs(h[i] - t) < Math.abs(h[best] - t)) best = i;
  const hour = Number(start.toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }));
  const { label } = describe(w.hourly.code[best]);
  return { code: w.hourly.code[best], label, temp: deg(w.hourly.temp[best]), pop: w.hourly.pop[best], isDay: hour >= 7 && hour < 18, allDay: false };
}

/** Header chip + a small drop-down with the next 5 days. */
export function renderWeather(btn: HTMLElement, panel: HTMLElement, w: Weather | null) {
  if (!w) {
    btn.hidden = true;
    return;
  }
  const c = w.current;
  const { label } = describe(c.code);
  btn.hidden = false;
  btn.innerHTML = `${weatherIcon(c.code, c.isDay, 20)}<span class="wx-temp">${deg(c.temp)}</span><span class="wx-label">${label}</span>`;
  btn.title = `${label}, ${deg(c.temp)}F (feels like ${deg(c.feels)}). Wind ${Math.round(c.wind)} mph. Click for the forecast.`;
  const days = w.daily.time.slice(0, 5).map((d, i) => {
    const name = i === 0 ? 'Today' : new Date(d).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short' });
    const pop = w.daily.pop[i];
    return `<li><span class="wx-day">${name}</span>${weatherIcon(w.daily.code[i], true, 18)}<span class="wx-hl"><b>${deg(w.daily.max[i])}</b> ${deg(w.daily.min[i])}</span><span class="wx-pop">${pop && pop >= 20 ? `${pop}%` : ''}</span></li>`;
  });
  panel.innerHTML = `
    <div class="wx-now">${weatherIcon(c.code, c.isDay, 30)}<div><b>${deg(c.temp)}F</b> ${label}<br><span>Feels like ${deg(c.feels)} · Wind ${Math.round(c.wind)} mph</span></div></div>
    <ul class="wx-days">${days.join('')}</ul>
    <div class="wx-src">Lincoln, NE · <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></div>`;
}
