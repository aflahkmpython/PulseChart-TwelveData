# Benchmarks — Phase 6 (2026-12-13)

All numbers here are actual measurements from the runs listed. Raw JSON is in `docs/evidence/benchmarks/`. The tables at the end are generated from that JSON by `scripts/bench-tables.mjs`, so they are never hand-copied.

## Environment

| Item | Value |
|---|---|
| Machine | Apple M2, 8 cores, 8 GB RAM, macOS 27.0 (26A428), **on battery power**, built-in 2560×1664 Retina display (60 Hz) |
| Browser | Chromium 143.0.7499.4 (Playwright build 1200), driven by playwright-core 1.57.0. Headless runs plus one headed run (visible window) for real display presentation |
| Node | v24.14.1 |
| Viewport | Page 1300×800 CSS px, chart 1200×700 CSS px, DPR 1 and 2 (`deviceScaleFactor`) |
| Build | `npm run build:lib`; pages import `dist/lib/pulsechart.min.js` only (no source imports) |
| Dataset | Seeded 1m OHLCV (`bench/common.js`, seed 42, LCG): 1,000 / 10,000 / 50,000 candles, no gaps, last candle open. The same generator feeds every library |
| Timer | `performance.now()`; the page is not cross-origin isolated, so resolution is coarsened to about 0.1 ms ("0" means < 0.1 ms) |

## Method

- **CPU timings:** 5 warm-ups, then 20 measured calls (200–500 for cheap per-tick operations). Reported as median / p95, with min/max in the JSON. These are synchronous main-thread durations.
- **Render CPU:** `requestAnimationFrame` is wrapped *before* the library loads, so every library-owned rAF callback is timed (`renderCpu`). The benchmark's own driver uses the unwrapped rAF, so its work is not counted. uPlot draws in a microtask, so its cost appears as `stepCpu`, which includes microtasks queued by the step.
- **Frame timing:** a driver performs one interaction step per displayed frame for 120 frames (60 frames for the whole-dataset pan) and records rAF timestamps. The *presented frame interval* is the gap between consecutive frames, and `slow` counts frames over 25 ms. CPU time and presented frame time are reported separately.
- **Scenarios:**
  - Default view: about 120 candles.
  - Pan: the window shifts by 2 candles per frame.
  - Zoom: alternating in and out.
  - Whole dataset: all N candles in view, which PulseChart groups to about 1,112 display candles while preserving OHLC extremes.
- **Commands:** `node bench/run.mjs http://127.0.0.1:4180/bench/ out.json [headed]` with the repo served by `scripts/static-server.mjs`. Competitors: see `research/competitors/README.md`. Memory: `bench/memory-run.mjs`.

## Results summary (PulseChart, final build, headless, DPR 1)

| Workload (median / p95 ms) | 1,000 | 10,000 | 50,000 |
|---|---|---|---|
| Create + `setHistory` CPU | 1.5 / 3.1 | 2.9 / 6.4 | 12.8 / 25.8 |
| Create → first rendered frame | 16.7 / 17.5 | 16.6 / 16.7 | 16.6 / 28.1 |
| Visible-range query (120 candles) | 0 / 0.1 | 0 / 0 | 0 / 0 |
| Tick aggregation (core) | 0 / 0.1 | 0.1 / 0.2 | 0 / 0.1 |
| `pushUpdate`: open-candle revision | 0 / 0 | 0 / 0 | 0 / 0 |
| `pushUpdate`: new 1m bucket (1× per minute) | 0.2 / 0.2 | 0.8 / 1.0 | 4.2 / 6.0 |
| Historical correction (`reconcileHistory`, 1 candle) | 0.2 / 0.3 | 0.9 / 1.0 | 4.2 / 7.8 |
| Aggregate 1m → 1h (core) | 0.1 / 0.2 | 0.5 / 0.6 | 2.5 / 2.6 |
| `setTimeframe` | 0.1 / 0.3 | 1.1 / 1.6 | 3.8 / 7.9 |
| Range analytics, 120-candle selection | 0.1 / 0.1 | 0 / 0.1 | 0 / 0.1 |
| Range analytics, whole dataset | 0.1 / 0.5 | 0.6 / 0.7 | 3.2 / 3.5 |
| Base render, default view | 0.2 / 0.3 | 0.3 / 0.4 | 0.1 / 0.2 |
| Overlay render (lens + selection) | 0 / 0.1 | 0 / 0.1 | 0 / 0.2 |
| Pan, whole dataset: render CPU / frame | 0.5 / 0.7 | 1.1 / 1.6 | 3.1 / 3.7 |
| Pan / zoom presented frame interval | 16.7 / ≤17.2 | 16.7 / ≤17.5 | 16.7 / ≤17.5 |

Headed (real display), DPR 1: every pan, zoom and whole-dataset pan scenario held a **16.7 ms median, 17.6 ms p95 frame interval with 0 frames over 25 ms** at all three sizes. On this machine and display, the measured interaction stayed at the display's 60 Hz cadence. That is not a claim about slower devices.

### Performance defects found and fixed in Phase 6

| Defect | Before | After |
|---|---|---|
| Every live tick re-ran the integrity scan over the whole history | `pushUpdate` 16.9 / 30.5 ms at 50k (headless, DPR 1) | Open-candle revisions skip it: 0 / 0 ms. New buckets still scan |
| `analyzeRange` copied, always sorted, used a Map and spread 50k values into `Math.max` | 13.4 ms at 50k (Node) | 4.2 ms (linear passes, single-pass Welford variance) |
| Integrity refresh at 50k | 16.9 ms (Node) | 5.0 ms |
| `TickAggregator.reconcile` evicted one bucket at a time with `Math.min(...keys)` | 23.5 s to reconcile 50k history into a 5k cap (Node) | < 1 s, asserted by a test (sorted bulk eviction) |
| Raw tick events kept for 5,000 buckets (about 83 h) | Heap +10 MB per 36k ticks, still rising at 30 simulated hours | Plateau at 18.6 MB (240-bucket event window) |

## Comparison with competitors (research harness, headless, DPR 1)

Competitor packages were installed and run only in a scratch directory (`research/competitors/README.md`); nothing ships with PulseChart. Same machine, data generator, warm-ups, frame loop and chart size. Licenses: Lightweight Charts Apache-2.0, uPlot MIT.

| Workload (median / p95 ms) | PulseChart | Lightweight Charts 5.4.0 (candles + volume) | uPlot 1.6.32 (**line of closes only**) |
|---|---|---|---|
| Init CPU, 50k | 12.8 / 25.8 | 24.1 / 46.3 | not comparable: draw deferred to a microtask outside the timer |
| Init → first frame, 50k | 16.6 / 28.1 | 58.4 / 85.2 | 16.6 / 16.8 |
| Live revision of the last bar, 50k | 0 / 0 | 0.3 / 0.4 | `setData` of the full arrays; deferred draw not captured |
| New bar, 50k | 4.2 / 6.0 (includes the integrity refresh) | 0.7 / 0.7 | — |
| Correct an old bar, 50k | 4.2 / 7.8 (records provenance + integrity) | 0.3 / 0.4 (`update(bar, true)`) | — |
| Timeframe switch 1m → 1h, 50k | 3.8 / 7.9 (built in, cycling 5m/1h/15m/1m) | 4.3 / 4.8 `setData` + 0.4 / 0.6 aggregation written by the integrator | not provided |
| Pan 120-candle window: CPU / frame, 50k | 0.2 / 0.4 | 0.7 / 1.2 | 0.3 / 0.5 |
| Zoom: CPU / frame, 50k | 0.4 / 0.8 | 1.2 / 1.9 (1 slow frame) | 0.4 / 0.8 (1 slow frame) |
| Pan, whole dataset: CPU / frame (median), 1k / 10k / 50k | 0.5 / 1.1 / 3.1 | 0.9 / 1.4 / 1.5 | 0.5 / 0.9 / 1.6 |
| Presented frame interval (all pan/zoom runs) | 16.7 median | 16.7 median | 16.7 median |
| Minified bundle | 46,592 B (14,650 B gzip-9) | 199,886 B standalone (62,943 B gzip-9) | 51,081 B iife (22,080 B gzip-9) |
| Range statistics with coverage, integrity overlay, JSON export | built in | not built in (integrator code) | not built in |

What the comparison shows, and doesn't:
- **Faster in PulseChart, here:** history initialization and time to first frame at 50k, and per-frame CPU for windowed pan and zoom.
- **Faster in Lightweight Charts:**
  - New-bar and historical-correction updates, because PulseChart deliberately recomputes coverage and gap state on those events.
  - Rendering with the whole dataset in view at 50k (1.5 vs 3.1 ms CPU per frame).
- **All three libraries** held a 16.7 ms frame cadence here, so none of these CPU differences turned into dropped frames on this machine.
- **Bundle size** reflects different feature scope: Lightweight Charts ships many more series types and options. Sizes are not quality rankings.
- uPlot is a line plotter without a packaged OHLC series. Its numbers measure a cheaper workload and are shown only for context.
- No performance superiority is claimed beyond these specific measurements.

## Memory (automated, CDP; not a manual DevTools observation)

JS heap was read with `Runtime.getHeapUsage` after three forced garbage collections (`HeapProfiler.collectGarbage`). The sequence:
1. Baseline: 1.62 MB.
2. Live controller with 50k-candle history: 14.16 MB.
3. Streaming 36k, 72k and 108k simulated 1 Hz ticks, with periodic duplicates and reconnects: **18.64, 18.56 and 18.55 MB** (plateau). Integrity events stayed capped at 256 and candles at 50k.
4. Teardown: 1.97 MB.
5. After 50 and then 100 more create, load and destroy cycles: 2.06 MB both times, with DOM nodes back to 15 and listeners back to 26 (the page's own).

This shows bounded retention and release on destroy *for these scenarios*. It is not proof that the system is leak-free in general. No manual Chrome DevTools heap snapshots were taken.

## Limitations of these measurements

- One machine, running on battery, with one browser engine. Headless frame pacing is Chromium's internal 60 Hz clock; only the headed run reflects real display presentation.
- No mobile or low-end hardware was measured.
- Input-to-frame latency for real pointer events was not measured separately. Interaction steps were driven by API calls (`setViewport`, `zoomIn` and `zoomOut`), which use the same render path as gestures.
- The competitor harness covers Lightweight Charts and uPlot only. Highcharts Stock, amCharts, ECharts, D3 and TradingView Advanced Charts remain documentation-level comparisons (`docs/research.md`).

## Full tables

### PulseChart (headless)

Chromium 143.0.7499.4, headless. Cells: median / p95 ms. Frame rows: presented frame interval median / p95, CPU per frame, slow = frames > 25 ms.

**DPR 1**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initSetHistoryCpu | 1.5 / 3.1 | 2.9 / 6.4 | 12.8 / 25.8 |
| initToFirstFrame | 16.7 / 17.5 | 16.6 / 16.7 | 16.6 / 28.1 |
| visibleQuery120 | 0 / 0.1 | 0 / 0 | 0 / 0 |
| tickAggregate | 0 / 0.1 | 0.1 / 0.2 | 0 / 0.1 |
| chartPushUpdate_openCandleRevision | 0 / 0 | 0 / 0 | 0 / 0 |
| chartPushUpdate_newBucket | 0.2 / 0.2 | 0.8 / 1 | 4.2 / 6 |
| correction | 0.2 / 0.3 | 0.9 / 1 | 4.2 / 7.8 |
| aggregate1mTo1h | 0.1 / 0.2 | 0.5 / 0.6 | 2.5 / 2.6 |
| aggregate1mTo5m | 0.1 / 0.3 | 0.7 / 0.8 | 3.8 / 4.3 |
| setTimeframe | 0.1 / 0.3 | 1.1 / 1.6 | 3.8 / 7.9 |
| rangeAnalytics120 | 0.1 / 0.1 | 0 / 0.1 | 0 / 0.1 |
| rangeAnalyticsAll | 0.1 / 0.5 | 0.6 / 0.7 | 3.2 / 3.5 |
| baseRender_defaultView | 0.2 / 0.3 | 0.3 / 0.4 | 0.1 / 0.2 |
| overlayRender | 0 / 0.1 | 0 / 0.1 | 0 / 0.2 |
| panFrames_120candles | 16.7 / 17 ms; CPU 0.3 / 0.4; slow 0 | 16.7 / 17.2 ms; CPU 0.2 / 0.3; slow 0 | 16.7 / 17.5 ms; CPU 0.2 / 0.4; slow 0 |
| zoomFrames | 16.7 / 17.1 ms; CPU 0.4 / 0.9; slow 0 | 16.7 / 16.8 ms; CPU 0.3 / 0.8; slow 0 | 16.7 / 17.3 ms; CPU 0.4 / 0.8; slow 0 |
| baseRender_fullDataset | 0.8 / 0.9 | 1 / 1.1 | 3.1 / 4.3 |
| panFrames_fullDataset | 16.7 / 17.2 ms; CPU 0.5 / 0.7; slow 0 | 16.7 / 17.5 ms; CPU 1.1 / 1.6; slow 0 | 16.7 / 16.7 ms; CPU 3.1 / 3.7; slow 0 |
| visibleAtFullView | {"visibleCandles":1000,"displayCandles":1000,"unknownVolume":0} | {"visibleCandles":10000,"displayCandles":1112,"unknownVolume":0} | {"visibleCandles":50000,"displayCandles":1112,"unknownVolume":0} |

**DPR 2**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initSetHistoryCpu | 2.9 / 3.6 | 4.7 / 9.4 | 12.6 / 22 |
| initToFirstFrame | 16.6 / 17.1 | 16.6 / 17.6 | 17.1 / 28.8 |
| visibleQuery120 | 0 / 0 | 0 / 0 | 0 / 0 |
| tickAggregate | 0 / 0.1 | 0 / 0.3 | 0 / 0.1 |
| chartPushUpdate_openCandleRevision | 0 / 0 | 0 / 0 | 0 / 0 |
| chartPushUpdate_newBucket | 0.1 / 0.2 | 0.9 / 0.9 | 4.2 / 5.9 |
| correction | 0.1 / 0.2 | 0.9 / 1.2 | 4.1 / 6 |
| aggregate1mTo1h | 0.1 / 0.2 | 0.5 / 0.6 | 2.5 / 2.6 |
| aggregate1mTo5m | 0.1 / 0.2 | 0.7 / 0.8 | 3.7 / 3.9 |
| setTimeframe | 0.1 / 0.2 | 1.2 / 1.7 | 4.2 / 11.8 |
| rangeAnalytics120 | 0 / 0.1 | 0 / 0.1 | 0 / 0.1 |
| rangeAnalyticsAll | 0.1 / 0.4 | 0.6 / 0.7 | 3.2 / 3.3 |
| baseRender_defaultView | 0.1 / 0.2 | 0.1 / 0.2 | 0.1 / 0.2 |
| overlayRender | 0 / 0.1 | 0 / 0.1 | 0 / 0.1 |
| panFrames_120candles | 16.7 / 17 ms; CPU 0.1 / 0.2; slow 0 | 16.7 / 17.6 ms; CPU 0.2 / 0.3; slow 0 | 16.7 / 17.3 ms; CPU 0.1 / 0.2; slow 0 |
| zoomFrames | 16.7 / 16.8 ms; CPU 0.3 / 0.5; slow 0 | 16.7 / 17.3 ms; CPU 0.3 / 0.5; slow 0 | 16.7 / 17.3 ms; CPU 0.2 / 0.4; slow 0 |
| baseRender_fullDataset | 0.5 / 0.6 | 0.7 / 0.8 | 2.4 / 2.7 |
| panFrames_fullDataset | 16.7 / 17.3 ms; CPU 0.4 / 0.5; slow 0 | 16.7 / 16.8 ms; CPU 0.7 / 0.9; slow 0 | 16.7 / 17.3 ms; CPU 2.2 / 2.5; slow 0 |
| visibleAtFullView | {"visibleCandles":1000,"displayCandles":1000,"unknownVolume":0} | {"visibleCandles":10000,"displayCandles":1112,"unknownVolume":0} | {"visibleCandles":50000,"displayCandles":1112,"unknownVolume":0} |

### PulseChart (headed, real display presentation)

Chromium 143.0.7499.4, headed (visible window). Cells: median / p95 ms. Frame rows: presented frame interval median / p95, CPU per frame, slow = frames > 25 ms.

**DPR 1**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initSetHistoryCpu | 0.7 / 3.3 | 3 / 5.6 | 9.2 / 25.5 |
| initToFirstFrame | 16.6 / 17.3 | 16.7 / 17.4 | 16.5 / 26.7 |
| visibleQuery120 | 0 / 0 | 0 / 0 | 0 / 0.1 |
| tickAggregate | 0 / 0.1 | 0.1 / 0.2 | 0 / 0.1 |
| chartPushUpdate_openCandleRevision | 0 / 0 | 0 / 0 | 0 / 0 |
| chartPushUpdate_newBucket | 0.1 / 0.2 | 0.9 / 1 | 4.3 / 6.2 |
| correction | 0.1 / 0.2 | 0.8 / 0.9 | 4.2 / 6.4 |
| aggregate1mTo1h | 0.1 / 0.2 | 0.5 / 0.6 | 2.5 / 2.7 |
| aggregate1mTo5m | 0.1 / 0.2 | 0.7 / 0.8 | 3.6 / 4.2 |
| setTimeframe | 0.1 / 0.3 | 1.1 / 1.7 | 3.9 / 8.2 |
| rangeAnalytics120 | 0 / 0.2 | 0 / 0.1 | 0 / 0.1 |
| rangeAnalyticsAll | 0.4 / 0.5 | 0.6 / 0.7 | 3.2 / 3.3 |
| baseRender_defaultView | 0.2 / 0.5 | 0.4 / 0.7 | 0.3 / 0.6 |
| overlayRender | 0 / 0.2 | 0.1 / 0.1 | 0.1 / 0.2 |
| panFrames_120candles | 16.7 / 17.6 ms; CPU 0.5 / 1; slow 0 | 16.7 / 17.6 ms; CPU 0.6 / 0.9 + step 0.1; slow 0 | 16.7 / 17.6 ms; CPU 0.5 / 0.8; slow 0 |
| zoomFrames | 16.7 / 17.6 ms; CPU 0.8 / 1.7; slow 0 | 16.7 / 17.6 ms; CPU 1.1 / 1.8; slow 0 | 16.7 / 17.6 ms; CPU 0.6 / 1.3; slow 0 |
| baseRender_fullDataset | 1.3 / 1.5 | 1.6 / 1.9 | 3.5 / 3.9 |
| panFrames_fullDataset | 16.7 / 17.6 ms; CPU 0.9 / 1.2; slow 0 | 16.7 / 17.6 ms; CPU 1.8 / 2; slow 0 | 16.7 / 17.6 ms; CPU 3.8 / 4.6; slow 0 |
| visibleAtFullView | {"visibleCandles":1000,"displayCandles":1000,"unknownVolume":0} | {"visibleCandles":10000,"displayCandles":1112,"unknownVolume":0} | {"visibleCandles":50000,"displayCandles":1112,"unknownVolume":0} |

**DPR 2**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initSetHistoryCpu | 1.1 / 1.6 | 4.9 / 5.9 | 19.4 / 22.9 |
| initToFirstFrame | 16.7 / 16.8 | 16.6 / 17.5 | 20.2 / 24.1 |
| visibleQuery120 | 0 / 0 | 0 / 0 | 0 / 0 |
| tickAggregate | 0 / 0.1 | 0.1 / 0.2 | 0 / 0.1 |
| chartPushUpdate_openCandleRevision | 0 / 0 | 0 / 0 | 0 / 0 |
| chartPushUpdate_newBucket | 0.1 / 0.2 | 0.8 / 1 | 4.9 / 8.5 |
| correction | 0.2 / 0.2 | 0.8 / 1 | 4.9 / 8.5 |
| aggregate1mTo1h | 0.1 / 0.2 | 0.5 / 0.6 | 3 / 3.6 |
| aggregate1mTo5m | 0.1 / 0.2 | 0.7 / 0.8 | 5 / 8.6 |
| setTimeframe | 0.1 / 0.2 | 1.1 / 1.7 | 5.1 / 15.3 |
| rangeAnalytics120 | 0 / 0.2 | 0 / 0 | 0 / 0.2 |
| rangeAnalyticsAll | 0.1 / 0.4 | 0.6 / 0.7 | 3.7 / 5.3 |
| baseRender_defaultView | 0.5 / 0.8 | 0.2 / 0.4 | 0.2 / 0.6 |
| overlayRender | 0.1 / 0.2 | 0 / 0.1 | 0 / 0.1 |
| panFrames_120candles | 16.7 / 17.6 ms; CPU 0.7 / 1; slow 0 | 16.7 / 17.7 ms; CPU 0.3 / 0.9; slow 0 | 16.7 / 17.1 ms; CPU 0.2 / 0.5; slow 0 |
| zoomFrames | 16.7 / 17.6 ms; CPU 0.9 / 1.7; slow 0 | 16.7 / 17.6 ms; CPU 0.5 / 1.5; slow 0 | 16.7 / 17.6 ms; CPU 0.6 / 1.3; slow 0 |
| baseRender_fullDataset | 1.1 / 1.4 | 1.1 / 1.5 | 3.8 / 4.5 |
| panFrames_fullDataset | 16.7 / 17.6 ms; CPU 1.1 / 1.3; slow 0 | 16.7 / 17.6 ms; CPU 1.9 / 2.5; slow 0 | 16.7 / 17.3 ms; CPU 3.6 / 4.4; slow 0 |
| visibleAtFullView | {"visibleCandles":1000,"displayCandles":1000,"unknownVolume":0} | {"visibleCandles":10000,"displayCandles":1112,"unknownVolume":0} | {"visibleCandles":50000,"displayCandles":1112,"unknownVolume":0} |

### Lightweight Charts 5.4.0 (research harness, headless)

Chromium 143.0.7499.4, headless. Cells: median / p95 ms. Frame rows: presented frame interval median / p95, CPU per frame, slow = frames > 25 ms.

**DPR 1**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initSetDataCpu | 1 / 2.1 | 4.2 / 6.8 | 24.1 / 46.3 |
| initToFirstFrame | 16.6 / 16.8 | 15.8 / 19.9 | 58.4 / 85.2 |
| liveUpdate_openCandleRevision | 0 / 0.1 | 0.1 / 0.2 | 0.3 / 0.4 |
| liveUpdate_newBucket | 0 / 0.1 | 0.1 / 0.2 | 0.7 / 0.7 |
| correction_historicalUpdate | 0 / 0.1 | 0.1 / 0.1 | 0.3 / 0.4 |
| timeframeSwitch_setData1h_excludingAggregation | 0.2 / 0.3 | 0.8 / 0.9 | 4.3 / 4.8 |
| integratorAggregate1mTo1h | 0 / 0.1 | 0.1 / 0.2 | 0.4 / 0.6 |
| panFrames_120candles | 16.7 / 17.6 ms; CPU 0.5 / 0.8; slow 0 | 16.7 / 17.6 ms; CPU 0.6 / 0.9; slow 0 | 16.7 / 17.3 ms; CPU 0.7 / 1.2; slow 0 |
| zoomFrames | 16.7 / 17.6 ms; CPU 0.8 / 1.5; slow 0 | 16.7 / 17.5 ms; CPU 0.8 / 1.3; slow 0 | 16.7 / 17.2 ms; CPU 1.2 / 1.9; slow 1 |
| panFrames_fullDataset | 16.7 / 17.6 ms; CPU 0.9 / 1.2; slow 0 | 16.7 / 17.6 ms; CPU 1.4 / 1.8; slow 0 | 16.7 / 17.4 ms; CPU 1.5 / 2.1; slow 0 |

**DPR 2**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initSetDataCpu | 0.8 / 1.1 | 4.4 / 7 | 26.2 / 38.5 |
| initToFirstFrame | 16.4 / 17.1 | 16.1 / 18.9 | 64.5 / 115.5 |
| liveUpdate_openCandleRevision | 0 / 0.1 | 0.1 / 0.2 | 0.4 / 0.4 |
| liveUpdate_newBucket | 0 / 0.1 | 0.1 / 0.2 | 0.7 / 0.7 |
| correction_historicalUpdate | 0 / 0.1 | 0 / 0.2 | 0.3 / 0.4 |
| timeframeSwitch_setData1h_excludingAggregation | 0.1 / 0.3 | 0.9 / 1 | 4.4 / 5.4 |
| integratorAggregate1mTo1h | 0 / 0.1 | 0.1 / 0.1 | 0.4 / 0.6 |
| panFrames_120candles | 16.7 / 17.5 ms; CPU 0.7 / 1.1; slow 0 | 16.7 / 16.8 ms; CPU 0.6 / 0.8; slow 0 | 16.7 / 17.1 ms; CPU 0.6 / 1; slow 0 |
| zoomFrames | 16.7 / 17 ms; CPU 0.9 / 1.7; slow 0 | 16.7 / 17.4 ms; CPU 0.9 / 1.4; slow 0 | 16.7 / 17.2 ms; CPU 1.2 / 1.8; slow 0 |
| panFrames_fullDataset | 16.7 / 16.9 ms; CPU 1 / 1.3; slow 0 | 16.7 / 16.8 ms; CPU 1.4 / 2.3; slow 0 | 16.7 / 17.2 ms; CPU 1.6 / 2; slow 0 |

### uPlot 1.6.32 — line of closes, NOT an OHLC-equivalent workload (headless)

Chromium 143.0.7499.4, headless. Cells: median / p95 ms. Frame rows: presented frame interval median / p95, CPU per frame, slow = frames > 25 ms.

**DPR 1**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initCpu_lineOfCloses | 0.2 / 0.2 | 0.2 / 0.3 | 0.2 / 0.3 |
| initToFirstFrame | 16.6 / 16.8 | 16.6 / 16.7 | 16.6 / 16.8 |
| liveUpdate_openCandleRevision_setData | 0 / 0 | 0 / 0 | 0 / 0 |
| liveUpdate_newBucket_setData | 0 / 0 | 0.1 / 0.4 | 0.1 / 0.3 |
| correction_setData | 0 / 0 | 0 / 0 | 0 / 0 |
| panFrames_120candles | 16.7 / 17.2 ms; CPU 0.3 / 0.5; slow 0 | 16.7 / 16.8 ms; CPU 0.2 / 0.5; slow 0 | 16.7 / 16.9 ms; CPU 0.3 / 0.5; slow 0 |
| zoomFrames | 16.7 / 16.8 ms; CPU 0.4 / 0.6; slow 0 | 16.7 / 17.2 ms; CPU 0.4 / 0.7; slow 0 | 16.7 / 17.1 ms; CPU 0.4 / 0.8; slow 1 |
| panFrames_fullDataset | 16.7 / 17.5 ms; CPU 0.5 / 0.7; slow 0 | 16.7 / 17.7 ms; CPU 0.9 / 1.8; slow 0 | 16.7 / 16.7 ms; CPU 1.6 / 3; slow 0 |

**DPR 2**, page viewport 1300×800, chart 1200×700 CSS px

| Measure | 1,000 candles | 10,000 candles | 50,000 candles |
|---|---|---|---|
| initCpu_lineOfCloses | 0.2 / 0.3 | 0.2 / 0.3 | 0.2 / 0.3 |
| initToFirstFrame | 16.6 / 16.9 | 16.6 / 17.5 | 16.6 / 16.8 |
| liveUpdate_openCandleRevision_setData | 0 / 0 | 0 / 0 | 0 / 0 |
| liveUpdate_newBucket_setData | 0 / 0 | 0 / 0.1 | 0.1 / 0.2 |
| correction_setData | 0 / 0 | 0 / 0 | 0 / 0 |
| panFrames_120candles | 16.7 / 16.8 ms; CPU 0.1 / 0.2; slow 0 | 16.7 / 16.9 ms; CPU 0.1 / 0.2; slow 0 | 16.7 / 16.9 ms; CPU 0.1 / 0.2; slow 0 |
| zoomFrames | 16.7 / 16.8 ms; CPU 0.2 / 0.3; slow 0 | 16.7 / 16.8 ms; CPU 0.2 / 0.2; slow 0 | 16.7 / 17.2 ms; CPU 0.1 / 0.2; slow 0 |
| panFrames_fullDataset | 16.7 / 17.1 ms; CPU 0.2 / 0.3; slow 0 | 16.7 / 16.8 ms; CPU 0.6 / 1.1; slow 0 | 16.7 / 17.2 ms; CPU 1.1 / 1.4; slow 0 |

### Memory (CDP Runtime.getHeapUsage after 3× HeapProfiler.collectGarbage; Chromium 143.0.7499.4)

| Phase | Result | JS heap used (MB) | DOM nodes | JS listeners |
|---|---|---|---|---|
| baseline | — | 1.62 | 15 | 26 |
| after load 50k history | 50000 | 14.16 | 18 | 34 |
| after 36k ticks (10 simulated hours) | events 256, gaps 1, duplicates 372, reconnects 8, finalizedCandles 49999, expected 50001 | 18.64 | 18 | 34 |
| after 72k ticks (20 simulated hours) | events 256, gaps 1, duplicates 744, reconnects 16, finalizedCandles 49999, expected 50001 | 18.56 | 18 | 34 |
| after 108k ticks (30 simulated hours) | events 256, gaps 1, duplicates 1116, reconnects 24, finalizedCandles 49999, expected 50001 | 18.55 | 18 | 34 |
| after teardown | true | 1.97 | 15 | 26 |
| after 50 create/destroy cycles | 0 | 2.06 | 15 | 26 |
| after 100 create/destroy cycles | 0 | 2.06 | 15 | 26 |
