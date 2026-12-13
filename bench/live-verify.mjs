// Live-only deployment verification. Starts the built relay (npm run build first) in three configurations and drives
// Chromium. Credentials come from the caller's environment and are never printed; logs record states and counts only,
// never prices. Usage (repo root, playwright-core installed separately):
//   TWELVE_DATA_API_KEY=... TWELVE_DATA_ALLOWED_SYMBOL=BTC/USD node bench/live-verify.mjs <outdir>
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
const out = process.argv[2] ?? "."; const KEY = process.env.TWELVE_DATA_API_KEY ?? "";
if (KEY.length < 16) { console.error("TWELVE_DATA_API_KEY missing from the environment"); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.writeFileSync(`${out}/live-only-verify.txt`, "");
const log = (...a) => { const line = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); console.log(line); fs.appendFileSync(`${out}/live-only-verify.txt`, line + "\n"); };
let leaks = 0; const scan = (where, text) => { if (text && text.includes(KEY)) { leaks++; log("CREDENTIAL FOUND in", where); } };

function start(env) {
  const child = spawn("node", ["dist/server/server.js"], { env: { PATH: process.env.PATH, TWELVE_DATA_API_KEY: KEY, TWELVE_DATA_ALLOWED_SYMBOL: process.env.TWELVE_DATA_ALLOWED_SYMBOL ?? "BTC/USD", TWELVE_DATA_REST_CREDITS_PER_MINUTE: process.env.TWELVE_DATA_REST_CREDITS_PER_MINUTE ?? "", PULSECHART_LIVE_ENABLED: "1", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", d => { output += d; }); child.stderr.on("data", d => { output += d; });
  return { child, output: () => output, ready: new Promise((resolve, reject) => { const t = setInterval(() => { if (output.includes("PulseChart relay on")) { clearInterval(t); resolve(); } if (child.exitCode !== null) { clearInterval(t); reject(new Error(output)); } }, 50); }) };
}
async function stop(relay) { const t0 = Date.now(); relay.child.kill("SIGTERM"); await new Promise(r => relay.child.exitCode !== null ? r() : relay.child.once("exit", r)); return Date.now() - t0; }
const get = async (base, path, init) => { const r = await fetch(base + path, init); const body = init?.method === "HEAD" ? "" : await r.text(); scan(path, body); return { status: r.status, headers: Object.fromEntries(r.headers), body }; };
const stats = page => page.evaluate(sel => Object.fromEntries([...document.querySelectorAll(`${sel} > div`)].map(d => [d.querySelector("dt").textContent, d.querySelector("dd").textContent])), "#integrity-summary");
const rangeStats = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#range-summary > div")].map(d => [d.querySelector("dt").textContent, d.querySelector("dd").textContent])));
const badge = page => page.textContent("#mode-badge");

const browser = await chromium.launch();
try {
  // ---- A. Hosted mode (PORT set, binds 0.0.0.0) WITHOUT public-display authorization ----
  {
    const relay = start({ PORT: "4176" }); await relay.ready; const base = "http://127.0.0.1:4176";
    log("A. hosted, unauthorized:", relay.output().trim());
    log("  /healthz", (await get(base, "/healthz")).status, "| /api/config", (await get(base, "/api/config")).body);
    log("  /api/history", (await get(base, "/api/history?symbol=BTC%2FUSD&timeframe=1m&from=0&to=60000")).status, "| /api/events", (await get(base, "/api/events?symbol=BTC%2FUSD")).status);
    const index = await get(base, "/"); const asset = index.body.match(/\/assets\/[^"]+\.js/)?.[0];
    const a = await get(base, asset);
    log("  GET / ", index.status, index.headers["cache-control"], "| CSP:", index.headers["content-security-policy"] ? "present" : "MISSING", "| HEAD /", (await get(base, "/", { method: "HEAD" })).status);
    log("  asset", a.status, a.headers["content-type"], a.headers["cache-control"], "| traversal", (await get(base, "/..%2f..%2fpackage.json")).status, (await get(base, "/%2e%2e/%2e%2e/.env.example")).status, "| POST", (await get(base, "/api/config", { method: "POST" })).status);
    const page = await browser.newPage(); const errors = []; page.on("pageerror", e => errors.push(e.message));
    await page.goto(base); await page.waitForFunction(() => document.querySelector("#mode-badge")?.textContent === "UNAVAILABLE", null, { timeout: 10_000 });
    log("  page:", await badge(page), "|", await page.textContent("#health"), "| message:", await page.textContent("#chart-message"));
    log("  canvases:", await page.locator("canvas").count(), "| page errors:", errors.length);
    await page.close(); log("  SIGTERM exit ms:", await stop(relay));
  }
  // ---- B. Live, loopback bind (local development) ----
  const env = { HOST: "127.0.0.1", PORT: "4177" }; const base = "http://127.0.0.1:4177";
  let relay = start(env); await relay.ready; log("B. live, loopback:", relay.output().trim());
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage(); const errors = [], urls = new Set();
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => { urls.add(new URL(r.url()).pathname); scan("request " + r.url(), r.url() + JSON.stringify(r.headers())); });
  page.on("response", async r => { if (!r.url().includes("/api/events")) scan("response " + r.url(), await r.text().catch(() => "")); });
  const t0 = Date.now(); await page.goto(base);
  await page.waitForFunction(() => document.querySelector("#mode-badge")?.textContent?.startsWith("LIVE"), null, { timeout: 60_000 });
  log("  LIVE after ms:", Date.now() - t0, "| status:", (await page.textContent("#health")).replace(/\d\d:\d\d:\d\d/g, "hh:mm:ss"));
  log("  integrity:", await stats(page));
  await page.waitForFunction(() => /last update/.test(document.querySelector("#health")?.textContent ?? ""), null, { timeout: 60_000 });
  log("  first tick received; diagnostics:", (await get(base, "/api/diagnostics")).body);
  // Historical depth: counts parsed from the page (history status + viewport text); no prices are logged.
  const depth = async () => { const h = await page.textContent("#history-status"), v = await page.textContent("#viewport"); const m = v.match(/· (\w+) · (\d+) candles · (.*)$/); return { held1m: Number(h.match(/History (\d+)/)?.[1]), visibleCandles: m ? Number(m[2]) : null, timeframe: m?.[1], mode: m?.[3] }; };
  log("  startup history:", await depth(), "| integrity:", await stats(page).then(s => s["Finalized / expected"]));
  // Pan back towards the oldest candle until an older page is merged.
  const chartBox = await page.locator("#chart").boundingBox(); const held0 = (await depth()).held1m; const lastEvent0 = (await stats(page))["Last event"];
  for (let i = 0; i < 40 && (await depth()).held1m < held0 + 1000; i++) { await page.mouse.move(chartBox.x + 100, chartBox.y + 150); await page.mouse.down(); await page.mouse.move(chartBox.x + chartBox.width - 100, chartBox.y + 150, { steps: 6 }); await page.mouse.up(); await sleep(250); }
  await sleep(2000); log("  after panning back:", await depth());
  await page.waitForFunction(e => { const d = [...document.querySelectorAll("#integrity-summary > div")].find(x => x.querySelector("dt").textContent === "Last event"); return d && d.querySelector("dd").textContent !== e; }, lastEvent0, { timeout: 90_000 }).then(() => log("  live ticks kept arriving while panned back: true")).catch(() => log("  live ticks kept arriving while panned back: false (no new event in 90 s)"));
  log("  integrity after paging:", await stats(page).then(s => ({ finalizedExpected: s["Finalized / expected"], coverage: s["Coverage"], missing: s["Missing gaps"], corrections: s["Corrections"] })));
  await page.click("#go-live");
  for (const tf of ["5m", "15m", "1h"]) { await page.click(`[data-timeframe='${tf}']`); await page.waitForFunction(t => document.querySelector("#viewport")?.textContent?.includes(`· ${t} · `), tf, { timeout: 60_000 }); await sleep(500); log(`  ${tf}:`, await depth()); }
  await page.click("[data-timeframe='1m']"); await sleep(500); log("  back to 1m:", await depth());
  // Smart Range Intelligence on live history
  await page.click("#integrity-toggle"); await page.click("#range-tool");
  const box = await page.locator("#chart").boundingBox();
  await page.mouse.move(box.x + box.width * 0.4, box.y + 150); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.8, box.y + 150, { steps: 8 }); await page.mouse.up();
  const r0 = await rangeStats(page);
  log("  range:", { candles: r0["Candles"], coverage: r0["Coverage"], status: r0["Status"], returnShown: r0["Return"] !== "unavailable", volume: r0["Volume"] }, "| warnings:", await page.locator("#range-warnings li").count());
  await page.click("#tab-agent");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#json-download")]);
  const file = `${out}/live-range-export.json`; await download.saveAs(file); const snap = JSON.parse(fs.readFileSync(file, "utf8")); scan("export", JSON.stringify(snap));
  log("  export: schemaVersion", snap.schemaVersion, "| source", snap.source, "| simulated", snap.simulated, "| keys", Object.keys(snap).length);
  for (const tf of ["5m", "15m", "1h", "1m"]) await page.click(`[data-timeframe='${tf}']`);
  log("  selection kept across timeframes:", (await rangeStats(page))["Range (UTC)"] === r0["Range (UTC)"]);
  // History cache: identical minute-aligned windows are served from cache
  const now = Date.now(), q = `/api/history?symbol=BTC%2FUSD&timeframe=1m&from=${now - 3_600_000}&to=${now - 120_000}`;
  const h1 = await get(base, q), h2 = await get(base, q);
  log("  history x2:", h1.status, h2.status, "same body:", h1.body === h2.body, "| cachedHistory:", JSON.parse((await get(base, "/api/diagnostics")).body).cachedHistory);
  // Per-address stream cap (default 4; the page holds one)
  const aborts = [], codes = [];
  for (let i = 0; i < 4; i++) { const c = new AbortController(); aborts.push(c); const r = await fetch(`${base}/api/events?symbol=BTC%2FUSD`, { signal: c.signal }); codes.push(r.status); if (r.status !== 200) await r.text(); }
  log("  extra streams from same address:", codes, "| diagnostics streams:", JSON.parse((await get(base, "/api/diagnostics")).body).streams);
  for (const c of aborts) c.abort(); await sleep(500);
  log("  after closing extras, streams:", JSON.parse((await get(base, "/api/diagnostics")).body).streams);
  // Outage: SIGTERM (graceful), stay down past a minute boundary, restart, observe reconnect + backfill
  log("  SIGTERM exit ms:", await stop(relay)); await sleep(2000);
  log("  during outage:", await badge(page), "|", (await page.textContent("#health")).replace(/\d\d:\d\d:\d\d/g, "hh:mm:ss"));
  await sleep(66_000); relay = start(env); await relay.ready;
  const seen = new Set(); const t1 = Date.now();
  while (Date.now() - t1 < 30_000) { const s = await stats(page); seen.add(`backfilling ${s["Backfilling"]} / reconnects ${s["Reconnects"]}`); await sleep(100); }
  log("  recovery states:", [...seen]);
  const s1 = await stats(page); log("  after recovery:", await badge(page), "| integrity:", { connection: s1["Connection"], coverage: s1["Coverage"], missing: s1["Missing gaps"], filled: s1["Filled"], corrections: s1["Corrections"], reconnects: s1["Reconnects"] });
  await page.screenshot({ path: `${out}/live-only-recovered.png` });
  // Cleanup
  await page.reload(); await page.waitForFunction(() => document.querySelector("#mode-badge")?.textContent?.startsWith("LIVE"), null, { timeout: 60_000 }); await sleep(1000);
  log("  after reload, diagnostics:", (await get(base, "/api/diagnostics")).body);
  await page.goto("about:blank"); await sleep(1500);
  log("  after navigation away, diagnostics:", (await get(base, "/api/diagnostics")).body);
  log("  same-origin paths requested:", [...urls].filter(p => p !== "blank").sort(), "| page errors:", errors.length);
  await ctx.close(); log("  SIGTERM exit ms:", await stop(relay));
  // ---- C. Hosted mode WITH authorization flag: the gate opens (config only; no stream is opened) ----
  relay = start({ PORT: "4178", PULSECHART_PUBLIC_LIVE_AUTHORIZED: "1" }); await relay.ready;
  log("C. hosted, authorized:", relay.output().trim(), "| /api/config", (await get("http://127.0.0.1:4178", "/api/config")).body);
  log("  SIGTERM exit ms:", await stop(relay));
} finally { await browser.close(); }
log("credential occurrences in browser requests, responses, API bodies and export:", leaks);
