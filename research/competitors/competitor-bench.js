// Isolated research harness. NOT part of PulseChart: run from a scratch copy where the packages are installed
// (see README.md). Uses the same seeded data, sizes, warmups and frame loop as bench/pulsechart-bench.js.
import { candles, time, stats, frameLoop, settle, renderLog, env } from "./common.js";
const lib = new URLSearchParams(location.search).get("lib");
const host = document.querySelector("#chart"), MIN = 60_000, W = 1200, H = 700;
const results = { library: lib, env: env(), sizes: {} };
const agg1h = data => { const out = []; for (const c of data) { const t = Math.floor(c.t / 3_600_000) * 3_600_000, last = out.at(-1); if (last?.t === t) { last.h = Math.max(last.h, c.h); last.l = Math.min(last.l, c.l); last.c = c.c; last.v += c.v; } else out.push({ ...c, t }); } return out; };

async function lwc() {
  const L = await import("./node_modules/lightweight-charts/dist/lightweight-charts.standalone.production.mjs");
  results.version = L.version?.() ?? "unknown";
  const bars = d => d.map(c => ({ time: c.t / 1000, open: c.o, high: c.h, low: c.l, close: c.c }));
  const vols = d => d.map(c => ({ time: c.t / 1000, value: c.v }));
  const make = () => { const chart = L.createChart(host, { width: W, height: H, autoSize: false }); const s = chart.addSeries(L.CandlestickSeries, {}); const v = chart.addSeries(L.HistogramSeries, { priceScaleId: "" }); v.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } }); return { chart, s, v }; };
  for (const n of [1_000, 10_000, 50_000]) {
    const data = candles(n), last = data[n - 1], b = bars(data), vv = vols(data), r = {};
    const init = [], first = [];
    for (let i = 0; i < 25; i++) { const s0 = performance.now(); const c = make(); c.s.setData(b); c.v.setData(vv); const m = performance.now(); await settle(1); const e = performance.now(); c.chart.remove(); if (i >= 5) { init.push(m - s0); first.push(e - s0); } }
    r.initSetDataCpu = stats(init); r.initToFirstFrame = stats(first);
    const c = make(); c.s.setData(b); c.v.setData(vv); await settle();
    const lb = { time: last.t / 1000, open: last.o, high: last.h, low: last.l, close: last.c }; let k = 0;
    r.liveUpdate_openCandleRevision = time(() => { k++; c.s.update({ ...lb, close: last.c + (k % 5), high: last.h + 5 }); }, 200);
    let nb = 0; r.liveUpdate_newBucket = time(() => { nb++; c.s.update({ ...lb, time: lb.time + nb * 60 }); }, 20);
    const mid = data[Math.floor(n / 2)], mb = { time: mid.t / 1000, open: mid.o, high: mid.h + 10, low: mid.l, close: mid.c }; let cr = 0;
    r.correction_historicalUpdate = time(() => { cr++; c.s.update({ ...mb, close: mid.c + (cr % 3) }, true); });
    r.timeframeSwitch_setData1h_excludingAggregation = time(() => { /* aggregation is integrator code, timed separately */ c.s.setData(bars(agg1h(data))); });
    r.integratorAggregate1mTo1h = time(() => agg1h(data));
    c.s.setData(b); await settle();
    const total = b.length + nb; c.chart.timeScale().setVisibleLogicalRange({ from: total - 120, to: total }); await settle();
    r.panFrames_120candles = await frameLoop(i => c.chart.timeScale().setVisibleLogicalRange({ from: total - 120 - (i + 1) * 2, to: total - (i + 1) * 2 }));
    r.zoomFrames = await frameLoop(i => { const w = i % 20 < 10 ? 120 * 1.25 ** (i % 10) : 120 * 1.25 ** (10 - (i % 10)); c.chart.timeScale().setVisibleLogicalRange({ from: total - w, to: total }); });
    c.chart.timeScale().fitContent(); await settle();
    r.panFrames_fullDataset = await frameLoop(i => c.chart.timeScale().setVisibleLogicalRange({ from: (i % 2), to: total + (i % 2) }), 60);
    c.chart.remove(); results.sizes[n] = r;
  }
}

async function uplot() {
  const U = (await import("./node_modules/uplot/dist/uPlot.esm.js")).default;
  const link = document.createElement("link"); link.rel = "stylesheet"; link.href = "./node_modules/uplot/dist/uPlot.min.css"; document.head.append(link);
  const opts = { width: W, height: H, scales: { x: { time: true } }, series: [{}, { stroke: "#21c7a8", width: 1 }], cursor: { show: true } };
  for (const n of [1_000, 10_000, 50_000]) {
    const data = candles(n), last = data[n - 1], r = {};
    const xs = data.map(c => c.t / 1000), ys = data.map(c => c.c);
    const init = [], first = [];
    for (let i = 0; i < 25; i++) { const s0 = performance.now(); const u = new U(opts, [xs, ys], host); const m = performance.now(); await settle(1); const e = performance.now(); u.destroy(); if (i >= 5) { init.push(m - s0); first.push(e - s0); } }
    r.initCpu_lineOfCloses = stats(init); r.initToFirstFrame = stats(first);
    const u = new U(opts, [xs.slice(), ys.slice()], host); await settle();
    let k = 0; r.liveUpdate_openCandleRevision_setData = time(() => { k++; const d = u.data; d[1][d[1].length - 1] = last.c + (k % 5); u.setData(d, false); }, 200);
    let nb = 0; r.liveUpdate_newBucket_setData = time(() => { nb++; const d = u.data; u.setData([[...d[0], last.t / 1000 + nb * 60], [...d[1], last.c]], false); }, 20);
    let cr = 0; r.correction_setData = time(() => { cr++; const d = u.data; d[1][Math.floor(n / 2)] += (cr % 2 ? 1 : -1); u.setData(d, false); });
    const t1 = xs[n - 1], span = 120 * 60;
    u.setScale("x", { min: t1 - span, max: t1 }); await settle();
    r.panFrames_120candles = await frameLoop(i => u.setScale("x", { min: t1 - span - (i + 1) * 120, max: t1 - (i + 1) * 120 }));
    r.zoomFrames = await frameLoop(i => { const w = i % 20 < 10 ? span * 1.25 ** (i % 10) : span * 1.25 ** (10 - (i % 10)); u.setScale("x", { min: t1 - w, max: t1 }); });
    r.panFrames_fullDataset = await frameLoop(i => u.setScale("x", { min: xs[0] + (i % 2) * 60, max: t1 + (i % 2) * 60 }), 60);
    u.destroy(); results.sizes[n] = r;
  }
}

await (lib === "lwc" ? lwc() : uplot());
window.__results = results; document.body.dataset.done = "1";
