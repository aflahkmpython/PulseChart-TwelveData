// Memory/retention harness. The driver (bench/memory-run.mjs) calls these phases and reads heap over CDP after forced GC.
const { createChart, MockFeed, LiveChartController } = await import("/dist/lib/pulsechart.min.js");
const host = document.querySelector("#chart"), MIN = 60_000, SYMBOL = "BTC/USD";
const start = Date.UTC(2026, 0, 1);
let chart, feed, controller, simulatedNow = start;
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
window.phases = {
  async load50k() {
    chart = createChart(host, { symbol: SYMBOL, maxCandles: 50_000 });
    feed = MockFeed.generated(SYMBOL, start, 50_000, 42);
    simulatedNow = start + 50_000 * MIN;
    controller = new LiveChartController(chart, feed, SYMBOL, () => {}, () => true, () => simulatedNow);
    await controller.start(start, simulatedNow); await frame();
    return chart.getDataHealth().expectedCandles;
  },
  // Sustained stream: `ticks` simulated 1 Hz ticks (60 per new 1m bucket), with periodic duplicates and chaos.
  async stream(ticks) {
    for (let i = 0; i < ticks; i++) {
      simulatedNow += 1000; const tick = feed.nextTick(SYMBOL, simulatedNow); feed.emit(SYMBOL, { kind: "tick", tick });
      if (i % 97 === 0) feed.emit(SYMBOL, { kind: "tick", tick });              // duplicate
      if (i % 5000 === 0) { feed.emit(SYMBOL, { kind: "disconnect" }); feed.emit(SYMBOL, { kind: "reconnect" }); }
      if (i % 2000 === 0) await frame();
    }
    await frame();
    const h = chart.getDataHealth();
    return { events: h.events.length, gaps: h.gaps.length, duplicates: h.duplicateEvents, reconnects: h.reconnects, finalizedCandles: h.availableCandles, expected: h.expectedCandles };
  },
  teardown() { controller.destroy(); chart.destroy(); controller = chart = feed = undefined; return true; },
  async cycles(n) {
    for (let i = 0; i < n; i++) {
      const c = createChart(host, { symbol: SYMBOL }); const f = MockFeed.generated(SYMBOL, start, 2_000, i);
      const ctl = new LiveChartController(c, f, SYMBOL, () => {}, () => true, () => start + 2_000 * MIN);
      await ctl.start(start, start + 2_000 * MIN); c.setRangeSelection({ from: start, to: start + 600 * MIN }); c.setIntegrityVisible(true); c.onIntegrityChange(() => {});
      f.emit(SYMBOL, { kind: "tick", tick: f.nextTick(SYMBOL, start + 2_000 * MIN + 1) }); await frame();
      ctl.destroy(); c.destroy();
    }
    return host.childElementCount;
  }
};
document.body.dataset.ready = "1";
