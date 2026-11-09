# Agent instructions

## exe.dev environment

- This repository runs in an exe.dev VM.
- Use only documented exe.dev features. See <https://exe.dev/docs.md> and <https://exe.dev/docs/proxy.md>.
- Do not use undocumented local endpoints. They are internal, unstable, and unsupported.

## Railway service

- Railway deploys the `main` branch of the `vdveen/dashboarddeelmobiliteit-anne` fork to the existing `dashboarddeelmobiliteit` project and its `production` environment.
- The project ID is `85622316-5f8e-4eec-9a0c-d3ca3336b928`. The production environment ID is `5d7678ad-1cd0-46e4-8993-15dcacdc0dfd`.
- The Railway CLI is installed at `~/.local/bin/railway`. Run `railway whoami` before commands that need Railway access.
- If the CLI is not authenticated, ask the owner to run `railway login`. For a remote terminal without a local browser, use `railway login --browserless` and complete the device-code flow on another device.
- After authentication, link this checkout with `railway link --project 85622316-5f8e-4eec-9a0c-d3ca3336b928 --environment 5d7678ad-1cd0-46e4-8993-15dcacdc0dfd`. Select the existing web service if the CLI asks for a service.
- Do not create another Railway project or service for this app unless the user asks for one. A push to `origin/main` starts the normal production deployment through the GitHub integration.
- Use a project-scoped `RAILWAY_TOKEN` for unattended Railway commands. Never commit a Railway token or account credentials.
- `.railway/railway.ts` defines the `voi-vehicle-monitor` cron service as a named partial. Follow `.railway/README.md` to plan and apply it after the user authenticates the CLI.
- `voi-vehicle-monitor` collects every ten minutes (`*/10 * * * *`) into `voi-postgis`, a PostgreSQL/PostGIS database with a persistent volume. `voi-snapshot-api` serves a read-only HTTP API; the app uses `POST /availability` (the chart that opens after a selection on the Aanbod page), `POST /zone-counts` (the Voi contract monitor) and `POST /hub-counts` (Drukte). No GitHub deploy key is needed.
- The collector rounds `captured_at` down to the nearest ten-minute boundary, so a late container start still writes one row per boundary and the primary key keeps the run idempotent. The volume is 5 GB, the maximum on the current Railway Hobby plan. Ten-minute collection writes roughly 6 GB per year, so the volume fills after about nine months unless the plan is upgraded (then raise `sizeMB` in `.railway/railway.ts`) or old snapshots are pruned.
- `GET /index.json` takes optional ISO-8601 `from` and `to` parameters and defaults to the last seven days. `POST /availability` (also `GET` with a `polygon` query parameter) returns per-snapshot counts inside a GeoJSON Polygon or MultiPolygon. Validation lives in `scripts/voi_availability.py`, which imports neither Flask nor psycopg so it can be unit tested anywhere. Add any new `scripts/voi_*.py` module to the `COPY` line in `Dockerfile.voi-monitor`.
- Keep `DATABASE_URL` and database credentials in Railway. Never print or commit their values.
- `voi-vehicle-monitor` reads the authenticated `park_events` endpoint and needs the `DASHBOARDDEELMOB_KEY` service variable set in the Railway UI. Never commit, log, or print the key. The collector sends it as an `apikey` header, so it never reaches a stored URL. The key for local validation lives in `/home/exedev/.env`, outside the repository; keep it there.
- The 5 GB volume fills around June 2027 at the current rate; revisit retention (upgrade the plan, prune, or downsample) once `/health` reports `database_bytes` above 4 GB.
- After storing its own boundary, each collector run backfills missed ten-minute boundaries, newest first, from `TEN_MINUTE_START` in `scripts/voi_database.py` (older snapshots are hourly). In October 2026 the source answered past timestamps for about 36 hours and returned an empty list further back. The backfill stores no empty answers and stops at the first one or at the first fetch error. A crashed run after an upstream outage (HTTP 502/503) therefore heals on its own once the source recovers, as long as it recovers within that reach.
- The dashboard API combines data grants as one set of allowed operators and one set of allowed municipalities, and a request must pass both. A Voi grant plus a municipality grant (Hilversum, 12 to 13 October 2026, since revoked) therefore leaves only Voi inside that municipality, and `menu/acl` then returns its default operator and municipality lists instead of the real grants. The collector's NL-wide `operators=voi` request gets 403 in that state. Fixing it needs a backend change or an account (and key) with only the Voi grant.
- `voi-vehicle-monitor` was paused from 12 October 2026 09:30 UTC to 13 October 07:20 UTC while the API key had only Voi-in-Hilversum access. The Hilversum grant was then revoked and the start command was restored to `python3 -m scripts.voi_database`. A Railway redeploy reuses the start command stored in the deployment it copies, so redeploy a deployment that already has the wanted command, or deploy a fresh build.
- Only the first failed collector run of an outage crashes (`outage_ongoing` in `scripts/voi_database.py`), so Railway sends one crash email per outage. Later runs log `Still failing at ...` and exit 0. Watch `/health` (`stale`) for an outage that outlasts that email.
- Railway dropped `voi-vehicle-monitor`'s cron schedule with the deployment of 22 October 2026 20:35 UTC (the day of a Railway incident). Later deployments then ran once and stopped, so collection stopped after 23 October 09:10 without a crash email. `railway config apply` restored it on 26 October and the collector's backfill filled the gap. When `/health` reports `stale` but the logs show no failure, run `railway config plan` and check `deploy.cronSchedule`.
- `POST /operational-counts` caches the non-defect Voi counts the Aanbod chart (Beschikbare voertuigen, per day) shows, for the ten region municipalities and the three regions. The allowed zone_ids live in `scripts/voi_operational_counts.py`. It answers from `voi_operational_counts` and asks `park_events` (with `DASHBOARDDEELMOB_KEY`, a reference to the collector's variable) only for moments it lacks. It stores a moment once it is a day old and never stores an empty answer. The chart then asks `park_events` only for days without a cached count, or for other operators on that day.
- Usage is sporadic, so idle memory is kept low: `voi-snapshot-api` has `sleepApplication` (it sleeps after 10 minutes without traffic, and the first request after that waits for a cold start) and `voi-postgis` runs with `shared_buffers=16MB`. The page cache still grows to over 1 GB during heavy queries and is released afterwards. `voi-postgis` cannot sleep, because the collector writes every ten minutes.
- Every snapshot now stores `is_non_operational`. `is_reserved` and `is_available` stay nullable because the source still omits them. Do not treat unknown status as available.

## Parkeernaleving

- The Aanbod filterbar switches between Parkeerduur (with Defecte voertuigen) and Parkeernaleving (`filter.parkeerweergave`). Parkeernaleving copies the bands of Groningen's "Buiten hubs geparkeerd" tool (thijsoost.nl/deelmobiliteit/parkeren.html): within 20 m of a hub counts as in it, then 20-50, 50-200 and over 200 m.
- Distances go to the hubs of the Parkeerhubs layer, which come from each operator's own service area, so a bike is compared only with its own operator's hubs. Only `bicycle` and `cargo_bicycle` are measured. The logic is in `src/helpers/parkingCompliance.ts`; the hubs load in `src/customHooks/useParkingHubsForCompliance.ts`.

## Drukte

- The third value of the Aanbod toggle (`filter.parkeerweergave` `drukte`) replaces the vehicles with where trips ended (`v2/trips/destinations`) in a period (1 hour to 30 days) before the Aanbod date. It is modelled on Groningen's "Drukke plekken" tool (thijsoost.nl/deelmobiliteit/drukte.html), which does the same for parked vehicles.
- The units are Hubs (own-operator hub within 20 m), Plekken (hubs of all operators grouped by complete linkage within 500 m, as `places.py` of the Voi trips analysis; a trip end counts for the place of its nearest own-operator hub within 500 m) and Buiten hubs (the remaining ends, including operators without hubs, clustered with Groningen's method). The measures are Ritten geëindigd, Piekuur, Uren druk, Boven normaal (against the same weekday hours of the four weeks before, an extra request) and Netto aankomst (needs `v2/trips/origins`, an extra request).
- The logic is in `src/helpers/rideEndPeaks.ts`, the trips load in `src/customHooks/useDrukteData.ts`, and the settings (`state.drukte`) are persisted and read through `selectDrukteSettings`. Spot names come from PDOK reverse geocoding.
- Two more measures count parked Voi vehicles instead of trip ends, for Hubs and Plekken only: Meeste voertuigen and Tijd te vol (the share of snapshots with more than 5, 10, 15 or 20 vehicles, with the periods too full). They read `POST /hub-counts` on `voi-snapshot-api` (validation in `scripts/voi_hub_counts.py`), which counts every Voi vehicle, defect ones included, within 20 m of each zone per snapshot. A zone is a Voi hub, or a place as one MultiPolygon of its Voi hubs; the endpoint repairs and merges overlapping hubs. Vehicles and zones meet on a 0.001-degree grid, so the query stays at about 3-12 s per week for Amersfoort; the frontend (`src/api/voiHubCounts.ts`) asks one week per request, two at a time, to stay below the 30 s statement timeout.

## Contractnaleving Voi

- `/stats/prestaties-aanbieders` shows `src/components/VoiContract/VoiContractMonitor.tsx` instead of upstream's permit overview, which fails for operator and regional accounts. The route switch is in `src/pages/dashboard/DashboardPage.tsx`; the upstream components stay unused to keep merges simple.
- The zones and norms live in `src/config/voiContractZones.ts`. Bedrijventerreinen and Regio Amersfoort knooppunten come from the province's My Maps map "Deelfietslocaties Regio Amersfoort"; points marked `unverified` are Voi hubs standing in for a stop location that still needs checking.
- A knooppunt is a 300 m circle, minus the part closer to another knooppunt, so the two sides of Amersfoort Centraal, Hilversum and P+R Eemnes count separate bikes. Eis 36 estimates the share of minutes covered by measurements from 06:00 to 24:00 Amsterdam time with at least 2 non-defect bikes. Each snapshot covers the following interval, capped at the next snapshot and 10 minutes, or 60 minutes before TEN_MINUTE_START. Missing minutes are excluded from the denominator and shown separately as unknown coverage. Green means at least 80% of covered minutes met the norm; red means less than 80%. No coverage means no percentage or verdict. Day, week and month totals sum covered minutes; a fully measured day has 1,080 minutes. The archive cannot establish minute-by-minute availability or whether a non-defect bike is reserved. Eis 39 checks weekdays at 12:00 against Tabel 4 and at least 3 dropzones: current Voi hubs inside the terrein with a non-defect bike within 20 m. Eis 2 averages every snapshot of the calendar week.
- The page has a week view and a month view. The month view asks one calendar week per request (two at a time), because a month can exceed the API's 31-day window and a week stays far below the 30 s statement timeout.
- In the month view, show the missing-minute notes in the weekly columns and month total only when that knooppunt has at least 10 missing minutes across the month. Smaller gaps remain in the tooltips. This display threshold does not change the percentage or verdict.
- The page reads `POST /zone-counts` on `voi-snapshot-api` (validation in `scripts/voi_zone_counts.py`), which returns non-defect counts and occupied hubs per snapshot for every zone in one query.

## Hilversum viewer

- `apps/hilversum/` is a separate public map app for Hilversum and Wijdemeren, served at `/hilversum/`. `npm run build` builds it into `build/hilversum/` after the dashboard. See `apps/hilversum/README.md`.
- It uses public endpoints only and reuses the dashboard's service area and parking hub code. Keep `src/helpers/service-areas/mapData.ts`, `roles.ts`, and `map.service_areas.ts` free of imports that pull in React, Redux, or moment.

## Zones map

- `apps/zones/` is a public national map of the MDS `public/zones` feed, served at `/zones/`. `npm run build` builds it into `build/zones/`. See `apps/zones/README.md`.
- Its place list must stay the upstream dashboard's list (`dashboard-api/public/municipalities` in API order), without this fork's regional presets or ordering.
- It and the Hilversum viewer are built by `scripts/build-map-app.mjs`.

## Voi trips page

- `apps/voi-trips/` is a static analysis page served at `/voi-trips/`; `scripts/build-voi-trips.mjs` copies it into `build/voi-trips/` during `npm run build`. See `apps/voi-trips/README.md`.
- The page is behind the dashboard login. It loads its data from `voi-snapshot-api` (`GET /voi-trips/data`), which checks the visitor's dashboard token against the dashboard API's `menu/acl` and only answers for admins or accounts with Voi and a region municipality. When `menu/acl` hides a Voi grant, it checks with `v2/park_events/stats` instead (see `apps/voi-trips/README.md`).
- The data is `scripts/voi_trips_data.enc`, encrypted because the repository is public. The pipeline in `~/data/voi-trips` (outside the repo; it needs the API key and the raw trips) generates it. The key is `VOI_TRIPS_KEY` in Railway (`voi-snapshot-api`) and in `/home/exedev/.env`. Never commit, log, or print it, and never commit the decrypted data.

## Commit and push changes

- After completing and validating a small or medium change or fix, commit and push it when there are no significant risks or unresolved design choices. Do not ask for separate confirmation. The user prefers to revert a change they do not want.
- At the end of each such request, state whether you committed and pushed the code. If you did not, state why.
- Never commit or push changes to the core `Stichting-CROW/dashboarddeelmobiliteit-app` repository unless the user specifically asks you to do so. A request to commit or push that does not name a remote authorizes only the `origin` fork, `vdveen/dashboarddeelmobiliteit-anne`.

## Merging upstream

- `stichting-crow` is the upstream remote (`Stichting-CROW/dashboarddeelmobiliteit-app`). Merge its `main` into this fork's `main`; do not rebase, because `main` is published and deployed.
- Keep the fork's Servicegebieden overlay (`src/components/MapLayer/DdServiceAreasOverlay.tsx`). Outside /map/servicegebieden it shows every operator with a service area in the selected place or region, minus the operators excluded in the Aanbieders filter, and it also drives the Parkeerhubs layer. Upstream (`7bc90f7e`, October 2026) instead shows one operator, picked in a dropdown on the Servicegebieden row of "Wijzig lagen". That dropdown writes `service_areas.visible_operators`, the state the /map/servicegebieden page uses, and its overlay replaces an unavailable choice with the first available operator. The October 2026 merge dropped the dropdown in `src/components/SelectLayer/DataLayerList.tsx` and upstream's `src/helpers/service-areas/useAvailableServiceAreaOperators.ts`. Git merges the `DataLayerList.tsx` part cleanly, so check that file by hand after each merge, and ask the user before adopting upstream's single-operator behaviour.
- Upstream PR #253 (merged 28 October 2026) added `src/components/Map/MapControls/LassoTool.tsx`, a cut-down version of this fork's lasso: no polygon mode and no Voi availability chart. Git merges its mount in `src/components/Map/MapComponent.tsx` cleanly, next to the fork's `ParkSelectionTool`, which would show two selection buttons on Aanbod. In the November 2026 merge the user kept `ParkSelectionTool`: the upstream files stay in the tree, unused, and `MapComponent.tsx` does not mount `LassoTool`. Remove that mount again if a later merge brings it back.
- In November 2026 the user deferred upstream's Aanbod rewrite: `96fa2b49` (guests see NL-wide clusters, no random start municipality), `f6a557f0` (the "Heel NL" toggle) and `ab5c11ba` (Clusters merged into Voertuigen, `vehicles-point` deleted, `pollParkingData.js` rewritten). They conflict with the fork's `operational_status` filter, its per-bin counts, the Parkeernaleving icons on `vehicles-point` and `ParkSelectionTool`, and with Heel NL on, the public vehicles would also be counted in the lasso and the stats. The other commits up to `d367ffa7` (5 November) were cherry-picked with `-x` and their release notes (`ec9cb1ad`); `cd43c690` (the 5 November release notes) was skipped. The next merge of `stichting-crow/main` brings in the rewrite, so ask the user before merging it.
- Upstream's service-area colour fix (`5f4836b6`) assumes one operator. The fork's `DdServiceAreasOverlay.tsx` colours each area from its own data and keeps its own version. `src/helpers/service-areas/index.ts` keeps the fork's repeated `operators=` query parameters, built with upstream's `normalizeOperatorName`.
- `src/api/aggregatedStats.js` builds its filter parameters in upstream's `fetchAggregated`. Keep passing `organisationType` there: the fork's operator scope in `createFilterparameters` needs it.

## Contributing upstream

- Follow upstream's `CONTRIBUTING.md` (rewritten October 2026). Branch from upstream `develop` and open the PR against `develop`; only releases and hotfixes go to `main`. Fill in its PR template (`.github/pull_request_template.md`), including the Dutch release-note line, and run `npm run build` before opening the PR.
- Open the PR from a separate worktree based on upstream, never from this fork's `main`. Let the user create or approve the PR.
