// Terminal UI verification (desktop, tablet, phone) against the built relay in live mode on loopback.
// Credentials come from the caller's environment and are never printed; logs hold states and counts, never prices.
// Screenshots DO show Twelve Data prices: keep <outdir> outside the repository.
//   TWELVE_DATA_API_KEY=... TWELVE_DATA_ALLOWED_SYMBOL=BTC/USD node bench/ui-verify.mjs <outdir>
import { chromium, devices } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
const out = process.argv[2] ?? "."; const KEY = process.env.TWELVE_DATA_API_KEY ?? "";
if (KEY.length < 16) { console.error("TWELVE_DATA_API_KEY missing from the environment"); process.exit(2); }
const PORT = 4179, BASE = `http://127.0.0.1:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.writeFileSync(`${out}/ui-verify.txt`, "");
const log = (...a) => { const line = a.map(x => typeof x === "string" ? x : JSON.stringify(x)).join(" "); console.log(line); fs.appendFileSync(`${out}/ui-verify.txt`, line + "\n"); };
let leaks = 0;
const relay = spawn("node", ["dist/server/server.js"], { env: { PATH: process.env.PATH, HOST: "127.0.0.1", PORT: String(PORT), TWELVE_DATA_API_KEY: KEY, TWELVE_DATA_ALLOWED_SYMBOL: process.env.TWELVE_DATA_ALLOWED_SYMBOL ?? "BTC/USD", TWELVE_DATA_REST_CREDITS_PER_MINUTE: process.env.TWELVE_DATA_REST_CREDITS_PER_MINUTE ?? "", PULSECHART_LIVE_ENABLED: "1" }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((ok, fail) => { let o = ""; relay.stdout.on("data", d => { o += d; if (o.includes("relay on")) ok(); }); relay.on("exit", () => fail(new Error(o))); });
const diag = async () => JSON.parse(await (await fetch(`${BASE}/api/diagnostics`)).text());
const browser = await chromium.launch();

async function open(name, options) {
  const ctx = await browser.newContext(options); const page = await ctx.newPage(); const errors = [];
  page.on("pageerror", e => errors.push(e.message)); page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", r => { if ((r.url() + JSON.stringify(r.headers())).includes(KEY)) leaks++; });
  page.on("response", async r => { if (!r.url().includes("/api/events") && (await r.text().catch(() => "")).includes(KEY)) leaks++; });
  await page.goto(BASE);
  await page.waitForFunction(() => document.querySelector("#mode-badge")?.textContent === "LIVE" && !/—/.test(document.querySelector("#last-price")?.textContent ?? "—"), null, { timeout: 60_000 });
  log(`${name}: live; toolbar symbol`, await page.textContent("#symbol"), "| price shown:", !/—/.test(await page.textContent("#last-price")), "| change shown:", (await page.textContent("#last-change")).length > 0);
  return { ctx, page, errors };
}
const layout = page => page.evaluate(() => {
  const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), x: Math.round(b.x), y: Math.round(b.y), visible: getComputedStyle(e).display !== "none" && b.width > 0 }; };
  return { viewport: [innerWidth, innerHeight], pageScrolls: document.documentElement.scrollHeight > innerHeight + 1, toolbar: r(".toolbar"), toolbarScrollable: (() => { const t = document.querySelector(".toolbar"); return t.scrollWidth > t.clientWidth; })(), chart: r("#chart"), inspector: r("#inspector"), statusbar: r(".statusbar") };
});
const canvasBg = page => page.evaluate(() => { const c = document.querySelector("#chart canvas"); const ctx = c.getContext("2d"); const d = ctx.getImageData(3, 3, 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; });
const kv = (page, sel) => page.evaluate(s => Object.fromEntries([...document.querySelectorAll(`${s} > div`)].map(d => [d.querySelector("dt").textContent, d.querySelector("dd").textContent])), sel);

try {
  // ---------- desktop 1440×900 ----------
  {
    const { ctx, page, errors } = await open("desktop 1440x900", { viewport: { width: 1440, height: 900 }, acceptDownloads: true });
    const L = await layout(page);
    log("  layout:", { pageScrolls: L.pageScrolls, toolbarH: L.toolbar.h, chart: [L.chart.w, L.chart.h], chartShareOfViewport: +(L.chart.w * L.chart.h / (1440 * 900)).toFixed(2), inspectorW: L.inspector.w, statusbarH: L.statusbar.h });
    log("  theme default:", await page.getAttribute("html", "data-theme"), "| canvas background:", await canvasBg(page));
    await page.screenshot({ path: `${out}/terminal-desktop-light.png` });
    // Overview, then crosshair / OHLC strip
    const ov = await kv(page, "#overview"); log("  overview keys:", Object.keys(ov), "| connection:", ov["Connection"], "| candles 1m:", ov["Candles (1m)"]);
    const box = await page.locator("#chart").boundingBox();
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4); await sleep(200);
    log("  crosshair: indicator active", await page.locator("#inspect-indicator.active").count() === 1, "| OHLC flag:", await page.textContent("#ohlc-flag"), "| volume field:", await page.textContent("#ohlc-v"));
    await page.mouse.move(box.x + box.width * 0.5, box.y - 60); await sleep(200);
    log("  crosshair cleared: indicator active", await page.locator("#inspect-indicator.active").count() === 1, "| OHLC flag:", await page.textContent("#ohlc-flag"));
    // Floating tooltip: count opaque overlay pixels in boxes right/left of the pointer (canvas CSS px -> device px).
    const ink = (x0, y0, w, h) => page.evaluate(([x0, y0, w, h]) => { const c = document.querySelectorAll("#chart canvas")[1], r = c.getBoundingClientRect(), k = c.width / r.width; const d = c.getContext("2d").getImageData(Math.round(x0 * k), Math.round(y0 * k), Math.round(w * k), Math.round(h * k)).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; }, [x0, y0, w, h]);
    const px = box.width * 0.4, py = 120; await page.mouse.move(box.x + px, box.y + py); await sleep(200);
    log("  tooltip near pointer: right side ink", await ink(px + 20, py + 20, 150, 100) > 2000, "| left side ink", await ink(px - 170, py + 20, 150, 100) > 2000);
    const plotBottom = 10 + (box.height - 26 - (Math.max(40, Math.floor(box.height * .2)) + 22)), ex = box.width - 140, ey = plotBottom - 30; /* inside the price plot, near its bottom-right corner */ await page.mouse.move(box.x + ex, box.y + ey); await sleep(200);
    log("  tooltip near right edge flips left: ink left of pointer", await ink(ex - 196, ey + 20, 170, 120) > 2000, "| ink right of pointer", await ink(ex + 20, ey + 20, 60, 120) > 2000);
    await page.mouse.move(box.x + px, box.y + py); await sleep(150); await page.screenshot({ path: `${out}/crosshair-tooltip.png` });
    // Volume panel toggle: hiding it gives the price plot more height (price-axis labels move).
    const vh = async () => page.evaluate(() => document.querySelector("#volume-toggle").getAttribute("aria-pressed"));
    await page.click("#volume-toggle"); await sleep(200); const hidden = await vh(); await page.screenshot({ path: `${out}/volume-hidden.png` }); await page.click("#volume-toggle"); await sleep(200);
    log("  volume toggle: hidden pressed=", hidden, "| restored pressed=", await vh(), "| overview volume:", (await kv(page, "#overview"))["Volume"]);
    await page.mouse.move(box.x + box.width * 0.5, box.y - 60); await sleep(150);
    log("  pointer left chart: tooltip ink", await ink(px + 20, py + 20, 150, 100) > 2000);
    // Range selection + range tab
    await page.click("#range-tool"); await page.mouse.move(box.x + box.width * 0.35, box.y + 200); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.75, box.y + 200, { steps: 8 }); await page.mouse.up();
    await page.click("#tab-range"); const range = await kv(page, "#range-summary");
    log("  range tab:", { keys: Object.keys(range), candles: range["Candles"], duration: range["Duration"], status: range["Status"], volume: range["Volume"], warnings: await page.locator("#range-warnings li").count() });
    // Integrity tab + overlay sync between toolbar and panel
    await page.click("#tab-integrity"); await page.check("#integrity-overlay");
    log("  integrity overlay: toolbar pressed", await page.getAttribute("#integrity-toggle", "aria-pressed"), "| panel checked", await page.isChecked("#integrity-overlay"));
    await page.click("#integrity-toggle"); log("  toolbar toggle off -> panel checked", await page.isChecked("#integrity-overlay")); await page.click("#integrity-toggle");
    const ig = await kv(page, "#integrity-summary"); log("  integrity:", { coverage: ig["Coverage"], finalizedExpected: ig["Finalized / expected"], missing: ig["Missing gaps"], reconnects: ig["Reconnects"] });
    // Agent tab + JSON export
    await page.click("#tab-agent"); const meta = await kv(page, "#agent-meta"); const preview = JSON.parse(await page.textContent("#agent-json"));
    log("  agent tab:", { schema: meta["Schema version"], source: meta["Data source"], simulated: meta["Simulated"], calculatedAt: !!meta["Calculated at"], previewSchema: preview.schemaVersion, previewKeys: Object.keys(preview).length });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#json-download")]); await dl.saveAs(`${out}/ui-export.json`);
    const exported = JSON.parse(fs.readFileSync(`${out}/ui-export.json`, "utf8")); log("  download: schemaVersion", exported.schemaVersion, "simulated", exported.simulated, "| equals preview keys:", Object.keys(exported).length === Object.keys(preview).length);
    // Keyboard tab navigation
    await page.focus("#tab-agent"); await page.keyboard.press("ArrowRight"); log("  ArrowRight from Agent Data selects:", await page.evaluate(() => document.querySelector("[role=tab][aria-selected=true]").id));
    await page.screenshot({ path: `${out}/terminal-desktop-range.png` });
    // Theme switch must keep data, viewport, selection and timeframe
    await page.click("[data-timeframe='5m']"); await page.waitForFunction(() => document.querySelector("#viewport").textContent.includes("· 5m ·")); await sleep(300);
    const before = { view: await page.textContent("#viewport"), range: (await kv(page, "#range-summary"))["Range (UTC)"], candles: await page.textContent("#candle-count"), badge: await page.textContent("#mode-badge"), streams: (await diag()).streams };
    await page.click("#theme-toggle"); await sleep(300);
    const after = { view: await page.textContent("#viewport"), range: (await kv(page, "#range-summary"))["Range (UTC)"], candles: await page.textContent("#candle-count"), badge: await page.textContent("#mode-badge"), streams: (await diag()).streams };
    log("  theme -> dark:", await page.getAttribute("html", "data-theme"), "| canvas background:", await canvasBg(page), "| viewport/selection/candles/badge/streams preserved:", JSON.stringify(before) === JSON.stringify(after));
    await page.click("#tab-overview"); await page.screenshot({ path: `${out}/terminal-desktop-dark.png` });
    await page.reload(); await page.waitForFunction(() => document.querySelector("#mode-badge")?.textContent === "LIVE", null, { timeout: 60_000 });
    log("  theme persisted across reload:", await page.getAttribute("html", "data-theme")); await page.click("#theme-toggle");
    // Collapse / expand inspector
    await page.click("#inspector-toggle"); await sleep(300); const c1 = await layout(page);
    await page.click("#inspector-toggle"); await sleep(300); const c2 = await layout(page);
    log("  inspector collapse: visible", c1.inspector.visible, "chart width", c1.chart.w, "| expand: visible", c2.inspector.visible, "chart width", c2.chart.w);
    // Historical navigation while live
    const held = async () => Number((await page.textContent("#history-status")).match(/History (\d+)/)[1]); const h0 = await held();
    for (let i = 0; i < 40 && (await held()) < h0 + 1000; i++) { await page.mouse.move(box.x + 60, box.y + 150); await page.mouse.down(); await page.mouse.move(box.x + box.width - 60, box.y + 150, { steps: 5 }); await page.mouse.up(); await sleep(250); }
    await sleep(1500); log("  pan back: held before", h0, "after", await held(), "|", (await page.textContent("#history-status")).replace(/from .*?UTC/, "from …"), "|", (await page.textContent("#viewport")).replace(/View .*? UTC · /, ""));
    log("  desktop errors:", errors.length, errors.slice(0, 3));
    await ctx.close(); await sleep(800); log("  after context close, streams:", (await diag()).streams);
  }
  // ---------- tablet 1024×768 (portrait-ish landscape iPad) ----------
  {
    const { ctx, page, errors } = await open("tablet 1024x768", { viewport: { width: 1024, height: 768 }, hasTouch: true });
    const L = await layout(page); log("  layout:", { pageScrolls: L.pageScrolls, chart: [L.chart.w, L.chart.h], inspectorOpen: L.inspector.visible, toolbarScrollable: L.toolbarScrollable });
    await page.click("#inspector-toggle"); await sleep(300); const L2 = await layout(page);
    log("  inspector opened as overlay:", L2.inspector.visible, "width", L2.inspector.w, "| chart width unchanged:", L2.chart.w === L.chart.w);
    await page.screenshot({ path: `${out}/terminal-tablet.png` }); await page.click("#inspector-toggle");
    log("  tablet errors:", errors.length); await ctx.close();
  }
  // ---------- phone (Pixel 7 emulation: touch, DPR 2.6) ----------
  {
    const { ctx, page, errors } = await open("phone Pixel 7", { ...devices["Pixel 7"] });
    const L = await layout(page); log("  layout:", { viewport: L.viewport, pageScrolls: L.pageScrolls, chart: [L.chart.w, L.chart.h], chartFullWidth: L.chart.w === L.viewport[0], inspectorOpen: L.inspector.visible, toolbarScrollable: L.toolbarScrollable });
    await page.screenshot({ path: `${out}/terminal-mobile.png` });
    const box = await page.locator("#chart").boundingBox(); const cdp = await ctx.newCDPSession(page);
    const touch = async (type, points) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const v0 = await page.textContent("#viewport");
    const y = box.y + box.height * 0.45; await touch("touchStart", [[box.x + 100, y]]); for (let i = 1; i <= 6; i++) await touch("touchMove", [[box.x + 100 + i * 25, y]]); await touch("touchEnd", []); await sleep(300);
    log("  touch pan changed view:", (await page.textContent("#viewport")) !== v0);
    const n0 = (await page.textContent("#viewport")).match(/(\d+) candles/)[1];
    const cx = box.x + box.width / 2; await touch("touchStart", [[cx - 40, y], [cx + 40, y]]); for (let i = 1; i <= 6; i++) await touch("touchMove", [[cx - 40 - i * 12, y], [cx + 40 + i * 12, y]]); await touch("touchEnd", []); await sleep(300);
    log("  pinch zoom candles:", n0, "->", (await page.textContent("#viewport")).match(/(\d+) candles/)[1]);
    await touch("touchStart", [[box.x + box.width * 0.5, y]]); await sleep(150);
    log("  touch inspection: OHLC flag", await page.textContent("#ohlc-flag"), "| indicator active", await page.locator("#inspect-indicator.active").count() === 1);
    await page.screenshot({ path: `${out}/touch-inspection.png` }); await touch("touchEnd", []); await sleep(150);
    log("  touch released: OHLC flag", await page.textContent("#ohlc-flag"));
    await page.tap("#range-tool"); await touch("touchStart", [[box.x + 60, y]]); for (let i = 1; i <= 6; i++) await touch("touchMove", [[box.x + 60 + i * 30, y]]); await touch("touchEnd", []); await sleep(300);
    await page.tap("#inspector-toggle"); await sleep(300); const L2 = await layout(page);
    log("  bottom sheet: visible", L2.inspector.visible, "anchored bottom", L2.inspector.y + L2.inspector.h >= L2.viewport[1] - 2, "height", L2.inspector.h, "of", L2.viewport[1]);
    await page.tap("#tab-range"); const range = await kv(page, "#range-summary"); log("  touch range selection:", { candles: range["Candles"], status: range["Status"] });
    await page.screenshot({ path: `${out}/terminal-mobile-sheet.png` });
    log("  phone errors:", errors.length);
    await page.goto("about:blank"); await sleep(1000); log("  after navigating away, diagnostics:", await diag());
    await ctx.close();
  }
} finally { await browser.close(); relay.kill("SIGTERM"); }
log("credential occurrences in browser requests/responses:", leaks);
