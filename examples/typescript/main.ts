// Independent TypeScript consumer: imports only the public package entry ("pulsechart"), never src/.
import { createChart, type Candle, type Timeframe, type RangeAnalytics, type DataHealth, type AnalyticalSnapshot, type PulseChart } from "pulsechart";

const MINUTE = 60_000;
const start = Math.floor(Date.now() / MINUTE) * MINUTE - 299 * MINUTE;
let seed = 11, price = 250;
const rand = (): number => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
const history: Candle[] = [];
for (let i = 0; i < 300; i++) {
  if (i === 120) continue; // a gap the library should report as missing
  const o = price, c = o + (rand() - 0.5) * 3;
  history.push({ t: start + i * MINUTE, o, h: Math.max(o, c) + rand(), l: Math.min(o, c) - rand(), c, v: i % 40 === 0 ? null : 50 + rand() * 20, rev: 1, closed: i < 299 });
  price = c;
}

const container = document.querySelector<HTMLElement>("#chart");
if (!container) throw new Error("missing #chart");
const chart: PulseChart = createChart(container, { symbol: "TS-DEMO", timeframe: "1m", expectedSession: () => true });
chart.setHistory(history);

const counts = { viewport: 0, range: 0, integrity: 0, crosshair: 0 };
const unsubscribe = [
  chart.on("viewport", () => { counts.viewport++; }),
  chart.on("crosshair", () => { counts.crosshair++; }),
  chart.onRangeChange(() => { counts.range++; }),
  chart.onIntegrityChange((_h: DataHealth) => { counts.integrity++; }),
];

const open = history[history.length - 1]!;
let rev = 1;
const live = window.setInterval(() => { rev++; const c = open.c + (rand() - 0.5); chart.pushUpdate({ ...open, h: Math.max(open.h, c), l: Math.min(open.l, c), c, rev }); }, 500);

const timeframes: readonly Timeframe[] = ["1m", "5m", "15m", "1h"];
for (const tf of timeframes) chart.setTimeframe(tf);
chart.setTimeframe("15m");
container.style.height = "300px"; chart.resize();

chart.setRangeSelection({ from: start + 60 * MINUTE, to: start + 180 * MINUTE });
const analytics: RangeAnalytics | null = chart.getRangeAnalytics();
const snapshot: AnalyticalSnapshot | null = chart.exportSnapshot({ source: "typescript example", simulated: true });

window.setTimeout(() => {
  const health = chart.getDataHealth();
  const result = {
    state: "ok",
    timeframe: chart.getViewport().timeframe,
    range: analytics && { available: analytics.availableCandles, expected: analytics.expectedCandles, coverage: analytics.coveragePercent, missing: analytics.missingIntervals.map(g => g.state), volume: analytics.totalVolume, complete: analytics.complete },
    health: { coverage: health.coveragePercent, missingGaps: health.gaps.filter(g => g.state === "missing").length },
    snapshotKeys: snapshot ? Object.keys(snapshot).length : 0,
    events: { ...counts },
  };
  window.clearInterval(live);
  for (const off of unsubscribe) off();
  chart.destroy();
  chart.destroy(); // idempotent
  const out = document.querySelector("#out");
  if (out) out.textContent = JSON.stringify({ ...result, destroyed: true }, null, 2);
  document.body.dataset.state = "ok";
}, 1200);
