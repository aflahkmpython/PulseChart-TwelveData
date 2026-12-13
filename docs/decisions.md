# Phase 1 decision record — 2026-12-13

| Decision | Basis and trade-off |
|---|---|
| Strict TypeScript, Canvas 2D, Vite/Vitest development tools, no runtime dependencies | Fits challenge's lean portable contract. Canvas is suited to controlled visible drawing; browser layer must implement text, hit testing and accessibility. Reject SVG/DOM-per-candle for first version; ECharts documentation shows renderer choice depends on workload. [ECharts renderer guidance](https://echarts.apache.org/handbook/en/best-practices/canvas-vs-svg/) |
| Pure data/state/math/geometry core | Allows deterministic Node tests and later Dart translation. Browser adapter alone owns transport and rendering. Reject monolithic widget, global store and framework integration. |
| Data Integrity Lens | Show a compact status strip and optional plot markers for feed age, unknown gaps, provisional partial bars and corrected/recovered buckets. A correction log exposes old/new values, source and time; backfill never silently invents candles. TradingView documents that historical corrections require cache reset; our workflow exposes them directly. [TradingView required methods](https://www.tradingview.com/charting-library-docs/latest/connecting_data/datafeed-api/required-methods/) |
| Smart Range Intelligence | On selected UTC `[from,to)`, show first valid open to last valid close return, observed high/low, sum of available nonnegative candle volume, or null when coverage is insufficient, peak-to-trough close drawdown and close-to-close log-return volatility only across contiguous complete intervals. Export structured JSON with symbol, timeframe, boundaries, observed/expected counts, missing/partial counts, provenance and null/withheld reasons. Range tool and statistics exist elsewhere; our improvement is coverage-aware, reproducible output linked to Integrity Lens. |
| Twelve Data REST/WebSocket adapter plus seeded MockFeed | Twelve Data sends price ticks with optional day volume, so our adapter must aggregate and reconcile. The host-provided Pro 610 account has verified dashboard limits; public-display rights are still unverified; the mock guarantees deterministic testing independent of credentials. [WebSocket docs](https://twelvedata.com/docs/websocket/websocket-getting-started), [terms](https://twelvedata.com/terms) |

Metric definitions: return is `last complete close / first complete open - 1` when both prices are positive; otherwise null. Drawdown is minimum of `close / prior running maximum close - 1`, using complete contiguous candles and reset/withhold at a gap. Volatility is sample standard deviation of contiguous close-to-close log returns, with `n>=2`, labelled per-bucket (no annualization). A partial bar is excluded from final metrics by default and can be displayed separately. Coverage counts use expected buckets only where continuous trading is documented; unclassified intervals are unknown rather than assumed missing. These semantics are proposed and require fixture tests.

Rejected: a generic technical-indicator pack (standard and broad), synthetic gap fill (false price history), claiming secure browser data (inspectable), perpetual follow-latest (breaks historical inspection), and a backend proxy before provider constraints require one. No measured performance claims or user interview claims were made.

## Host-provided credential update

The user confirms Twelve Data is the hackathon host and has issued participation credentials. This replaces any earlier provisional Binance selection; no Binance implementation or dependency was added. The dashboard confirms 610 REST credits/minute, unlimited daily allowance, 500 WebSocket credits and 3 maximum connections; a credentialed `/api_usage` probe independently confirmed the Pro plan and 610/minute REST limit. BTC/USD REST and a WebSocket subscription were observed. Other market entitlements, regional reach, browser CORS and display rights remain unverified. The provider adapter stays outside the public library build. An untrusted browser cannot conceal a WebSocket query credential, so the live demo requires a trusted bridge or explicit public-use credentials.

## Phase 4 connection decision (planned)

Use a shared WebSocket connection with multiplexed symbols and reference counts instead of one socket per chart. Deduplicate concurrent connection attempts and subscriptions; unsubscribe only when the last consumer releases a symbol. Keep a configurable REST credit scheduler below the account limit, serialize overlapping backfills, bound reconnect attempts and release all owned resources on destroy. This avoids exhausting the 3-connection and 500-credit allowances while preserving a provider-independent chart package. Implementation and concurrency tests belong to Phase 4, not the current Canvas phase.

## Phase 3 mechanics choices

Time coordinates remain continuous UTC milliseconds, so market gaps occupy real horizontal space and hover never snaps to a neighboring bar. Drag uses Pointer Events with capture; wheel input is normalized by delta mode; pinch uses midpoint and distance. Bounds clamp navigation to the loaded time domain while permitting a wider viewport when the dataset is short. A fixed price-axis width prevents label-driven layout jumps. Timeframe switches derive from private canonical 1m candles and preserve the visible time context; switching to a coarser timeframe can show partially covered bars rather than inventing source candles. Touch evidence is Chrome emulation, not a physical-device result.

## Phase 4 decisions (2026-12-13)

- Kept the library bundle provider-independent. The Twelve Data transport is server-only; a native Node localhost relay is sufficient for credentialed development and browser verification. A static frontend cannot protect a private upstream key.
- Chose one shared upstream socket with symbol reference counts, acknowledgement gating, heartbeat and bounded retry. This uses one of the account's three permitted connections and enforces no more than 500 symbol credits. Per-chart sockets were rejected because they multiply connections and credits.
- Configured the REST scheduler for at most 480 credits/minute by default, capped by the configured account limit of 610. The lower operating point leaves headroom for other account use. It coalesces identical requests, spaces requests, honors `Retry-After`, and stops after three attempts.
- Kept historical inspection stable on backfill by merging closed candles through a public chart method. A reconnect status is distinct from successful historical recovery; failed backfill reports degraded.
- Kept volume unknown when absent. Twelve's `day_volume` is cumulative and is not a per-tick trade size. Provisional live candles can estimate an intra-bucket difference only if all observed events have monotone daily totals; seeded partial REST bars retain `null` volume.
- Exposed explicit Simulation and Local Live modes. Local Live is enabled only when the localhost relay has a configured credential and allowed symbol. No silent switch to simulated prices occurs after live failure.

## Phase 5 analytics and integrity definitions (2026-12-13)

All statistics come from canonical **1m source candles** over a half-open UTC range `[from,to)`, whatever timeframe is displayed. A candle is **finalized** when `closed` is true, `t+60s ≤ now` and the whole bucket lies inside the range. Partial boundary buckets are excluded, with a warning. `now` is injected.

| Statistic | Formula / rule |
|---|---|
| expectedCandles | Count of completed 1m buckets in range where `ExpectedSession` returns `true`; `false` (closure) is skipped; any `null` (unknown schedule) makes it `null` |
| availableCandles | Finalized candles in expected buckets |
| coveragePercent | `available / expected × 100`; `null` if expected is unknown or 0 |
| missingIntervals | Expected buckets with no candle; merged contiguous runs. A provisional candle is *present-but-provisional*, not missing |
| first/last price | Open of the first finalized candle and close of the last finalized candle |
| absoluteChange / return | `lastClose − firstOpen`; `lastClose / firstOpen − 1` |
| highest / lowest | max(h) / min(l) over finalized candles |
| maximumDrawdown | `min_i(close_i / max_{j≤i} close_j − 1)` over ordered finalized closes. The running peak spans gaps; a warning says so |
| realizedVolatility | Sample standard deviation (n−1) of `ln(c_i / c_{i−1})` for **strictly adjacent** buckets only (gap-crossing returns are dropped); needs ≥2 returns. Per-1m, not annualized |
| totalVolume | Sum of `v` only when the range is complete and every finalized `v` is non-null; otherwise `null` |
| complete | No unknown schedule, no missing interval, no provisional candle and available = expected |

The core returns numbers unrounded; the demo rounds only for display. `exportAnalytics` maps any non-finite value to `null`.

**Integrity states.** Gap lifecycle: `missing → backfilling` (only gaps inside the window the transport actually requests, i.e. after the last received event) `→ filled`, or back to `missing` when the provider does not supply the interval. `unavailable` means the schedule is unknown. A **correction** is a change to an already-closed candle via `reconcileHistory`; normal provisional updates to the live candle are not corrections. `duplicateEvents` counts exact duplicate ticks **and** ticks superseded by authoritative history (`aggregate.ts`); the demo labels it that way. Event history is bounded (default 256).

**JSON snapshot schema v1.** It contains `schemaVersion, symbol, source, simulated, timeframe, range{startUtc,endUtc}, calculatedAtUtc, return, drawdown, volatility, highest, lowest, volume, availableCandles, expectedCandles, coveragePercent, missingIntervals[{from,to,state}], provisional, complete, warnings[]`. It excludes credentials, raw provider messages and the raw series.

**Consumer guidance.** `onRangeChange` fires when the selection changes. `onIntegrityChange` fires on every accepted data or feed change; recompute `getRangeAnalytics()` there (the demo does), never on pointer movement.

**Rejected:** resetting the drawdown peak at gaps (it hides losses across outages); treating a gap-crossing return as one interval (inflates volatility); interpolating missing candles (fabrication).

## Phase 6 decisions (2026-12-13)

| Decision | Basis and trade-off |
|---|---|
| Skip the integrity rescan for open-candle revisions | Measured 16.9 ms median and 30.5 ms p95 per live tick at 50k. A revision of the still-open latest candle can't change gaps or coverage. New buckets, closes and history still rescan (4.2 ms at 50k). Rejected: a time-sliced or async scan (more state, delayed health). |
| Linear `analyzeRange` (no copies, sort only when unsorted, Welford variance) | 13.4 → 4.2 ms at 50k in Node. Validation kept because it is a public pure API. |
| Bounded 240-bucket raw-event window in `TickAggregator` | Heap grew 10 MB per 36k ticks with 5,000 retained buckets; now it plateaus at 18.6 MB. Late ticks older than the window are *superseded*, never merged into a partial recomputation. Authoritative history corrects those buckets. |
| Sorted bulk eviction | The old per-bucket `Math.min(...keys)` eviction took 23.5 s for a 50k reconcile. |
| Outage recovery is detected across `connecting` states; the requested window shows as backfilling | Local Live showed 0 reconnects and no backfilling state after a real outage, because the relay sends `connecting` before `connected`. Unsupplied windows beyond known data are dropped as unknown, keeping disconnection separate from confirmed gaps. |
| `markBackfill(range)` public method | Integrators running their own history fetch can show the backfilling state. The demo uses it for a labelled, simulated 2.5 s backfill. |
| Minified build and declarations shipped; `exports` map | Earlier phases labelled Vite's unminified ES output as "minified". There are now real `.min.js` and `.d.ts` artifacts, measured by `npm run size`. |
| Public demo is Simulation-only; `vercel.json` added; relay probe only on localhost | No written public-display permission for Twelve Data. The static build does not request `/api/*` on public hosts. |
| Competitor harness outside the shipped tree; packages installed only in scratch | Satisfies "never shipped or imported". Results are reproducible from `research/competitors/README.md`. |

Superseded note: the Phase 1 metric line above ("reset/withhold at a gap" for drawdown) was replaced in Phase 5. The drawdown peak spans gaps, with a warning.
