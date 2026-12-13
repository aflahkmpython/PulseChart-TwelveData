# PulseChart

A lean, framework-free financial candlestick charting library, written from scratch in strict TypeScript with native Canvas 2D. It has zero runtime dependencies and a portable math core that runs outside the browser. It adds two analysis features built on data quality: the **Data Integrity Lens** and **Smart Range Intelligence**.

> Status (2026-12-13): hackathon submission. Every number in this README links to a recorded measurement. Real-user validation and physical-device testing were **not performed**; see [Known limitations](docs/limitations.md).

## The problem

The [challenge](docs/CHALLENGE.md) asks for a charting library with no Chart.js, Lightweight Charts or uPlot. It has to load history, apply roughly 1 Hz live WebSocket events without flicker, leaks or layout jumps, and survive reconnects, duplicates, out-of-order updates and missing intervals. It needs a clear init, data, update, resize and destroy API that works in any web context, and a core that can be ported to Flutter. It must also include at least two useful capabilities that existing tools handle awkwardly.

## Technology

| Area | Choice |
|---|---|
| Language | Strict TypeScript (`strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) |
| Rendering | Native Canvas 2D: a base layer plus an overlay layer, high-DPI, drawn on demand |
| Runtime dependencies | **None** |
| Dev tooling | Vite (build), Vitest (unit/integration), Playwright-core (browser checks, run from a scratch directory, not a project dependency) |
| Live data | Twelve Data through the bundled **Node relay**: one web service that serves the app and keeps the key server-side. The seeded `MockFeed` remains a library export for tests; the app never shows simulated data |
| Hosting | One Render web service (`render.yaml`); no database, no separate static host |

## Features

- Candlesticks with volume, auto-scaled price axis, UTC time axis and a last-price line.
- Dense data is grouped so OHLC extremes are preserved; only the visible geometry is drawn.
- Pan (drag), cursor-anchored zoom (wheel/buttons), pinch zoom and touch pan.
- Crosshair inspection: dashed lines snapped to the hovered interval, price and time axis labels, and a floating tooltip (UTC time, symbol, timeframe, OHLC, close−open change and %, volume or N/A, provisional/final, correction flag) that flips at the edges. It works by mouse and touch and redraws only the overlay.
- Volume panel on the same time scale, with up/down bars at reduced opacity and a scale label. It can be toggled, and it shows an explicit unavailable state when the provider sends no volume (as for BTC/USD on Twelve Data).
- 1m / 5m / 15m / 1h timeframes aggregated from canonical 1m data, keeping the viewport anchor.
- Live updates: provisional candle revisions, bucket finalization, deduplication, out-of-order and late-tick handling, and authoritative history reconciliation.
- Reconnects with bounded backoff and jitter, plus backfill. Feed disconnection is reported separately from confirmed missing intervals.
- Historical viewport is preserved during live updates; "follow live" is opt-in.
- Opens on 1,500 one-minute candles with the latest 150 in view. Older pages load on demand as you pan towards the oldest candle (`LiveChartController.loadOlder`, `PulseChart.mergeHistory`), and coarse timeframes load enough 1m history for a full view.
- `destroy()` is idempotent and releases listeners, frames, observers and subscriptions. The live controller also aborts requests and closes its feed.

### The two innovations

1. **Data Integrity Lens.** Shows what the feed actually delivered: connection state, last event, coverage of expected intervals, and gaps marked missing, backfilling or filled. It also shows historical corrections (with before and after values), duplicate or superseded ticks, and reconnects. These appear as a compact panel and as an overlay on the plot (`setIntegrityVisible`).
2. **Smart Range Intelligence.** Select any UTC range by mouse, touch or API to get return, change, high/low, maximum drawdown, per-interval volatility and volume. Each statistic comes with the coverage behind it: available versus expected candles, missing intervals, provisional status and warnings. Values that can't be computed honestly are `null`, never estimated. `exportSnapshot()` produces versioned, JSON-safe output that a script or agent can use without scraping the UI.

Together they let a user see whether a number is trustworthy before acting on it, for example a "+1.0% return" computed over a range that has a hole in it. The rationale, competitor comparison and what we did *not* claim are in [docs/research.md](docs/research.md).

## Install and develop

```sh
npm ci
npm run typecheck      # strict TypeScript over src, demo, server, tests
npm test               # Vitest: unit, integration and lifecycle suites
npm run build          # library (+ .d.ts), demo, local relay server
npm run size           # byte sizes of dist/lib artifacts
npm run examples       # builds lib + TS example, serves repo at http://127.0.0.1:4180/examples/
```

Library artifacts (`npm run build:lib`):

| File | What it is |
|---|---|
| `dist/lib/pulsechart.js` | Readable ES module (unminified) |
| `dist/lib/pulsechart.min.js` | Minified ES module |
| `dist/lib/types/index.d.ts` | Public type declarations |

`package.json` `exports`: `"pulsechart"` maps to the readable ESM and `"pulsechart/min"` to the minified build; both share the same types.

## Run the app

The app is live-only: it connects to the relay on the same origin, loads history and streams ticks. If live data is not available it says so and shows no candles; it never substitutes simulated data.

**Local development** (loopback only; the key stays in the Node process):

```sh
cp .env.example .env.local      # TWELVE_DATA_API_KEY, TWELVE_DATA_ALLOWED_SYMBOL=BTC/USD, credits/min, PULSECHART_LIVE_ENABLED=1
npm ci
npm run build
npm start                       # http://127.0.0.1:4174  (PULSECHART_PORT to change)
```

Without `PORT` the relay binds `127.0.0.1`. During UI work you can run `npx vite --config vite.demo.config.ts` instead, but it has no relay, so the app shows "Relay unreachable".

**Relay endpoints** (same origin, `GET` only):

| Path | Purpose |
|---|---|
| `/` and `/assets/*` | Built app. Fingerprinted assets are cached as immutable, HTML is `no-cache`, and a CSP is sent with every response |
| `/healthz` | Health check: `{status, live}` with no data. Returns 503 while shutting down |
| `/api/config` | Whether live data is enabled, and the allowed symbols |
| `/api/history?symbol&timeframe=1m&from&to` | Up to 5,000 one-minute candles a request. Minute-aligned, cached for 15 s, coalesced, rate-limited per address and capped in concurrency |
| `/api/events?symbol` | Server-sent events (`tick`, `status`), capped globally and per address |
| `/api/diagnostics` | Resource counts only (streams, sockets, cache), no data |

## Deploy on Render

One **Web Service** serves the frontend, the API and the SSE stream. `render.yaml` is a ready Blueprint.

| Setting | Value |
|---|---|
| Runtime | Node 22 (`.node-version`, `engines`) |
| Build command | `npm ci --include=dev && npm run build` |
| Start command | `npm start` |
| Health check path | `/healthz` |

`--include=dev` matters: with `NODE_ENV=production`, `npm ci` would skip Vite and TypeScript and the build would fail. The server reads Render's `PORT` and binds `0.0.0.0`.

**Environment variables**

| Name | Required | Value |
|---|---|---|
| `TWELVE_DATA_API_KEY` | yes, **secret** | Enter it in the Render dashboard only, never in git |
| `TWELVE_DATA_ALLOWED_SYMBOL` | yes | `BTC/USD` (comma-separated allow-list, at most 5) |
| `TWELVE_DATA_REST_CREDITS_PER_MINUTE` | recommended | Your verified plan limit. The relay never exceeds 480 |
| `PULSECHART_LIVE_ENABLED` | yes | `1` |
| `PULSECHART_PUBLIC_LIVE_AUTHORIZED` | for live prices | `1` **only after written authorization to display Twelve Data prices publicly**. Without it, the deployed site shows "Live data unavailable" and serves no market data |
| `PULSECHART_TRUST_PROXY` | yes on Render | `1`, so per-client limits use `X-Forwarded-For` |
| `NODE_ENV` | yes | `production` |
| `PULSECHART_MAX_CLIENTS`, `PULSECHART_MAX_CLIENTS_PER_IP`, `PULSECHART_MAX_PENDING_HISTORY`, `PULSECHART_HISTORY_PER_IP_PER_MINUTE` | optional | Defaults: 100, 4, 8, 30 |

**Behaviour on Render**
- **Restarts:** on deploy or restart, SIGTERM closes the streams with a `reconnecting` status. Browsers reconnect and backfill the missed minutes.
- **Free instances:** they sleep when idle, which drops the upstream socket, so the Blueprint uses `starter`.

## Use the library

```ts
import { createChart, type Candle } from "pulsechart";

const chart = createChart(document.querySelector("#chart")!, { symbol: "BTC/USD", timeframe: "1m" });
chart.setHistory(candles);                       // Candle { t, o, h, l, c, v: number|null, rev, closed? }
chart.pushUpdate({ ...openCandle, c: 101, rev: 2 });
chart.setTimeframe("5m");
chart.setRangeSelection({ from, to });           // UTC ms, half-open [from, to)
const stats = chart.getRangeAnalytics();         // coverage-aware, null where unknowable
const health = chart.getDataHealth();
const off = chart.onIntegrityChange(h => render(h));
chart.destroy();                                 // idempotent
```

The full reference is in [docs/api.md](docs/api.md). Independent consumers that use only the built artifact:

- [examples/vanilla-js/](examples/vanilla-js/index.html): plain `<script type="module">`, no build step.
- [examples/typescript/](examples/typescript/main.ts): compiled against the emitted `.d.ts` under strict settings.
- [examples/embedded/](examples/embedded/index.html): the vanilla example inside a sandboxed iframe.

None of these need credentials, the relay or a framework.

## Benchmarks (actual, Apple M2, Chromium 143, chart 1200×700 CSS px)

Median / p95 in ms. The full tables, method and caveats are in [docs/benchmarks.md](docs/benchmarks.md).

| Workload | 1k | 10k | 50k candles |
|---|---|---|---|
| `setHistory` CPU (headless, DPR 1) | 1.5 / 3.1 | 2.9 / 6.4 | 12.8 / 25.8 |
| Live tick: open-candle revision | 0 / 0 | 0 / 0 | 0 / 0 |
| Live tick: new 1m bucket (once per minute) | 0.2 / 0.2 | 0.8 / 1.0 | 4.2 / 6.0 |
| Range analytics, 120-candle selection | 0.1 / 0.1 | 0 / 0.1 | 0 / 0.1 |
| Pan, whole dataset in view: render CPU per frame | 0.5 / 0.7 | 1.1 / 1.6 | 3.1 / 3.7 |
| Pan, presented frame interval (headed, DPR 1) | 16.7 / 17.6 | 16.7 / 17.6 | 16.7 / 17.6 |

"0" means below the 0.1 ms resolution of `performance.now()` on this page, which is not cross-origin isolated. Across every pan and zoom scenario we ran, no frame exceeded 25 ms. That is a 60 Hz display on one machine, not a universal FPS claim.

Bundle sizes:

| Bundle | Raw | gzip-9 |
|---|---|---|
| `pulsechart.min.js` | 50,872 B | 16,159 B |
| `pulsechart.js` (unminified) | 67,080 B | 18,817 B |

The project target is a minified bundle under 50,000 B. It is currently **missed by about 0.9 KB** after the crosshair tooltip and volume panel; see [limitations](docs/limitations.md#volume-and-bundle-size).

## Architecture

```
src/core     pure TypeScript: types, validation, SeriesStore, ChartState, scales, aggregation, tick reconciliation,
             gaps, geometry, analytics, integrity. No DOM, no Canvas, no clock (time is injected).
src/browser  PulseChart: Canvas renderer (base + overlay), rAF scheduler, pointer/wheel/touch gestures, resize.
src/feed     FeedAdapter, MockFeed, LiveChartController, FeedSession (history/live race, backfill),
             LocalRelayFeed (SSE), Twelve Data adapter + shared WebSocket + REST scheduler (relay/server side).
server       single-service relay (Node http): serves dist/demo, /api/history (cached, paced), /api/events (SSE),
             /healthz; config.ts holds the pure, tested limits, cache and live-data authorization gate.
```

For the details and the Flutter portability notes, see [docs/architecture.md](docs/architecture.md). For decisions and rejected options, see [docs/decisions.md](docs/decisions.md).

## Tests and verification

`npm test` runs core math, aggregation and reconciliation, analytics and integrity, renderer, interactions, chart lifecycle (200 create/destroy cycles with resource accounting), and transport destroy races. The browser verification scripts live in `bench/`. They need `playwright-core` 1.57 and its Chromium, which are deliberately not project dependencies, so install them in a scratch directory and run the scripts from there (`live-verify.mjs` starts the built relay itself; `memory-run.mjs`, `run.mjs`). Their recorded outputs are in `docs/evidence/`, and requirement traceability is in [docs/COMPLIANCE.md](docs/COMPLIANCE.md).

## Known limitations

See [docs/limitations.md](docs/limitations.md). In short:
- No real-user validation and no physical mobile device test.
- Twelve Data timestamps are minute-resolution, so repeated prices within a minute can't be told apart from duplicates.
- Public display of live Twelve Data is not authorized here, so a public deployment shows \"Live data unavailable\" until `PULSECHART_PUBLIC_LIVE_AUTHORIZED=1` is set by someone holding that authorization.
- No Flutter implementation exists; only the portable contracts do.

## Repository and demo

- Repository: https://github.com/aflahkmpython/PulseChart-TwelveData
- Clone: `git clone https://github.com/aflahkmpython/PulseChart-TwelveData.git && cd PulseChart-TwelveData && npm install`
- This public history is a sanitized copy of the private development repository: Local Live screenshots and logs showing Twelve Data prices were removed from every commit with `git filter-repo`. Their observations are summarized in [docs/data-provider.md](docs/data-provider.md).
- Deployment: **not deployed yet.** A Render Blueprint (`render.yaml`) is included; see [Deploy on Render](#deploy-on-render).

## The app (terminal UI)

`demo/` is a full-viewport terminal built with vanilla TypeScript and CSS, separate from the library. It has a compact toolbar, the Canvas chart with an OHLC strip, a right-hand **Market Inspector**, and a status bar.

- **Toolbar:** the symbol from the relay's allow-list and the latest price, with its change against the previous candle's close (omitted if that interval is missing). Also timeframes, zoom, reset, Go Live, the crosshair indicator, range selection, the Integrity overlay, connection status, the light/dark theme and the inspector toggle.
- **Inspector tabs:**
  - Overview: market, price, timeframe, connection, latest event, last update and candle counts.
  - Integrity: the Data Integrity Lens and an overlay switch.
  - Range: Smart Range Intelligence with start, end, duration and warnings.
  - Agent Data: a live preview of the versioned JSON with Copy and Download. It's a browser-side export; there is no hosted API.
- **Status bar:** engine (Canvas2D), provider (Twelve Data), transport (SSE), connection, last update, candles loaded, history depth and viewport. No FPS or memory figures are shown, because none are measured in the app.
- **Themes:** light by default, dark optional, saved in `localStorage`. All colours are CSS custom properties, and the canvas palette is read from them through `setColors`.
- **Responsive layout:**
  - Desktop: an inspector sidebar of 300–340 px.
  - Up to 1024 px: the inspector overlays the chart when opened.
  - Up to 640 px: it becomes a bottom sheet and the toolbar scrolls horizontally.
  - Touch pan, pinch and range selection keep working at every size.

## Demo guide (5 minutes)

1. Open the app. The toolbar badge reads **LIVE**, the toolbar shows BTC/USD and its latest price, and the status bar shows the last update time and its age. 1,500 one-minute candles are loaded, with the latest 150 in view.
2. Drag the chart to the right, towards older data. Near the oldest candle another page loads, and the history line under the chart shows the new count and start time. Live ticks keep arriving while you look at the past.
3. Switch to **1h**. The app loads enough 1m history for a full hourly view and fits the view to the data, so there is no empty space. **Go Live** returns to the latest candle.
4. Click **Integrity** in the toolbar, or the overlay switch in the inspector's Integrity tab. Coverage, missing or backfilled minutes, corrections, duplicates and reconnects come from the real feed.
5. Click **Range** and drag, then open the inspector's **Range** tab. You get return, drawdown, volatility and coverage, with warnings such as "volume unavailable".
6. In the **Agent Data** tab, review the preview and click **Download JSON** for the agent-readable snapshot (`schemaVersion: 1`, `simulated: false`).
7. Toggle the theme (moon/sun). Data, view, selection and timeframe stay put.
8. Stop and restart the server. The badge shows **RECONNECTING**, the candles stay on screen, the missed minutes backfill and reconnects reads 1.
