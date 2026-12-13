// Shared benchmark helpers (no dependencies). Loaded before any chart library so rAF can be instrumented.
export const nativeRaf = window.requestAnimationFrame.bind(window);
export const renderLog = []; // durations (ms) of chart-owned rAF callbacks
window.requestAnimationFrame = cb => nativeRaf(ts => { const s = performance.now(); try { cb(ts); } finally { renderLog.push(performance.now() - s); } });

/** Seeded 1m OHLCV, no gaps, last candle open. Same generator for every library. */
export function candles(n, seed = 42, start = Date.UTC(2026, 0, 1)) {
  let s = seed >>> 0, price = 50_000; const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; const out = new Array(n);
  for (let i = 0; i < n; i++) { const o = price, c = o + (rand() - 0.5) * 60; out[i] = { t: start + i * 60_000, o, h: Math.max(o, c) + rand() * 20, l: Math.min(o, c) - rand() * 20, c, v: 1 + rand() * 9, rev: 1, closed: i < n - 1 }; price = c; }
  return out;
}
export function stats(samples) {
  const a = [...samples].sort((x, y) => x - y), q = p => a[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)];
  return { n: a.length, median: +q(0.5).toFixed(4), p95: +q(0.95).toFixed(4), min: +a[0].toFixed(4), max: +a.at(-1).toFixed(4) };
}
/** 5 warmups then `runs` timed calls of fn (synchronous CPU time only). */
export function time(fn, runs = 20, warm = 5) { for (let i = 0; i < warm; i++) fn(i); const out = []; for (let i = 0; i < runs; i++) { const s = performance.now(); fn(i); out.push(performance.now() - s); } return stats(out); }
export const nextFrame = () => new Promise(r => nativeRaf(() => r()));
export async function settle(frames = 3) { for (let i = 0; i < frames; i++) await nextFrame(); }
/** Drive `step(i)` once per displayed frame. Returns presented frame intervals, synchronous step CPU (incl. microtasks queued by the step) and CPU of library-owned rAF callbacks. */
export async function frameLoop(step, frames = 120) {
  await settle(); renderLog.length = 0; const stamps = [], stepLog = [];
  await new Promise(done => { let i = 0; const tick = ts => { stamps.push(ts); if (i >= frames) { done(); return; } const s = performance.now(); step(i++); queueMicrotask(() => stepLog.push(performance.now() - s)); nativeRaf(tick); }; nativeRaf(tick); });
  await settle(2); const intervals = stamps.slice(1).map((t, i) => t - stamps[i]);
  return { frameInterval: stats(intervals.slice(1)), stepCpu: stats(stepLog), renderCpu: renderLog.length ? stats(renderLog) : null, renders: renderLog.length, over16_7ms: intervals.slice(1).filter(x => x > 16.7 * 1.5).length };
}
export function env() { return { userAgent: navigator.userAgent, dpr: devicePixelRatio, viewport: { w: innerWidth, h: innerHeight }, cores: navigator.hardwareConcurrency, deviceMemoryGB: navigator.deviceMemory ?? null, crossOriginIsolated }; }
