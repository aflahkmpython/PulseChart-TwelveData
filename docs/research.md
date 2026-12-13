# Phase 1 research — 2026-12-13

Scope: public documentation and developer-maintained discussions. No competitor package was installed or shipped. Product claims below are bounded to the cited behavior; absence of a documented feature is not proof that it cannot be built through extensions.

| Tool | Rendering, live data and interaction | API/data friction relevant to PulseChart |
|---|---|---|
| TradingView Advanced Charts | Full stock interface; application supplies `getBars` and `subscribeBars`; chart manages subscriptions and cached history. [Datafeed API](https://www.tradingview.com/charting-library-docs/latest/connecting_data/Datafeed-API/), [subscriptions](https://www.tradingview.com/charting-library-docs/latest/connecting_data/datafeed-api/datafeed-subscriptions/) | Same-time live bar replaces last bar, and historical correction needs `resetCache` plus `resetData`, creating a recovery workflow for integrators. [Required methods](https://www.tradingview.com/charting-library-docs/latest/connecting_data/datafeed-api/required-methods/) |
| Lightweight Charts | Browser chart with `setData`, incremental `update`, time-scale navigation and real-time scroll. [Guide](https://tradingview.github.io/lightweight-charts/docs), [live example](https://tradingview.github.io/lightweight-charts/examples/data/realtime-updates) | `update` targets latest/newer points; `setData` for every tick is discouraged because it replaces all data and can reset scroll. Historical correction therefore requires explicit series replacement or other handling in the integrator. |
| Highcharts Stock | SVG-oriented stock chart, navigator/scrollbar for pan and zoom; optional Boost uses WebGL canvas within SVG for supported types. [Navigator](https://www.highcharts.com/docs/stock/navigator), [Boost](https://www.highcharts.com/docs/advanced-chart-features/boost-module) | Boost trades away standard features; stock data grouping prevents Boost activation per its docs. Our benchmark must compare equivalent candlestick behavior, not marketing point counts from unrelated line charts. |
| amCharts 5 Stock | Stock panels, cursor sync, toolbar and zoom; Canvas default, optional SVG renderer. [Stock](https://docs.amcharts.com/v5/charts/stock/), [renderer announcement](https://www.amcharts.com/amcharts-5-21-svg-rendering-and-svg-export-for-every-chart/) | Rich stock workflow, with more framework objects/configuration than this lean library intends. Infinite loading exists, so we cannot claim history loading as novel. [Loading tutorial](https://docs.amcharts.com/v5/tutorials/infinite-dynamic-data-loading-on-stock-chart/) |
| Apache ECharts | Canvas or SVG rendering; asynchronous data and `setOption`, `dataZoom` ecosystem. [Renderers](https://echarts.apache.org/handbook/en/best-practices/canvas-vs-svg/), [dynamic data](https://echarts.apache.org/handbook/en/how-to/data/dynamic-data/) | Official guidance favors Canvas at larger point counts but notes SVG can lower memory on constrained mobile devices. Data semantics, correction provenance and gap classification remain application responsibilities in the documented generic API. |
| uPlot | Lean Canvas time-series plotter with cursor, drag zoom, streaming and explicit `setData`/scale methods. [README](https://github.com/leeoniya/uPlot), [API](https://github.com/leeoniya/uPlot/blob/master/docs/README.md) | Its own performance figures are author claims, not measurements here. Core data is publicly readable in `u.data`; our private raw-series choice addresses the challenge's hygiene requirement, not actual secrecy. [Type API](https://github.com/leeoniya/uPlot/blob/master/dist/uPlot.d.ts) |
| D3 | Modular scales and SVG brush/zoom building blocks; not a complete stock chart or live feed. [Scale UTC](https://d3js.org/d3-scale/time), [brush](https://d3js.org/d3-brush), [zoom](https://d3js.org/d3-zoom) | Flexible math/interaction but integrator owns OHLCV, stream reconciliation, drawing, chart API and lifecycle. D3 `scaleUtc` supports our choice of explicit UTC time. |

## User friction and product inference

1. Revisions and reconnects are chart-integrator work, even in capable tools. TradingView explicitly disallows correcting an old bar through its live callback; Lightweight Charts optimizes latest/newer bar updates. A compact provenance and recovery workflow has value for debugging live feeds. This is documented API friction, not user-interview evidence.
2. Navigators, cursors, zoom and built-in analysis exist. We should not present these as innovations. A range report that explains exactly which candles were observed, partial, missing or recovered can make numerical conclusions auditable. The existence or absence of an equivalent plugin in every competitor was not exhaustively tested.
3. Highcharts Boost and ECharts renderer guidance show performance claims depend on series type, interactions and device. We will measure comparable stock workloads on the same machine and disclose feature parity.

## Practical comparisons and evidence

- Documentation-level API comparison completed for all seven tools. No timed competitor trial was possible in this documentation-only repository: there is no chart implementation, browser harness or installed benchmark package. No performance numbers are attributed to this project.
- Provider REST probe: `curl -L -sS -m 10 -D /tmp/pulsechart-binance-headers.txt -o /tmp/pulsechart-binance-body.json 'https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=2'` returned exit 6, `Could not resolve host`. This establishes an environment DNS block, not a provider outage or browser/CORS result.
- Developer discussion evidence is limited to maintainer-authored uPlot repository material and TradingView's integration guidance. Independent user interviews and task trials remain to be done; useful-feature selection is provisional pending Phase 7 walkthrough.

## Rejected scope

- Technical indicators, drawing-tool library and multi-panel dashboards: standard elsewhere and too broad for a reliable first release.
- A claim that the selected features are unique: available sources support a workflow gap, not global uniqueness.

## Revised Phase 0 addendum

The user selected Twelve Data for the live adapter, replacing the earlier provisional Binance decision. [Twelve Data's WebSocket reference](https://twelvedata.com/docs/websocket/websocket-getting-started) confirms price ticks and optional daily volume rather than OHLC candles; [its FAQ](https://support.twelvedata.com/en/articles/5194610-websocket-faq) confirms that WebSocket OHLC is unavailable. This strengthens the Data Integrity Lens case: tick ordering, missing volume and REST correction must be visible. Smart Range Intelligence must withhold volume-based metrics where volume is unavailable. No new competitor benchmark or user study was run in this addendum.

## Phase 5 rationale review (2026-12-13)

No new external research was performed in Phase 5; this section re-reads the Phase 1 sources above.

- **Data Integrity Lens.** The documented friction is integrator-owned recovery. TradingView's datafeed disallows correcting old bars through the live callback and requires a cache reset. Lightweight Charts' `update` targets the latest bar. ECharts leaves gap classification and correction provenance to the application. The lens puts this provenance in the chart: which intervals are missing, backfilling or filled, which bars were historically corrected (with before and after values), and how many duplicate or superseded ticks and reconnects occurred. Feed disconnection is reported as connection state, separately from confirmed missing intervals.
- **Smart Range Intelligence.** Range or measure tools and cursors exist in several of the reviewed products (TradingView, amCharts, Highcharts navigators). We do **not** claim that range statistics are new. The proposed benefit is the combination: every statistic carries the coverage that produced it (available and expected candles, missing intervals, provisional status, warnings). Statistics that would need data we don't have are returned as `null`, not estimated. A versioned JSON snapshot lets a script, notebook or agent consume the same audited numbers without scraping the UI.
- **Limits.** This is still documentation-level and API-friction evidence. No user interviews or timed task trials have been run, and we did not exhaustively check every competitor plugin ecosystem for an equivalent. The task walkthrough remains for Phase 6/7.

## Phase 6 practical comparison and product-judgment review (2026-12-13)

**Correction to Phase 1:** Lightweight Charts 5.x (5.4.0 tested) has `series.update(bar, historicalUpdate)` (typings: "allows updating an existing data point that is not the latest bar"). The Phase 1 statement that `update` only targets latest or newer bars is out of date for v5. Correcting an old bar is supported, and it measured 0.3 ms at 50k. What remains integrator work in LWC is *provenance*: recording that a correction happened, its before and after values, and its effect on statistics over a range.

**Practical experiments:** Lightweight Charts 5.4.0 and uPlot 1.6.32 were run in an isolated harness (`research/competitors/`, packages installed only in a scratch directory) on the same seeded workloads. Results and parity notes are in `docs/benchmarks.md`.
- PulseChart was faster at 50k history initialization and windowed pan/zoom CPU.
- LWC was faster for new-bar and old-bar updates, and for whole-dataset rendering.
- All three held a 60 Hz frame cadence on the test machine.
- uPlot has no packaged OHLC series, so it was measured as a line of closes; that is not an equivalent workload.
- Highcharts Stock, amCharts 5, ECharts, D3 and TradingView Advanced Charts remain documentation-level comparisons. They were not timed, mainly for licensing reasons (Highcharts, amCharts, Advanced Charts) and because D3 is a toolkit, not a chart.

**Integration complexity, observed while writing the harness:**
- *LWC:* candles and volume need two series and a price-scale margin tweak. Timeframe switching needs integrator-written aggregation plus `setData`. Range statistics, gap classification and correction history are not provided.
- *uPlot:* data must be columnar `[xs, ys]`. Appending or correcting means `setData` with new arrays. OHLC needs a custom draw plugin.
- *PulseChart:* one `setHistory`, `pushUpdate` and `reconcileHistory` path, with built-in timeframe aggregation and coverage-aware range statistics.

**How the two innovations work together (a demonstrated workflow, not user research).** In Simulation:
1. The lens shows coverage of 99.72% and a red stripe for the seeded missing minute.
2. A range drawn across it reports *incomplete*, 99.05% coverage, with a warning that drawdown spans the gap and volatility skips gap-crossing returns.
3. After **Backfill gap**, the stripe goes from amber (backfilling) to green (filled), and the same range becomes *complete* at 100%. The return is unchanged, but volatility changes because a previously excluded return is now included.
4. **Correct candle** adds a ◆ marker and changes volatility.

The same sequence ran on real BTC/USD in Local Live, with a real 70 s relay outage. Reconnects reached 1 and backfilling 1 (then 0); a correction was recorded; one interval the provider never supplied stayed *missing*.

An ordinary price chart draws the same candles in every one of these states. Only the lens and coverage fields tell the user that a number was computed across a hole, from a provisional bar, or before a correction. The exported JSON carries that context to scripts and agents.

**User validation:** NOT PERFORMED. No interviews, testers or satisfaction data exist; nothing here should be read as user evidence.
