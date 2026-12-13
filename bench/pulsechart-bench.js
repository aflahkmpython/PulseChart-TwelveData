// PulseChart benchmark: CPU timings via performance.now and frame cadence via rAF. Imports only the built artifact.
import { candles, time, stats, frameLoop, settle, renderLog, env } from "./common.js";
const lib = await import("/dist/lib/pulsechart.min.js");
const { createChart, SeriesStore, TickAggregator, aggregateCandles, analyzeRange } = lib;
const host = document.querySelector("#chart"), MIN = 60_000, results = { library: "PulseChart", env: env(), sizes: {} };
const always = () => true;

for (const n of [1_000, 10_000, 50_000]) {
  const data = candles(n), last = data[n - 1], r = {};
  // Historical initialization: create + setHistory (sync CPU) then time to first rendered frame.
  const initCpu = [], firstFrame = [];
  for (let i = 0; i < 25; i++) {
    const s = performance.now(); const chart = createChart(host, { symbol: "B", expectedSession: always }); chart.setHistory(data); const mid = performance.now();
    await settle(1); const end = performance.now(); chart.destroy();
    if (i >= 5) { initCpu.push(mid - s); firstFrame.push(end - s); }
  }
  r.initSetHistoryCpu = stats(initCpu); r.initToFirstFrame = stats(firstFrame);
  // Visible-range query (120-candle window) on the bounded store.
  const store = new SeriesStore(50_000); store.setHistory("B", "1m", data);
  r.visibleQuery120 = time(i => store.visible("B", "1m", data[0].t + ((i * 7919) % Math.max(1, n - 120)) * MIN, data[0].t + (((i * 7919) % Math.max(1, n - 120)) + 120) * MIN), 200);
  // Tick aggregation (core only) and full chart live update path (store + integrity + invalidate).
  const agg = new TickAggregator("1m"); agg.reconcile("B", data); let k = 0;
  r.tickAggregate = time(() => { k++; agg.push({ symbol: "B", t: last.t + 1 + k, price: last.c + (k % 7) }); }, 500);
  const chart = createChart(host, { symbol: "B", expectedSession: always }); chart.setHistory(data); await settle();
  let rev = 1;
  r.chartPushUpdate_openCandleRevision = time(() => { rev++; chart.pushUpdate({ ...last, c: last.c + (rev % 5), h: last.h + 5, rev }); }, 200);
  // Structural live update: a new 1m bucket opens (happens once per minute per symbol); triggers the full integrity refresh.
  let nb = 0; r.chartPushUpdate_newBucket = time(() => { nb++; chart.pushUpdate({ ...last, t: last.t + nb * MIN, rev: 1, closed: false }); }, 20);
  // Historical correction of one closed candle (authoritative reconcile).
  const mid = data[Math.floor(n / 2)]; let cr = 1;
  r.correction = time(() => { cr++; chart.reconcileHistory([{ ...mid, c: mid.c + cr % 3, h: mid.h + 10, rev: cr }]); });
  // Timeframe aggregation (core) and chart timeframe switch.
  r.aggregate1mTo1h = time(() => aggregateCandles(data, "1m", "1h"));
  r.aggregate1mTo5m = time(() => aggregateCandles(data, "1m", "5m"));
  const tfs = ["5m", "1h", "15m", "1m"]; r.setTimeframe = time(i => chart.setTimeframe(tfs[i % 4]));
  chart.setTimeframe("1m");
  // Range analytics: 120-candle selection via chart, and whole dataset via core.
  chart.setRangeSelection({ from: last.t - 120 * MIN, to: last.t });
  r.rangeAnalytics120 = time(() => chart.getRangeAnalytics(undefined, last.t + 2 * MIN));
  r.rangeAnalyticsAll = time(() => analyzeRange(data, { from: data[0].t, to: last.t + MIN }, "1m", always, last.t + 2 * MIN));
  // Render CPU: base layer only vs overlay only (integrity lens + selection visible).
  chart.setIntegrityVisible(true); await settle();
  const renderOnly = async (base, overlay, runs = 30) => { const out = []; for (let i = 0; i < runs + 5; i++) { renderLog.length = 0; chart.invalidate(base, overlay); await settle(1); if (i >= 5) out.push(renderLog.reduce((a, b) => a + b, 0)); } return stats(out); };
  r.baseRender_defaultView = await renderOnly(true, false);
  r.overlayRender = await renderOnly(false, true);
  // Pan: shift the 120-candle window by one candle per frame; zoom: alternate in/out.
  const v0 = chart.getViewport().range; const span = v0.to - v0.from;
  r.panFrames_120candles = await frameLoop(i => chart.setViewport({ from: v0.from - (i + 1) * MIN * 2, to: v0.from - (i + 1) * MIN * 2 + span }));
  r.zoomFrames = await frameLoop(i => (i % 20 < 10 ? chart.zoomOut() : chart.zoomIn()));
  // Worst case: whole dataset in view (dense grouping), panned per frame.
  chart.setViewport({ from: data[0].t, to: last.t + MIN }); await settle();
  r.baseRender_fullDataset = await renderOnly(true, false, 20);
  const whole = chart.getViewport().range, wspan = whole.to - whole.from;
  r.panFrames_fullDataset = await frameLoop(i => chart.setViewport({ from: whole.from + (i % 2) * MIN, to: whole.from + (i % 2) * MIN + wspan }), 60);
  r.visibleAtFullView = chart.getRenderStats();
  chart.destroy();
  results.sizes[n] = r;
}
window.__results = results; document.body.dataset.done = "1";
