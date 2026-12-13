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
| Live data | Twelve Data, through an optional **localhost relay** that keeps the key server-side; a seeded `MockFeed` for offline, deterministic simulation |

## Features

- Candlesticks with volume, auto-scaled price axis, UTC time axis and a last-price line.
- Dense data is grouped so OHLC extremes are preserved; only the visible geometry is drawn.
- Pan (drag), cursor-anchored zoom (wheel/buttons), pinch zoom and touch pan.
- Crosshair inspection (OHLCV, provisional flag, "no candle in this interval").
- 1m / 5m / 15m / 1h timeframes aggregated from canonical 1m data, keeping the viewport anchor.
- Live updates: provisional candle revisions, bucket finalization, deduplication, out-of-order and late-tick handling, and authoritative history reconciliation.
- Reconnects with bounded backoff and jitter, plus backfill. Feed disconnection is reported separately from confirmed missing intervals.
- Historical viewport is preserved during live updates; "follow live" is opt-in.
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

## Run the demo

**Simulation** (offline and deterministic; this is what a public deployment serves):

```sh
npx vite --config vite.demo.config.ts      # dev server
# or: npm run build:demo && serve dist/demo with any static server
```

The **SIMULATED DATA** badge, the chaos-test buttons (Inject feed faults, Backfill gap, Correct candle) and the Integrity Lens let you reproduce duplicates, late ticks, disconnects, gap backfill and corrections.

**Local Live** (real Twelve Data; the key never reaches the browser):

```sh
cp .env.example .env.local        # fill in TWELVE_DATA_API_KEY, TWELVE_DATA_ALLOWED_SYMBOL=BTC/USD, credits/min
npm run build
PULSECHART_LOCAL_LIVE=1 npm run serve:local      # http://127.0.0.1:4174 (PULSECHART_PORT to change)
```

The relay binds to `127.0.0.1` only. It holds the single upstream WebSocket and the REST scheduler, and serves the built demo, `/api/history` and `/api/events` (SSE). `/api/diagnostics` reports resource counts only. Use credentials you are authorized to use; see [market-data permissions](docs/data-provider.md#phase-6-permission-and-deployment-status-2026-12-13).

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
| `pulsechart.min.js` | 46,592 B | 14,650 B |
| `pulsechart.js` (unminified) | 60,211 B | 16,601 B |

The project target is a minified bundle under 50,000 B.

## Architecture

```
src/core     pure TypeScript: types, validation, SeriesStore, ChartState, scales, aggregation, tick reconciliation,
             gaps, geometry, analytics, integrity. No DOM, no Canvas, no clock (time is injected).
src/browser  PulseChart: Canvas renderer (base + overlay), rAF scheduler, pointer/wheel/touch gestures, resize.
src/feed     FeedAdapter, MockFeed, LiveChartController, FeedSession (history/live race, backfill),
             LocalRelayFeed (SSE), Twelve Data adapter + shared WebSocket + REST scheduler (relay/server side).
server       localhost relay (Node http), keeps the credential out of the browser.
```

For the details and the Flutter portability notes, see [docs/architecture.md](docs/architecture.md). For decisions and rejected options, see [docs/decisions.md](docs/decisions.md).

## Tests and verification

`npm test` runs core math, aggregation and reconciliation, analytics and integrity, renderer, interactions, chart lifecycle (200 create/destroy cycles with resource accounting), and transport destroy races. The browser verification scripts live in `bench/`. They need `playwright-core` 1.57 and its Chromium, which are deliberately not project dependencies, so install them in a scratch directory and run the scripts from there with the repo served locally (`demo-verify.mjs`, `live-verify.mjs`, `memory-run.mjs`, `run.mjs`). Their recorded outputs are in `docs/evidence/`, and requirement traceability is in [docs/COMPLIANCE.md](docs/COMPLIANCE.md).

## Known limitations

See [docs/limitations.md](docs/limitations.md). In short:
- No real-user validation and no physical mobile device test.
- Twelve Data timestamps are minute-resolution, so repeated prices within a minute can't be told apart from duplicates.
- Public display of live Twelve Data is not authorized here, so the public demo is Simulation-only.
- No Flutter implementation exists; only the portable contracts do.

## Repository and demo

- Repository: https://github.com/aflahkmpython/PulseChart-TwelveData
- Clone: `git clone https://github.com/aflahkmpython/PulseChart-TwelveData.git && cd PulseChart-TwelveData && npm install`
- This public history is a sanitized copy of the private development repository: Local Live screenshots and logs showing Twelve Data prices were removed from every commit with `git filter-repo`. Their observations are summarized in [docs/data-provider.md](docs/data-provider.md).
- Public demo: **not deployed yet.** A `vercel.json` for the Simulation-only static build is included, and the build was verified locally under its Content-Security-Policy; see [docs/limitations.md](docs/limitations.md#deployment).

## Demo guide (5 minutes)

1. Open the demo. The **SIMULATED DATA** badge is shown, and history plus a 1 Hz feed are running.
2. Click **Integrity Lens**. The seeded missing minute shows as a red stripe, and coverage reads 99.72%.
3. Click **Select range** and drag across the stripe. The statistics show *incomplete*, 99% coverage and a warning.
4. Click **Backfill gap**. The stripe turns amber (backfilling), then green (filled), coverage reaches 100%, and the range becomes *complete*.
5. Click **Correct candle**. A ◆ marker appears, corrections go to 1, and the affected statistics change.
6. Click **Inject feed faults**. Duplicate/superseded and reconnect counts go up, and the chart neither flickers nor jumps.
7. Switch timeframes, zoom and pan. The UTC selection and its statistics stay unchanged.
8. Click **Download JSON** for the agent-readable snapshot (`schemaVersion: 1`, `simulated: true`).
9. Optional: with an authorized key, run Local Live (see above) to do the same on real BTC/USD.
