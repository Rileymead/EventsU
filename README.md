# EventsU

An interactive 3D event map of the University of Nebraska–Lincoln campus.

> Work in progress — step 3 of 4 (real event feeds). Mobile polish and East Campus toggle come in step 4.

```bash
npm install
npm run dev                         # http://localhost:5173
npm run fetch-events                # refresh public/data/events.json from all sources (~30 s)
npm run fetch-events -- --cached    # re-match locations only, after editing data/aliases.json
npm run fetch-osm                   # re-download buildings/streets from OpenStreetMap
npm run sample-events               # regenerate labelled sample data (open the app with ?sample)
```

Event sources: events.unl.edu (JSON), NvolveU public iCalendar feed, huskers.com schedule data (home events only).
Location matching is controlled by `data/aliases.json`; anything that doesn't match is listed in
`data/unmatched-locations.json`.

Map data © OpenStreetMap contributors (ODbL). Not an official UNL site.
