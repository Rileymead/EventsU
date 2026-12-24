# EventU

An interactive 3D event map of the University of Nebraska–Lincoln campus: holographic buildings from
OpenStreetMap, glowing event markers, and a filterable list of what's happening on City Campus and East Campus.

Not an official UNL site. Map data © OpenStreetMap contributors (ODbL).

## Run it

Needs Node.js 20 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. To build a static site into `dist/` (it works from any folder or sub-path,
e.g. GitHub Pages):

```bash
npm run build
```

```bash
npm run preview
```

## Texture packs (looks)

The app ships with two complete looks. Pick one with the **map button** (top of the map controls), or
link straight to one with `?theme=explore` / `?theme=holo`. The choice is remembered on that device.

| Pack | What it looks like |
| --- | --- |
| **Explore** (default) | A clean maps-app style: frosted rounded cards, system font, solid shaded 3D buildings, round category pins, cased roads and green grounds. Follows the phone's light/dark setting, or force Light/Dark in the picker. Built phone-first: full-screen map, a bottom sheet for the list, the event card as a swipe-to-dismiss sheet, and controls up top out of your thumb's way. |
| **Hologram** | The original glowing night HUD with additive "glass" buildings and scanlines. |

A pack is three pieces: map colours in `src/theme.ts` (used by `src/map/style.ts`), the 3D building
treatment in `src/map/buildings.ts`, and a CSS skin scoped by `<html data-pack="…">` in `src/packs/`.
Category colours are CSS variables (`--cat-sports` etc.), so a pack can recolour them too.

### Install it like an app

EventU is a Progressive Web App. On iPhone, open it in Safari, tap Share, then **Add to Home Screen**; on
Android, Chrome offers **Install app**. It then opens full-screen with its own icon. (Install needs the
site to be served over HTTPS, e.g. GitHub Pages, or `npm run phone -- --tunnel` for testing.)

## Live site

**https://rileymead.github.io/EventsU/** — open it on any phone or computer. On iPhone, Safari's Share >
**Add to Home Screen** installs it as an app.

It is built and hosted by GitHub Actions (`.github/workflows/pages.yml`) on every push to the main branch,
and again every morning with freshly downloaded events, so it stays current even when your computer is off.
To update it right away: Actions tab > "Publish to GitHub Pages" > **Run workflow**.

One-time setup, once per repository: **Settings > Pages > Source: GitHub Actions**.

## Open it on your iPhone (or any phone)

```bash
npm run phone
```

This builds the app, serves it on your network and prints a **QR code**: point the iPhone's Camera app at
it and tap the link. The phone must be on the **same Wi-Fi** as the computer.

**On Windows, run this once first**, or Windows Firewall will block the phone (it asks for permission):

```bash
npm run phone:allow
```

It adds one firewall rule (port 5173, private networks only) and turns off Windows' automatic block on
Node.js if that pop-up was ever cancelled. If it says your Wi-Fi is set to **Public**, switch it to Private
(Settings > Network & internet > Wi-Fi > your network > Network profile type). `npm run phone:disallow`
removes the rule.

**Still not loading?** Use a temporary internet link instead. It works from any network, including
cellular, and is HTTPS, so "Add to Home Screen" works too:

```bash
winget install --id Cloudflare.cloudflared
```

```bash
npm run phone -- --tunnel
```

Scan the second QR code. The link lasts until you press Ctrl+C, and anyone who has it can open the app
meanwhile. Use `npm run phone -- --dev` for the live dev server instead (edits reload on the phone).

Common causes when the Wi-Fi link won't load: the phone is on cellular or a guest network, a VPN is on
(computer or phone), the Wi-Fi isolates devices (common on school and hotel networks; use `--tunnel`), or
another `npm run dev` is already using port 5173.

## Refresh the events

The browser never calls the event sites. A script downloads every source and writes one file,
`public/data/events.json`. Run it whenever you want fresh data (it takes about a minute because it
waits 5 seconds between requests to events.unl.edu, as that site's robots.txt asks):

```bash
npm run fetch-events
```

It fetches 7 days back and 90 days ahead, removes duplicates, matches each location to a building, and
prints a summary. If a source fails, its previous events are kept and the app's data badge shows
"Feed issue". Raw downloads are cached in `.cache/`.

### Refresh automatically every Monday (Windows)

```bash
npm run schedule-weekly
```

This creates a Windows scheduled task, "EventU weekly events", that runs `npm run fetch-events` every
Monday at 7:00 AM. If the computer is off or asleep then, it runs as soon as possible afterwards. It
needs no administrator rights and runs only while you are signed in. Output goes to
`.cache/weekly-fetch.log`. To test it right away, run `Start-ScheduledTask -TaskName "EventU weekly events"`;
to remove it, run `npm run unschedule-weekly`. The task is tied to the folder you ran the command in, so
run it again if you move the project.

### Fixing locations

Locations are matched to buildings only through names: the building's own OpenStreetMap name, plus the
aliases in **`data/aliases.json`**. Nothing is ever guessed. Events that don't match appear in the list
under "Not on the map" (online, off campus, or unmatched), and their location texts are written to
`data/unmatched-locations.json`, most common first.

To place one, add an alias to the right building in `data/aliases.json` (the file explains the format;
building ids like `way:70870925` are OpenStreetMap ids; search for the building's name in
`public/data/city-buildings.json`, or click the building on openstreetmap.org), then re-run matching without downloading again:

```bash
npm run fetch-events -- --cached
```

An entry can also set `displayName` to change how a building is labelled, for example when one OSM outline
covers a larger complex (the Temple Building also houses the Ross Media Arts Center).

The `online` and `offCampus` lists in the same file hold patterns for virtual and off-campus events.

## Sources

| Source | What is used | Notes |
| --- | --- | --- |
| events.unl.edu | Monthly JSON (`/YYYY/MM/?format=json`); ICS and RSS also exist | Closures, deadlines, holidays and cancelled events are skipped. |
| NvolveU (unl.campuslabs.com/engage) | Public iCalendar feed `engage/events.ics` | Student organization events. The site's robots.txt disallows `/engage/api/`, so the JSON API is not used. The feed covers roughly the next 30 days. |
| huskers.com | The schedule data the site itself loads (`website-api/schedule-events`) | No ICS or RSS is offered. **Home events only**, including off-campus home venues such as Pinnacle Bank Arena and Haymarket Park. |

No source needs a login. If one ever did, it would not be worked around; the app supports clearly
labelled sample data for that case (see below).

## Using the map

- Drag to pan, scroll or pinch to zoom, right-drag or Ctrl-drag (two fingers on phones) to rotate and tilt.
  The buttons on the right pick the map style, switch 2D/3D, zoom, reset north and go back to campus.
- **City / East** at the top switches campus.
- The list opens at today, with a red "Now" line where upcoming events begin; scroll up for earlier ones.
- Time range: Day, Week (Sunday–Saturday) or Month, with arrows, a date picker and Today. All times are
  America/Chicago.
- **Filters** (next to search) opens the category chips and sorting. Double-click or Alt-click a chip to
  show only that category. Sort by start time, name or building. Press `/` to jump to search.
- Click a marker, building or list item to fly there and open its card. Markers cluster when zoomed out;
  a building with several events shows a count and lists them.
- A repeating event shows one marker per day but one entry in the list.
- The camera is kept in the URL hash and the filters in the query string, so any view can be bookmarked
  or shared (e.g. `?campus=east&range=month&cats=sports`).
- The event card shows the time, place and host, the weather forecast for the event, every upcoming date of
  a repeating event, walking directions, an Add to calendar button (.ics file) and a Share link
  (`?event=…`) that opens the app on that event.
- The weather in the EventU bar shows current Lincoln conditions; click it for a 5-day forecast.
- On phones the list is a bottom sheet: drag or tap its handle to resize it. Tapping search opens it full
  height. In the Explore pack the event card is a sheet too: drag its top down to close it.
- The map button in the controls switches texture pack and light/dark (see "Texture packs" above).

## Other commands

```bash
npm run fetch-osm        # re-download buildings, streets and grounds from OpenStreetMap (Overpass API)
npm run sample-events    # regenerate public/data/events.sample.json; open the app with ?sample to use it
npm run typecheck
```

Building heights come from the OSM `height` tag, else `building:levels` × 3.5 m, else an estimate by
building type (marked `heightEstimated`).

## Files

```
data/aliases.json             building aliases, online and off-campus patterns (edit this)
data/unmatched-locations.json locations that matched nothing (written by fetch-events)
public/data/<campus>-*.json   OSM buildings, roads, grounds and campus outlines per campus
public/data/events.json       all events, written by fetch-events
public/fonts/                 self-hosted map label glyphs (base64 JSON, read by src/map/style.ts)
scripts/fetch-events.ts       downloads the sources and writes events.json
scripts/sources/              one adapter per source
scripts/lib/                  iCalendar parser, text cleanup, location matcher, categories
scripts/fetch-osm.ts          downloads and converts OSM data
scripts/phone.ts              npm run phone: serve on the network with a QR code (or an HTTPS tunnel)
src/main.ts                   app wiring: map, campus toggle, selection, URL state
src/map/                      map style, 3D building layer (deck.gl), event markers
src/ui/                       side panel / bottom sheet, event card, map-style picker
src/theme.ts                  texture packs: map and building palettes, light/dark
src/packs/                    CSS skins per texture pack (explore.css; holo is styles.css + ui.css)
public/manifest.webmanifest   app install info; icons in public/icons/
src/derive.ts                 filtering, sorting, grouping
src/time.ts                   America/Chicago date helpers
```

Built with Vite, TypeScript, MapLibre GL JS, deck.gl and supercluster. No API keys or paid services.
Weather comes from [Open-Meteo](https://open-meteo.com/) (free, no key, CC BY 4.0), fetched by the browser
and cached for 30 minutes; if it can't be reached, the weather spot simply stays hidden.
The visual style is inspired by open-world game maps; no game assets are used.
