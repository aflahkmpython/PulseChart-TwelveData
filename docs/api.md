# PulseChart public API

**Import path:** the package root only.

```ts
import { createChart } from "pulsechart";           // dist/lib/pulsechart.js (+ dist/lib/types)
import { createChart } from "pulsechart/min";       // dist/lib/pulsechart.min.js, same types
// without a bundler: import { createChart } from "/path/to/dist/lib/pulsechart.min.js";
```

Anything under `src/` or `dist/lib/types/<subdir>` is internal and may change. All times are **UTC epoch milliseconds**. Ranges are half-open, `[from, to)`. Every returned object is a copy; mutating it does not affect the chart.

## Data types

```ts
type Timeframe = "1m" | "5m" | "15m" | "1h";
type Candle = { t: number; o: number; h: number; l: number; c: number; v: number | null; rev: number; closed?: boolean };
//  t = bucket start (aligned to the timeframe); v = null when volume is unknown (never invented);
//  rev = monotone revision: a lower or equal rev for the same t is ignored as stale/duplicate;
//  closed = false for the provisional live candle.
type Tick = { symbol: string; t: number; price: number; dayVolume?: number };   // t = event time
type Gap = { from: number; to: number; state: "missing" | "backfilling" | "filled" | "unavailable" };
type TimeRange = { from: number; to: number };
type ExpectedSession = (bucketStartMs: number, timeframe: Timeframe) => boolean | null;
//  true = a candle is expected, false = a known closure (never reported as missing), null = schedule unknown.
```

Validation: values must be finite, timestamps safe and aligned, `l ≤ min(o,c)`, `h ≥ max(o,c)`, and volume nonnegative or null. Invalid candles throw `TypeError`.

## Creating and feeding a chart

| Method | Behaviour |
|---|---|
| `createChart(container, options?)` | Appends a focusable host with two canvases (base + overlay) and observes container resizes. Options: `symbol`, `timeframe` (default `"1m"`), `colors`, `maxCandles` (retention per series, default 50,000), `initialVisibleCandles` (candles in the first view and after `resetViewport()`, default 120), `minZoomCandles`, `maxZoomCandles`, `expectedSession` (default: every interval expected for `BTC/USD`, unknown for others). |
| `setHistory(candles)` | Replaces the 1m history. Sorted, validated and bounded. An empty array clears the chart and integrity state. |
| `pushUpdate(candle)` | Applies a live 1m candle (a revision of the open candle, a finalization, or a new bucket). Duplicate or stale revisions are ignored. The derived timeframe bucket is rebuilt. |
| `reconcileHistory(candles)` | Applies authoritative closed candles, for example after a backfill. A change to an already-closed candle is recorded as a historical correction, with before and after values. |
| `mergeHistory(candles)` | Merges older or missing **closed** candles, for example a page loaded while panning back. It does not move the viewport or end an in-progress reconnect backfill. Overlapping candles that differ count as corrections, and intervals not supplied stay missing. |
| `getHistoryRange()` | Half-open UTC span of the 1m history held, or `null`. |
| `getLatestCandle()` / `getCandle(t)` | Latest candle, or the candle starting exactly at `t`, at the current timeframe (copies). Returns `null` when absent and never interpolates. |
| `setVolumeVisible(visible)` / `isVolumeVisible()` | Shows or hides the volume panel under the price plot; when hidden, the price plot takes the height. The panel shares the plot's time scale, so pan, zoom, resize and timeframe changes stay aligned. It shows up/down bars at 45 % opacity with the visible maximum as its scale. When no visible candle has volume it reads "Volume unavailable from data provider"; null is never drawn as zero. |
| `setColors(partial)` | Changes `ChartColors` (including `strong`, used for tooltip and axis-label text) at runtime, for example on a theme switch. Data, viewport, selection and timeframe are unchanged. |
| `getCandleCount(tf?)` | Candles held at a timeframe, derived from the canonical 1m series. |
| `setTimeframe(tf)` | Re-aggregates from canonical 1m data and keeps the time anchor. |
| `resize(width?, height?, dpr?)` | Defaults to the container size and `devicePixelRatio`; normally automatic through `ResizeObserver`. |
| `destroy()` | Idempotent. Removes the host and canvases, aborts all chart listeners (pointer, wheel, keyboard), cancels the pending frame, disconnects the observer and clears all subscriptions. Every later call is a no-op. |

## Navigation and inspection

`setViewport(range)`, `getViewport()` (`{ symbol, timeframe, range, width, followLatest }`), `zoomIn()`, `zoomOut()`, `resetViewport()`, `scrollToLive()`, `setLiveFollow(enabled)`, `setCrosshair(x, y)`, `clearCrosshair()`, `invalidate(base?, overlay?)`, `getRenderStats()` (`visibleCandles`, `displayCandles`, `unknownVolume`).

Gestures:
- Drag pans; the wheel zooms around the cursor; two-finger pinch zooms and pans.
- In range-selection mode a single pointer selects instead of panning. A second finger cancels the selection and pinches.
- Escape cancels an active drag, and a second Escape clears the range.

## Data Integrity Lens

| Method | Returns / does |
|---|---|
| `getDataHealth()` | Returns `DataHealth`: `{ connection, lastEventMs, duplicateEvents, reconnects, corrections, gaps, coveragePercent, availableCandles, expectedCandles, provisional, events }`. `events` holds at most 256 entries (`correction`, `filled`, `disconnect`, `reconnect`, `stale`, `duplicate`). |
| `setIntegrityVisible(bool)` / `isIntegrityVisible()` | Turns the overlay on or off: gap stripes, correction markers. Only the overlay layer is redrawn. |
| `recordFeedStatus(status, at?)` | Tells the chart about transport state. After an outage, `"connected"` counts a reconnect and marks the requested window as backfilling. |
| `recordFeedEvent(eventMs)` / `recordDuplicate(at?)` | Records the last event time and duplicate or superseded ticks. `LiveChartController` calls these for you. |
| `markBackfill(range)` | Your own code is fetching history for `range`. Overlapping gaps show as backfilling until `reconcileHistory` runs. |
| `onIntegrityChange(fn)` | Fires on every accepted data or feed change. Returns an unsubscribe function. |

Semantics:
- `duplicateEvents` counts exact duplicate ticks **and** ticks superseded by authoritative history.
- A disconnection is never reported as missing data. Intervals after the last known candle stay unknown until later data proves a hole.

## Smart Range Intelligence

| Method | Returns / does |
|---|---|
| `setRangeSelectionMode(bool)` / `isRangeSelectionMode()` | Interactive selection by mouse or touch. |
| `setRangeSelection(range)` / `clearRangeSelection()` / `getRangeSelection()` | The selection is stored in UTC and survives zoom, pan, resize and timeframe changes. |
| `getRangeAnalytics(range?, nowMs?)` | Returns `RangeAnalytics` or `null`, computed from canonical 1m candles inside the range only. |
| `exportSnapshot({ source, simulated, nowMs? })` | Returns an `AnalyticalSnapshot` (schema v1, JSON-safe; non-finite becomes `null`) or `null` when there is no selection. |
| `onRangeChange(fn)` | Fires when the selection changes. Recompute analytics in `onIntegrityChange` for data changes. |

`RangeAnalytics` fields: `range, durationMs, timeframe, availableCandles, expectedCandles, missingIntervals, coveragePercent, firstPrice, lastPrice, absoluteChange, percentageReturn, highestHigh, lowestLow, maximumDrawdown, realizedVolatility, totalVolume, provisional, complete, warnings`. The formulas are in [decisions.md](decisions.md#phase-5-analytics-and-integrity-definitions-2026-12-13).

Snapshot example (verbatim from `docs/evidence/phase5-range-export.json`, a Simulation run; values are unrounded by design):

```json
{
  "schemaVersion": 1,
  "symbol": "BTC/USD",
  "source": "MockFeed",
  "simulated": true,
  "timeframe": "1m",
  "range": {
    "startUtc": "2026-12-13T09:34:00.000Z",
    "endUtc": "2026-12-13T11:19:00.000Z"
  },
  "calculatedAtUtc": "2026-12-13T11:28:06.042Z",
  "return": 0.0097717875776131,
  "drawdown": -0.004428547619181655,
  "volatility": 0.0007529464564693902,
  "highest": 91902.63666993706,
  "lowest": 90758.07559457608,
  "volume": null,
  "availableCandles": 105,
  "expectedCandles": 105,
  "coveragePercent": 100,
  "missingIntervals": [],
  "provisional": false,
  "complete": true,
  "warnings": [
    "Source volume unavailable; total volume withheld"
  ]
}
```

## Crosshair inspection

Moving the pointer, or a single-finger touch, inspects the interval under it. Only the overlay canvas is redrawn.
- **Vertical line:** at the centre of the hovered interval of the active timeframe. It never snaps to a neighbouring candle, so a missing interval reads "No candle in this interval".
- **Horizontal line:** at the pointer's price.
- **Axis labels:** price and time labels on the axes.
- **Tooltip:** a floating box placed with `tooltipBox`. It sits right of and below the pointer, flips left or up at the edges and stays inside the chart. It shows:
  - UTC time, symbol and timeframe
  - O/H/L/C
  - change (`close − open`) and percent change (relative to open)
  - volume, or `N/A`
  - provisional or final status
  - "history revised" when a historical correction was recorded for that candle

The `crosshair` event's `HoverInfo` carries `{ t, price, candle, corrected }`. The pure helpers `chartPlot(w, h, volume?)`, `volumePanel(w, h)`, `candleChange(candle)` and `tooltipBox(x, y, w, h, bounds)` are exported for other renderers.

## Events

`chart.on(event, fn)` covers `"crosshair" | "viewport" | "integrity" | "range"` and returns an unsubscribe function. All listener sets are cleared by `destroy()`, and subscribing after destroy returns a no-op unsubscribe.

## Feeds (optional)

| Export | Purpose |
|---|---|
| `FeedAdapter` | The interface: `{ loadHistory(symbol, tf, from, to, signal), subscribe(symbol, onTick, onStatus) → unsubscribe }`. |
| `MockFeed` | Seeded synthetic history and ticks, plus `chaos()` fault scripts. |
| `LocalRelayFeed(options?)` | A same-origin client for the PulseChart relay, local or hosted. It has no credentials. Options: `baseUrl`, `eventSource` factory, `random`, `maxDelayMs`. Network drops are retried by the browser's EventSource. When the relay refuses the stream (503 while restarting or at its client limit), the adapter reopens with jittered backoff of 1 s × 2ⁿ, capped at 30 s. |
| `LiveChartController(chart, adapter, symbol, onHealth, expectedSession?, now?)` | Buffers ticks during history loading, aggregates ticks, reconciles and backfills after reconnects, and ignores late callbacks. `loadOlder(candles = 1500)` loads one page (at most 5,000) of closed 1m candles immediately before the oldest requested time. It is single-flight and merged through `mergeHistory`, and resolves to the number of candles added. `hasOlder` turns false once a page comes back empty, meaning the provider has no earlier data. `destroy()` aborts in-flight history requests and unsubscribes. |

**Network ownership:** the chart never opens network connections. `LiveChartController` owns the adapter subscription it creates and the requests it starts, and it releases both on `destroy()`. It never closes a connection it didn't open.

The Twelve Data adapter is deliberately **not** exported for browsers, because it needs a private key. It runs inside the relay.

## Core (pure, Node-compatible)

`SeriesStore`, `ChartState`, `TimeScale`, `PriceScale`, `TickAggregator`, `aggregateCandles`, `bucketStart`, `detectGaps`, `analyzeRange`, `exportAnalytics`, `DataIntegrity`, `candleGeometry`, `gapOverlays`, `crosshair`, `timeframeMs`, `validateCandle`. These have no DOM access at import or call time, and time is always passed in. Verified by importing the packed package in plain Node (`docs/evidence/phase6-integration.txt`).
