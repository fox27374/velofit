# velofit

Bike fitting from your phone, in the browser. Two features:

- **Bike Fitting** — film yourself pedaling on a stationary trainer, and the
  app measures your joint angles, compares them against road or triathlon
  target ranges and says what to change first. Experimental.
- **BuyFit** — enter three body measurements and narrow down which frame to
  buy, before you own a bike to film.

Measurements and videos stay in the browser and are never sent anywhere. The app fetches geometry data from the bikedb REST API at runtime, so changes to the bike database are live without rebuilds.

> **Status: BuyFit works, Bike Fitting is experimental.** Both are live at
> [velofit.lnxnet.org](https://velofit.lnxnet.org/) (internal network only).
> The fitting flow has been run on sample clips in a desktop browser, not yet
> on a phone with a real ride. The earlier Flutter app is at the tag
> `flutter-final` (`git checkout flutter-final`).
>
> No measurement this project produces has ever been checked against a
> fitter's tools. Do not make changes to your bike based on its numbers alone.

## How the fitting flow works

There is nothing to calibrate and nothing to tap: angles need no scale.

1. **Video** — record one with the phone's camera app, or choose one.
2. **Search** — the browser steps through the first minute at ten frames a
   second and finds the body in each (MediaPipe pose, self-hosted). The ankle's
   loop gives the crank position; the longest stretch at 40-110 rpm in which
   every stroke is within ±20% of the median is used, at least five strokes.
3. **Measure** — for each stroke, the frames closest to 6, 12 and 3 o'clock are
   read. Every angle is the median across strokes.
4. **Result** — three stills with the skeleton drawn on, the angles against the
   road or triathlon ranges, and one thing to change first. Directions only,
   never millimetres. If the video cannot be measured, the app says what to fix
   and shows no numbers.

"About this run" at the bottom of a result shows how long it took and how many
seeks landed on the right frame.

## Filming

The in-app version is **How to Measure**; in short:

- Phone on a tripod, 3-4 m straight to the side, level with your hip.
- Whole body and both wheels in the picture, light on the side the camera sees.
- Either side may face the camera; the app works out which one it is.
- Pedal evenly for 30 seconds. Getting on and off does not matter.

## Building

Needs Node. Vite + TypeScript + Preact.

```sh
npm install
npm run dev                 # or: npm run build && npm run preview
```

`dev` and `build` first run `npm run assets`, which puts the MediaPipe WASM and
the pose model (9 MB, downloaded once, checksum verified) into
`public/mediapipe/`. That folder is not in git.

`@mediapipe/tasks-vision` is pinned to 0.10.35 on purpose: from 1.0 on it sends
usage metrics to Google. The Content-Security-Policy in `deploy/Caddyfile` blocks
every request to another origin as a second line of defence.

Testing locally: `npm run dev` (Vite dev server with `/api` proxy to bikedb). Testing on a phone over
USB: `adb reverse tcp:5173 tcp:5173` and open `http://localhost:5173`.

## Deployment

Five containers run rootless as the user `claude` on `ataltpr06.lnxnet.org`
(10.140.60.248, reachable on the LAN), from `~/velofit/compose.yaml`:

| Container | Image | Port | |
|---|---|---|---|
| velofit | `velofit` (Caddy) | 8081 | The app, also at https://velofit.lnxnet.org; proxies `/api/*` to `bikedb:8080` |
| bikedb | `bikedb-api` | 8080 | Read-only geometry API. Only service with `DATABASE_URL`. Its write listener `:8090` is never published |
| bikedb-scraper | `bikedb-scraper` | — | Scrape worker; health on `:8091`, unpublished |
| bikedb-web | `bikedb-web` | 8082 | bikedb admin GUI, basic auth |
| db | `postgres:16` | — | Volume `velofit_pgdata` |

The API keeps the service name `bikedb` because the Caddyfile baked into the
velofit image proxies to `bikedb:8080`. `~/velofit/.env` holds
`POSTGRES_PASSWORD`, `BIKEDB_INTERNAL_TOKEN`, `ADMIN_USER`,
`ADMIN_PASSWORD_HASH` (bcrypt, pasted verbatim) and the two image tags
`BIKEDB_TAG` and `VELOFIT_TAG`; compose refuses to start without them. The
user unit `velofit.service` runs `podman-compose up -d` at boot, and
`loginctl enable-linger claude` keeps it alive without a login.

**Updating.** From the agent box, with both repos checked out side by side
and committed:

```sh
deploy/deploy.sh
```

It builds `velofit` and the three `bikedb-*` images on the host through
`podhost` (the `ghcr.io/fox27374/*` packages are private and the host has no
registry login, so nothing is pushed), tags each with its repo's short HEAD
sha, copies `compose.yaml` and the unit, dumps the database to
`~/velofit/backups/`, writes the tags into `.env` and runs
`podman-compose up -d`. podman-compose 1.6 runs the stack as the pod
`pod_velofit` and may restart db with the app containers; the volume survives.
Afterwards it keeps the newest 3 image tags per repository (`KEEP`) and the
newest 20 dumps (`BACKUPS`) on the host.

**Rolling back.** To go back to image tags that are still on the host:

```sh
deploy/deploy.sh --tags <velofit-tag> <bikedb-tag>
```

It skips the build and the pruning, dumps the database and switches the tags.
Migrations are not undone, so pick a bikedb tag whose schema the database
still fits.

The old `recreate.sh`, which swapped containers one at a time to keep db
running under podman-compose 1.0.6, cannot attach containers to that pod and
took the stack down twice on 2026-09-29; it is gone.

## Accuracy, honestly

- Nothing has been validated against a fitter's measurements or a known bike
  geometry, and the fitting flow has not run on a phone with a real ride yet.
- The angles come from a pose model that estimates joint centres from a
  picture. Expect a few degrees of error, more with loose clothes, bad light or
  a camera that is not square to the bike.
- The target ranges are sourced, some of them thinly: the triathlon elbow range
  rests on one source, and no range exists for the triathlon hip angle, so it is
  shown and not scored. **Fitting Tables** in the app names the source of each;
  [`doc/fit-targets-research.md`](doc/fit-targets-research.md) has the details.
- Saddle height and knee-over-pedal are not measured; both need a scale.

**This is not medical advice and not a substitute for a professional bike fit.**
Bike fit interacts with injury; if something hurts, see a physio or a fitter.

## Docs

- [`PROGRESS.md`](PROGRESS.md) — current state, architecture decisions, fixed
  and open bugs.
- [`doc/web-redesign.md`](doc/web-redesign.md) — the agreed design of the web
  fitting flow.
- [`doc/buyfit-design.md`](doc/buyfit-design.md) — the agreed design of BuyFit,
  including where it deliberately overrules the evidence.
- [`doc/bike-type-profiles.md`](doc/bike-type-profiles.md) — designed but
  unimplemented road / mountain / triathlon profiles.
- [`doc/fit-targets-research.md`](doc/fit-targets-research.md) — sourced target
  ranges with citations.
- [`doc/frame-sizing-research.md`](doc/frame-sizing-research.md) — what the
  literature does and does not support about sizing a frame from body
  measurements. Short version: saddle height yes, reach no.

## License

[Apache License 2.0](LICENSE). Copyright 2026 Daniel Kofler.

Dependencies are separately licensed and permissive: Preact, Vite and Vitest
under MIT. The bundled typeface is Archivo (Omnibus-Type), under the SIL Open
Font License 1.1 — self-hosted in `public/fonts/` rather than linked from
Google Fonts, so that loading the app really does send nothing anywhere.
MediaPipe (`@mediapipe/tasks-vision` and the pose model) is Apache-2.0,
independent of this project's license, and served from this app as well.
