# nbfiremap

Live wildfire activity in New Brunswick: fire locations, perimeters, satellite hotspots, smoke forecasts and fire weather on one interactive map.

**Live:** [fire.nbapps.ca](https://fire.nbapps.ca) (also [www.nbfiremap.ca](https://www.nbfiremap.ca)) · **Source:** [github.com/jtgis/nbfiremap](https://github.com/jtgis/nbfiremap) · Part of [nbapps.ca](https://nbapps.ca)

> **Disclaimer:** This is an unofficial community project. In an emergency call 911. For official wildfire information, alerts and restrictions, always check [GNB Fire Watch](https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html), [NB Emergency Measures](https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts.html) and [Alert Ready](https://www.alertready.ca/).

---

## Features

- **Active fires**: new, out of control, being monitored, contained, under control, being patrolled and extinguished fires from GeoNB.
- **Fire summary**: totals, area burned and fires by status, with PDF and Excel export.
- **History**: step back through archived daily fire and hotspot snapshots.
- **Burn restrictions**: today's burn ban map and links to the official NB restrictions.
- **Wildfire perimeters**: current fire boundaries across Canada from [CWFIS](https://cwfis.cfs.nrcan.gc.ca/maps/fires).
- **Satellite hotspots**: MODIS and VIIRS detections from [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/).
- **Smoke forecasts**: surface smoke forecasts with a timeline animation.
- **Fire danger, Fire Weather Index (FWI) and Fire Behaviour Prediction (FBP)**: daily CWFIS maps with date sliders.
- **Weather and air quality**: weather stations, lightning, radar and the Air Quality Health Index (AQHI).
- **511 road information**: road events, winter road conditions, ferries and highway webcams.
- **Sentinel-2 imagery**: recent satellite imagery from Esri Living Atlas.
- **Aircraft**: ADS-B positions from the [OpenSky Network](https://opensky-network.org/), sometimes including water bombers.
- **Nearby fires**: click a town, or press the locate button, to list active fires within 30 km with distances and frame them on the map.
- **Data freshness**: a line under the bottom buttons shows the active-fire count and when the fire data was last downloaded. It turns amber if the sync looks stalled.
- **Français**: an FR/EN toggle covers the map controls, fire pop-ups and Nearby Fires (the summary, help and history panels are English only).
- **Official sources first**: Help, the fire summary and Nearby Fires link to NB Emergency Measures, Alert Ready and NB Fire Watch.

## Data sources

| Source | Provider | What it provides |
|--------|----------|------------------|
| [GNB Fire Watch](https://www.gnb.ca/en/topic/laws-safety/emergency-preparedness-alerts/fire-watch.html), [GeoNB](https://geonb.snb.ca/) | Province of New Brunswick (Emergency Response Division) | Fire locations and status, season summary, burn restrictions, Crown land |
| [CWFIS](https://cwfis.cfs.nrcan.gc.ca/home) | Natural Resources Canada, Canadian Forest Service | Perimeters, [fire danger](https://cwfis.cfs.nrcan.gc.ca/maps/fdr), [FWI](https://cwfis.cfs.nrcan.gc.ca/background/summary/fwi), [FBP](https://cwfis.cfs.nrcan.gc.ca/background/summary/fbp) |
| [Weather](https://weather.gc.ca/), [AQHI](https://www.canada.ca/en/environment-climate-change/services/air-quality-health-index.html) | Environment and Climate Change Canada | Weather stations, lightning, radar, smoke forecasts, air quality |
| [Smoke forecasts](https://www.weather.gov/sti/smoke) | NOAA National Weather Service | Surface smoke concentration (public domain) |
| [FIRMS](https://firms.modaps.eosdis.nasa.gov/) | NASA | MODIS and VIIRS hotspots |
| [Sentinel-2 via Living Atlas](https://www.esri.com/arcgis-blog/products/arcgis-living-atlas/imagery/sentinel-2-landsat/) | ESA / Esri | Recent satellite imagery |
| [511 New Brunswick](https://511.gnb.ca/) | Province of New Brunswick, Transportation and Infrastructure | Road events, winter roads, ferries, webcams |
| [OpenSky Network](https://opensky-network.org/) | OpenSky Network contributors | Aircraft positions (non-commercial use) |

All data stays the property of its providers and is used under their terms. This repository does not change the underlying datasets.

## How it works

A static page on GitHub Pages with no server and no build step. Most layers are read live from the providers' public services when the page opens. GitHub Actions keep copies of the sources that browsers can't read directly, and build the minified script:

- **Hourly Fire Data Sync** (`erd.yml`): saves the latest GNB fire data to `erd/`.
- **Hourly 511 Data Sync** (`511.yml`): saves 511 road data to `511/`.
- **Daily Fire Data Archive** (`archive.yml`): adds the day's fire and hotspot snapshot to `archive/` for the History viewer.
- **Minify app.js** (`minify.yml`): rebuilds `app.min.js` after each push that changes `app.js`.

Libraries: **[Leaflet 1.9](https://leafletjs.com/)** with Esri Leaflet, MarkerCluster and LocateControl for the map; **jsPDF** and **SheetJS** for exports; **Font Awesome 6** for icons. Everything else is vanilla JavaScript in `app.js`; the site loads the minified `app.min.js` and falls back to `app.js`. See [CODEBASE.md](CODEBASE.md) for a developer guide to the code.

## Project structure

```
├── index.html            # page markup and library imports
├── style.css             # the whole theme (shared nbapps.ca look)
├── app.js                # all application logic (edit this one)
├── app.min.js            # minified copy the site loads (built by minify.yml)
├── CODEBASE.md           # developer guide
├── erd/                  # latest GNB fire data (hourly)
├── 511/                  # latest 511 road data (hourly)
├── archive/              # daily snapshots for the History viewer
├── .github/workflows/    # erd.yml, 511.yml, archive.yml, minify.yml
├── favicon.svg           # tab icon (matches the nbapps.ca logo)
├── og-preview.png        # social sharing image
└── robots.txt, sitemap.xml
```

## Running locally

Serve the folder with any web server:

```bash
python3 -m http.server 8000    # then open http://localhost:8000
```

On `localhost` the page loads `app.js` directly, so your edits show without minifying. Live layers are fetched from public APIs, so you need an internet connection.

> **Editing the app:** edit `app.js`, never `app.min.js`. The *Minify app.js* workflow rebuilds `app.min.js` automatically after each push that changes `app.js`.

## Acknowledgements

- **Firefighters, emergency response teams and support staff**, for their work protecting lives, communities and forests.
- **Open data providers** in New Brunswick, Canada, the United States and abroad, for making this data public.
- **Leaflet, Esri Leaflet and the OpenSky Network**, for the open tools that make this possible.

## License

No licence file has been added for the code yet. The data belongs to its providers and is subject to their terms.
