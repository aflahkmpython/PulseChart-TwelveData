// Phase 6 Local Live + lifecycle verification. Starts/stops/restarts the localhost relay itself (credentials stay in
// .env.local, read only by the relay process) and drives Chromium. Usage (repo root, after npm run build):
//   node bench/live-verify.mjs <outdir>        (needs playwright-core; port 4175)
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
const out = process.argv[2] ?? "."; const PORT = 4175, BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => { const line = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); console.log(line); fs.appendFileSync(`${out}/live-verify.log`, line + "\n"); };
let relay;
async function startRelay() {
  relay = spawn("node", ["dist/server/server.js"], { env: { ...process.env, PULSECHART_LOCAL_LIVE: "1", PULSECHART_PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((res, rej) => { relay.stdout.on("data", d => { if (String(d).includes("relay on")) res(); }); relay.on("exit", c => rej(new Error("relay exited " + c))); });
}
async function stopRelay() { const r = relay; relay = undefined; r.kill("SIGTERM"); await new Promise(res => r.on("exit", res)); }
const diag = async () => (await fetch(`${BASE}/api/diagnostics`)).json();
async function waitDiag(pred, ms = 8000) { const end = Date.now() + ms; let d; while (Date.now() < end) { d = await diag(); if (pred(d)) return { ok: true, d }; await sleep(150); } return { ok: false, d }; }

fs.writeFileSync(`${out}/live-verify.log`, "");
await startRelay(); log("relay started", await diag());
const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); const page = await ctx.newPage();
const errors = [], consoleErrors = []; page.on("pageerror", e => errors.push(String(e))); page.on("console", m => { if (m.type() === "error") consoleErrors.push(m.text()); });
const text = s => page.locator(s).innerText().then(t => t.replace(/\s+/g, " "));
try {
  await page.goto(BASE); await page.waitForFunction(() => !document.querySelector("#mode-live").disabled, null, { timeout: 8000 });
  log("simulation start, diagnostics:", await diag());
  await page.click("#mode-live"); await page.waitForFunction(() => document.querySelector("#mode-badge").textContent.includes("LIVE"));
  await sleep(4000);
  log("live badge:", await text("#mode-badge"), "| feed:", await text("#health"));
  log("live diagnostics (expect 1 stream, socket 1 symbol, 1 connection):", await diag());
  await page.click("#integrity-toggle");
  log("integrity:", await text("#integrity-summary"));
  // Real-data range selection over the last ~40 minutes.
  await page.click("#range-tool"); const box = await page.locator("#chart canvas").first().boundingBox();
  await page.mouse.move(box.x + box.width * 0.55, box.y + 120); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.995, box.y + 120, { steps: 6 }); await page.mouse.up(); await page.click("#range-tool");
  const r0 = await text("#range-summary"); log("range on real history:", r0, "| warnings:", await text("#range-warnings"));
  await page.mouse.move(box.x + box.width * 0.7, box.y + 200); log("inspection:", await text("#inspection"));
  // Live updates while the selection exists: sample the feed for 70 s (crosses at least one 1m boundary).
  const feedSamples = new Set(), view0 = await text("#viewport"); let analyticsChanges = 0, prevRange = r0;
  for (let i = 0; i < 70; i++) { await sleep(1000); feedSamples.add(await text("#health")); const r = await text("#range-summary"); if (r !== prevRange) { analyticsChanges++; prevRange = r; } }
  log("distinct feed status strings in 70 s:", feedSamples.size, "| analytics panel changes:", analyticsChanges, "| viewport before/after:", view0, "->", await text("#viewport"));
  log("integrity after 70 s:", await text("#integrity-summary"));
  await page.screenshot({ path: `${out}/phase6-local-live.png` });
  // Timeframe switching keeps the UTC selection.
  const sel0 = (await text("#range-summary")).match(/RANGE \(UTC\) (\S+ \S+ → \S+)/i)?.[1];
  for (const tf of ["5m", "15m", "1h", "1m"]) await page.click(`[data-timeframe='${tf}']`);
  log("selection before/after timeframe cycle:", sel0, "->", (await text("#range-summary")).match(/RANGE \(UTC\) (\S+ \S+ → \S+)/i)?.[1]);
  // Disconnect: stop the relay; browser must report a disconnection, not missing candles.
  await stopRelay(); await sleep(3000);
  log("relay stopped -> feed:", await text("#health"), "| integrity:", await text("#integrity-summary"));
  // Hold the outage for 70 s so at least one full minute of ticks is missed, then restart and watch states every 100 ms.
  await sleep(67_000); await startRelay();
  const states = new Set(); const t0 = Date.now();
  while (Date.now() - t0 < 25_000) { const s = await text("#integrity-summary"); states.add((s.match(/BACKFILLING (\d+)/i)?.[1] ?? "?") + "/" + (s.match(/RECONNECTS (\d+)/i)?.[1] ?? "?")); await sleep(100); }
  log("backfilling/reconnects values observed during recovery:", [...states]);
  log("after recovery feed:", await text("#health"), "| integrity:", await text("#integrity-summary"));
  await page.screenshot({ path: `${out}/phase6-live-recovered.png` });
  log("diagnostics after reconnect (expect 1 stream):", await diag());
  // Repeated Simulation <-> Local Live switching: relay must not accumulate streams or socket subscriptions.
  for (let i = 0; i < 3; i++) {
    await page.click("#mode-mock"); const a = await waitDiag(d => d.streams === 0 && d.symbols === 0);
    await page.click("#mode-live"); const b = await waitDiag(d => d.streams === 1 && d.symbols === 1);
    log(`switch cycle ${i + 1}: sim->`, a.d, a.ok ? "OK" : "TIMEOUT", "| live->", b.d, b.ok ? "OK" : "TIMEOUT");
  }
  // Reload while live: old stream must close; the page restarts in Simulation.
  await page.reload(); const rl = await waitDiag(d => d.streams === 0 && d.symbols === 0); log("after reload while live:", rl.d, rl.ok ? "OK" : "TIMEOUT");
  // Real navigation away while live (pagehide path), then back (bfcache / pageshow handling).
  await page.waitForFunction(() => !document.querySelector("#mode-live").disabled); await page.click("#mode-live"); await waitDiag(d => d.streams === 1);
  await page.goto("about:blank"); const nav = await waitDiag(d => d.streams === 0 && d.symbols === 0 && d.connections === 0, 10_000);
  log("after real navigation to about:blank:", nav.d, nav.ok ? "OK" : "TIMEOUT");
  await page.goto(BASE); await page.waitForFunction(() => !document.querySelector("#mode-live").disabled); await page.click("#mode-live"); await waitDiag(d => d.streams === 1);
  await page.goto(`${BASE}/api/config`); const away = await waitDiag(d => d.streams === 0, 10_000);
  await page.goBack(); await sleep(1500);
  log("navigate to same-origin page:", away.d, away.ok ? "OK" : "TIMEOUT", "| after back:", await text("#mode-badge"), "| canvases:", await page.locator("#chart canvas").count(), "| streams:", (await diag()).streams);
  log("page exceptions:", errors, "| console errors (count by text):", Object.entries(consoleErrors.reduce((m, e) => (m[e] = (m[e] ?? 0) + 1, m), {})));
} finally {
  await browser.close(); const end = await waitDiag(d => d.streams === 0 && d.symbols === 0 && d.connections === 0, 8000); log("after browser close:", end.d, end.ok ? "OK" : "TIMEOUT");
  if (relay) await stopRelay(); log("relay stopped");
}
