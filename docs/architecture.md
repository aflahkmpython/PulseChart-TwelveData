# Phase 1 architecture contract

TypeScript strict, zero runtime dependencies, native Canvas 2D. Library build, demo and tests remain separate. The challenge text is unchanged.

## Boundaries

```text
public API -> controller/lifecycle -> portable core (series, state, scales, aggregation, analytics, geometry)
                           \-> browser host (Canvas, pointer/touch, resize, RAF)
                           \-> optional provider adapters (Fetch, WebSocket)
```

The core imports no DOM, Canvas, window, network, timers or implicit wall clock. Inputs include `nowMs` where freshness is calculated. Geometry is portable drawing primitives, not Canvas calls. Browser host converts primitives to Canvas commands and owns high-DPI sizing, clip, listeners and on-demand frames. Static plot and hover overlay have separate invalidation. Axis width is measured from a stable layout pass, not allowed to shift per tick.

## Data and state

`Candle = {t,o,h,l,c,v:number|null,rev,closed?}` is the canonical core type in `src/core/types.ts`; symbol and timeframe are keyed in the store. `Tick = {symbol,t,price,dayVolume?}`, `Gap = {from,to,state}`, and `Timeframe = "1m"|"5m"|"15m"|"1h"` are defined there too. Timestamps are UTC epoch milliseconds; each fixed-duration bucket is `[startMs, startMs + timeframeMs)`. Calendar intervals need an explicit calendar policy later. Reject non-finite values, invalid timestamps, negative volume and OHLC bounds; order by `(symbol,timeframe,startMs)` and keep a configurable retention limit. Keep raw data private to each chart instance, keyed independently by symbol and timeframe.

Twelve Data WebSocket events are price ticks, not candles. The feed adapter normalizes seconds to UTC milliseconds, aggregates ticks by event time and derives volume from valid cumulative day-volume differences when possible; otherwise volume is `null`. It deduplicates exact normalized events within a bounded cache, but without provider sequence IDs cannot guarantee distinct tick identity or order. For a bucket, reject exact duplicates and lower authoritative revisions; no generic arrival-order freshness claim. If the provider lacks a reliable monotonic revision, accept a provisional live snapshot, then reconcile against REST history after reconnect or close; authoritative history wins for finalized buckets. Buffer bounded live messages during historical load, then reconcile by bucket. Reject stale callbacks by session generation and abort/close owned resources. Surface overflow as incomplete coverage.

Series store manages validation, ordering and retention. Chart state owns selected symbol/timeframe, viewport time bounds, price mode, hover and `followLatest`. Scales map UTC time and price to/from CSS plot coordinates; pure coordinate math handles margins, anchors and hit tests. Aggregation composes OHLC from ordered source candles and sums only distinct bucket volumes. Geometry queries visible indices by binary search, clips to plot, and combines dense columns while retaining first open, last close, maximum high and minimum low. Flat/single/empty ranges get deterministic padding.

## Flow and lifecycle

1. Start history request with session token; subscribe to live feed and buffer while loading.
2. Validate history and buffered snapshots, reconcile overlap, classify known no-trade/closure versus unknown gaps, publish one state change.
3. On live messages, update affected bucket and request a frame. Historical viewport stays anchored unless `followLatest` is true.
4. On disconnect, mark feed stale, retry with bounded exponential backoff and jitter, backfill missed interval, and reconcile. No synthetic prices.
5. On symbol/timeframe switch, preserve a time anchor and invalidate old session callbacks.
6. `destroy()` is idempotent: abort owned fetches, close owned sockets, cancel RAF/timers/observers, remove listeners/subscriptions and prevent future callback effects. Caller-owned feeds remain caller-owned.

Public interface plan: `createChart(container, options)`, `setSeries`, `setHistory`, `pushUpdate`, `resize`, `setTimeframe`, `setSymbol`, `setViewport`, `panTo`, `zoomAt`, `setFollowLatest`, `getRangeReport`, `subscribe`, `destroy`. Exact signatures and ownership are finalized in Phase 8. The core can be ported by translating schema, update rules and geometry fixtures to Dart without porting the browser host.

## Implemented in the current update

`src/core/aggregate.ts` contains provider-free tick aggregation, exact normalized-event deduplication, bounded per-symbol event caches, null volume when the cumulative daily counter is missing or resets, and authoritative history replacement. `src/feed/twelve-data.ts` normalizes REST/WebSocket payloads in a trusted host and is not exported by the library entry. `src/feed/mock.ts` provides scripted deterministic chaos; `src/feed/scheduler.ts` centralizes request spacing, bounded retries and overlapping-request coalescing. `src/feed/session.ts` buffers live events during history, serializes reconnect backfill and guards callbacks after destroy. A live browser demo needs a credential-protecting host or expressly public hackathon credential; none is bundled.

## Phase 1 portable core

`SeriesStore` owns bounded ordered candle arrays and returns copies. `TimeScale` uses continuous UTC milliseconds so missing intervals occupy real horizontal space; `PriceScale` maps price and handles empty/flat ranges. `ChartState` holds viewport, timeframe, symbol and live-follow independently of browser events. `detectGaps` requires a caller-supplied expected-session policy: true means a missing interval, false denotes an expected closure, and null remains unavailable/unknown. `aggregateCandles` combines source candles without filling holes; a target candle is final only when every constituent source candle is present and closed. `geometry.ts` contains draw coordinates only. Same-timestamp distinct provider ticks have no authoritative ordering without a sequence ID; deterministic tie ordering does not prove their market order. Cumulative daily-volume differences are a lower-bound estimate within a bucket and become null on missing samples or resets; authoritative REST volume replaces estimates when present.

## Phase 2 renderer boundary

`src/browser/canvas-renderer.ts` draws two native 2D Canvas layers using the portable `TimeScale`, `PriceScale` and `displayCandles`. The base layer owns grid, axes, visible OHLC wicks/bodies, volume and latest-price marker; the overlay layer is reserved for crosshair and later annotations. `src/browser/scheduler.ts` coalesces invalidations into one on-demand RAF and cancels pending work on destroy. `src/browser/chart.ts` owns the Canvas elements and ResizeObserver; `SeriesStore.visible` supplies only the current half-open time range. Dense display grouping is pure core geometry and stops at missing time intervals. The demo uses deterministic synthetic candles and makes no live-data claim.

The first headless browser smoke test showed a blank chart because an unbound native `requestAnimationFrame` method threw `Illegal invocation`. Wrapping the browser call resolved it. The corrected Chrome screenshot is `docs/evidence/phase2-demo.png`; this is visual evidence, not an FPS or memory benchmark.

## Phase 3 interaction boundary

`src/browser/interactions.ts` translates native Pointer Events and wheel deltas into pan, zoom and hover commands; it owns pointer capture and abortable listeners. `ChartState` and `TimeScale` remain the authority for viewport math and bounds. Chart hover uses binary timestamp lookup; missing buckets return no candle. The chart caches the visible price scale after a base render, so hover-only frames draw just the overlay. Canonical 1m history remains in `SeriesStore`; timeframe changes derive 5m, 15m and 1h candles via `aggregateCandles`, retaining partial coverage and null volume. The demo uses only public chart methods and keeps simulated data labelled. Chrome desktop and touch-emulated observations are in `docs/evidence/phase3-browser.txt`.

## Phase 4 transport boundary (2026-12-13)

`src/feed/shared-socket.ts` owns one Twelve Data upstream WebSocket for all authorized symbols. It reference-counts consumers, waits for subscription acknowledgement before delivering ticks, sends provider heartbeat actions, detects silence, bounds reconnect attempts with jitter, and closes when the last consumer leaves. The 500 subscription-credit and 3 connection limits are constructor guardrails; this implementation uses one connection. Tick timestamps and prices are normalized at this boundary. `src/feed/twelve-data.ts` is a trusted-host adapter and is excluded from `dist/lib` and `dist/demo`.

`src/feed/session.ts` subscribes before fetching history, buffers incoming ticks, applies history first, then replays buffered ticks in timestamp order. Reconnect schedules a single backfill of closed 1m buckets, at most one day, with cancellation and a bounded buffer. `src/feed/live-chart.ts` uses the chart's public `setHistory`, `pushUpdate`, and `reconcileHistory` methods. Backfill merges closed bars without resetting the viewport. Tick-to-candle aggregation remains in `src/core/aggregate.ts`; cumulative daily volume is never summed as incremental volume. Missing provider volume stays `null`.

`server/index.ts` is an optional native Node relay bound only to `127.0.0.1`. It reads `.env.local` at runtime, restricts the symbol and history range, serves same-origin history and server-sent events, and never sends the upstream key. `src/feed/local-relay.ts` is the browser downstream adapter. Public/static deployment defaults to clearly labeled `MockFeed` simulation. A networked public relay and display permissions require a later deployment decision.

## Phase 5 analytics and integrity boundary (2026-12-13)

`src/core/analytics.ts` (analyzeRange, exportAnalytics) and `src/core/integrity.ts` (DataIntegrity) are pure TypeScript with no DOM or Canvas, and take injected time. `PulseChart` feeds them from the private SeriesStore (`store.visible` over the selected range only). It draws gaps, correction markers and the selection on the overlay canvas only, clipped to the plot. It exposes `getDataHealth, setIntegrityVisible, setRangeSelectionMode, setRangeSelection, clearRangeSelection, getRangeAnalytics, exportSnapshot, onIntegrityChange, onRangeChange`, all returning copies. The selection is stored as UTC milliseconds. In selection mode one pointer selects instead of panning, and a second pointer cancels the selection and pinches. Escape cancels a drag first, then clears the range. Destroy clears all listener sets and the keyboard abort.

## Phase 6 delivery boundary and portability (2026-12-13)

- **Packaging:**
  - `npm run build:lib` emits `dist/lib/pulsechart.js` (readable ESM), `dist/lib/pulsechart.min.js` (minified by esbuild through a small Vite plugin in `vite.config.ts`) and `dist/lib/types/**` (`tsconfig.build.json`, declarations only).
  - `package.json` `exports`: `"."` and `"./min"`, `sideEffects: false`, `files: ["dist/lib"]`.
  - Credential-free feed helpers (`MockFeed`, `LocalRelayFeed`, `LiveChartController`) are exported. The Twelve Data adapter is not.
- **Hot-path changes, behaviour unchanged:**
  - `pushUpdate` skips the integrity rescan for revisions of the still-open latest candle.
  - `analyzeRange` is linear and makes no copies.
  - `TickAggregator` keeps raw events for a bounded 240-bucket window and evicts with a sorted bulk pass.
- **Integrity transport semantics:** `DataIntegrity.setConnection` reports recovery from an outage even through intermediate `connecting` states. The chart then marks the requested window, from the last event to now, as *backfilling*. An unsupplied window beyond the last known candle is dropped as unknown, not declared missing.
- **Relay diagnostics:** `/api/diagnostics` on the localhost relay reports counts only (SSE streams, pending history requests, socket state, symbols, connections) for lifecycle verification.

### Porting to Flutter (contract, not an implementation)

No Flutter code exists. The port surface is deliberately small and explicit:

| Layer | TypeScript source | Dart equivalent |
|---|---|---|
| Types | `src/core/types.ts`: `Candle {t,o,h,l,c,v?,rev,closed?}`, `Tick`, `Gap`, `Timeframe`. UTC ms integers, half-open ranges | Immutable classes with `int` ms and `double` prices; `null` volume preserved |
| Validation and store | `series-store.ts`: sorted, bounded, revision-ordered upsert returning `inserted` / `updated` / `duplicate` / `stale` | A `List` with binary-search insertion; the same return codes |
| Reconciliation | `aggregate.ts`: bucket math, dedupe key `(t, price, dayVolume)`, authoritative buckets, event window | Direct translation (no platform APIs) |
| Scales and geometry | `scales.ts`, `geometry.ts`: time and price to pixel, ticks, candle rectangles, gap overlays, crosshair | A `CustomPainter` consumes the same rectangles |
| Analytics and integrity | `analytics.ts`, `integrity.ts`: formulas in `docs/decisions.md`, injected `nowMs` | Pure functions plus a small state class |
| State | `state.ts`: viewport, zoom and pan clamps, follow-latest | A `ChangeNotifier` wrapping the same math |
| Platform | `src/browser/*` (Canvas, pointer events, rAF, ResizeObserver) and `src/feed/local-relay.ts` (SSE) | Rewritten per platform: `GestureDetector`, `Ticker`, `LayoutBuilder`, WebSocket or HTTP |

The Vitest suites for `src/core` are deterministic fixtures, with seeded data and injected clocks. They are the intended cross-language conformance tests: a Dart port should reproduce their inputs and expected outputs.

## Live-only single-service deployment (2026-12-13)

```
Browser (dist/demo: vanilla TS + Canvas)        Render web service (node dist/server/server.js)
  LiveChartController ── LocalRelayFeed ──GET /api/history──▶ normalizeWindow → RateLimiter → HistoryCache ─┐
         │                    └──────────GET /api/events (SSE)──▶ ClientLimiter → TwelveDataFeed.subscribe  │
         ▼                                                              │ one shared upstream WebSocket      │
  PulseChart (core + Canvas)                                            ▼                                    ▼
  Integrity Lens / Range Intelligence             SharedTwelveSocket ─wss─▶ Twelve Data   RequestScheduler ─https─▶ Twelve Data
                                                  GET / and /assets/* (static, CSP)   /healthz   /api/config
```

- **One origin.** The page, history and stream share an origin, so the CSP is `connect-src 'self'` and there is no CORS. The key exists only in the Node process environment.
- **Pure server policy in `server/config.ts`.** It holds env resolution, the bind host (`127.0.0.1` locally, `0.0.0.0` when `PORT` or `NODE_ENV=production` is set), the symbol allow-list, the live-data authorization gate, the minute-aligned history window (at most 5,000 candles), per-address stream and history limits, and the TTL/LRU history cache. It is tested in Node (`tests/server.test.ts`).
- **Upstream quota protection.** There is one upstream WebSocket for all browsers. REST requests are paced below the plan's credits per minute by `RequestScheduler`. Identical minute-aligned windows are coalesced and cached for 15 s, uncached loads are capped in concurrency, and a client making more than 30 history requests per minute gets 429.
- **Shutdown.** SIGTERM marks `/healthz` 503, sends `status: reconnecting` and ends every SSE stream, aborts upstream requests, closes the socket, and force-closes after 8 s. Browsers reconnect (EventSource retry, or `LocalRelayFeed` reopen after a 503) and `FeedSession` backfills the missed minutes.
- **Historical paging.** This is a library mechanism with application policy on top. `LiveChartController.loadOlder()` requests the page before the oldest requested time (single-flight, abortable) and merges it with `PulseChart.mergeHistory()`, which leaves the viewport, follow-live state and any running backfill untouched. The app decides when to call it: on startup (1,500 candles), when the view comes within a quarter-view of the oldest candle, and before a timeframe switch, until about 150 candles at that timeframe are held (at most 4 pages). Higher timeframes are always aggregated from canonical 1m candles.
- **No simulated data in the app.** `MockFeed` stays a library export used by the tests and benchmarks. The app's only adapter is `LocalRelayFeed`.
