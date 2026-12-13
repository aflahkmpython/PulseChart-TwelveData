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
