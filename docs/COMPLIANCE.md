# Requirement-to-test traceability

Status (Phase 6 final, 2026-12-13): final audit below. PASS requires recorded evidence; PARTIAL, BLOCKED and NOT RUN remain visible. No organizer acceptance implied.

| ID | Challenge requirement | Phase | Planned verification | Status |
|---|---|---|---|---|
| R01 | Own chart engine; no third-party charting | 0,2,6 | Dependency/import and shipped bundle audit; inspect native rendering | PASS — native Canvas renderer; empty runtime deps; packed tarball contains only PulseChart files |
| R02 | Lean modular project; no heavy framework or bloated build | 0,6 | Dependency audit, build size, module review | PASS — zero runtime deps; 46,592 B minified (14,650 B gzip-9); dev-only Vite/Vitest |
| R03 | Historical data then live WebSocket (~1 Hz per symbol) | 4,6 | Initial history/live race, multi-symbol feed test, actual provider smoke test | PASS (local) — Local Live history + live verified in Phases 4 and 6; public live display not authorized |
| R04 | No flicker/layout jumps | 2,4,6 | Browser frame capture and stable plot/viewport checks during live updates | PARTIAL — stable layout, 0 slow frames, viewport stable in live runs; no pixel-level blank-frame analysis |
| R05 | No memory leaks; cleanup all listeners/loops/timers | 0,6 | Repeated init/destroy, resource counts, heap trend, idle and post-destroy frame checks | PASS (scoped) — lifecycle tests, relay counts to 0 after destroy/reload/navigation, CDP heap plateau; not proof of no leaks |
| R06 | Clean time/price scaling | 1,2,6 | Round trips, empty/flat/single series, tick and clipping tests | PASS — core tests + browser screenshots; empty/flat/single handled; axis label collision fixed |
| R07 | Pan and zoom | 3,6 | Anchored zoom, bounds, historical viewport and gesture tests | PASS — Node tests, mouse/wheel/API browser runs, emulated pinch |
| R08 | Crosshair and hover inspection | 3,6 | Hit testing, OHLC/time readout and overlay tests | PASS — Phase 3 + Local Live inspection readout |
| R09 | Timeframe switching | 1,3,6 | UTC OHLCV buckets, partial/missing intervals and preserved anchor | PASS — core aggregation tests; selection/anchor preserved across 5m/15m/1h/1m in browser |
| R10 | Reconnect and missing intervals | 4,6 | Fault injection, bounded retry, backfill, known closures vs unknown gaps | PASS — real relay outage → reconnect, backfill, provider gap shown as missing; mock chaos; closures vs unknown |
| R11 | Duplicate/out-of-order updates | 1,4,6 | Repeated snapshots, stale revisions, late insertion, volume reconciliation | PASS — duplicate/late/out-of-order tests and browser counts; minute-resolution provider timestamp limit documented |
| R12 | Separate state/data/math/rendering; no DOM coupling | 0,1,2,6 | Node-only core tests, import boundary audit, portable render fixtures | PASS — Node-only core tests; packed package imported in plain Node |
| R13 | Clear init/series/history/update/resize/destroy API | 0–6 | Black-box integration using built package, no private imports | PASS — docs/api.md; packed TS consumer + examples use only public artifact |
| R14 | Web contexts: TS, vanilla JS, embedded views | 6 | Independent TS and plain JS examples, iframe/WebView-compatible smoke check; record actual environments | PASS (Chromium) — TS, vanilla JS and sandboxed-iframe examples; other browsers/native WebViews NOT RUN |
| R15 | Touch and mobile support | 3,6 | Pan, pinch, resize, pointer cancellation; device or emulation evidence | PARTIAL — emulated touch/pinch/range on 390×844 DPR 3; physical device NOT RUN |
| R16 | Consistent scales/candles across pan/zoom/resize/timeframe | 1,3,6 | Cross-operation coordinate and viewport fixtures | PASS — fixtures + browser zoom/pan/resize/timeframe with fixed UTC selection |
| R17 | Explicit portable data and update rules for Flutter | 1,6 | Schema/math documentation, deterministic cross-language fixtures and Dart port notes | PARTIAL — portable contracts and Dart mapping documented; no Dart port or cross-language fixtures run |
| R18 | Research seven named tools before build | 0 | Dated source references and competitor comparison | PASS — docs/research.md (seven tools) |
| R19 | Benchmark and choose focused features based on friction | 0,6 | Isolated comparable experiments, methodology, actual metrics and decisions | PARTIAL — timed comparisons for Lightweight Charts and uPlot; other five documentation-level; friction evidence not from users |
| R20 | At least two useful missing/awkward capabilities | 0,5,6 | Evidence of friction, feature acceptance tests and task-based demo | PASS (functional) — both innovations implemented and verified in Simulation and Local Live; usefulness not user-validated |
| R21 | Friction-free UX and coherent analytical features | 5,6 | User task walkthrough, range/gap correctness, mobile usability check | PARTIAL — task walkthrough by us, keyboard/touch-emulation checks; no real-user walkthrough |
| R22 | Explain decisions, rejected ideas and trade-offs | 0–6 | Decision log with actual experiments and reasons, demo review | PASS — decisions, rejected options and defects found/fixed in docs/decisions.md and docs/research.md |
| R23 | Raw series not in globals or DOM | 1,6 | Source and browser inspection; private storage and public API exposure review | PASS — private fields; browser scan: no series in globals or DOM attributes |
| R24 | Render only current view needs | 2,6 | Instrument visible draw counts with 10k/50k data and dense grouping | PASS — visible-range query; 50k in view grouped to 1,112 display candles; render stats |
| R25 | Honest client-side protection limits | 0,6 | Security docs and no secret credentials audit | PASS — credential scans clean; docs state client data is inspectable; public live display deferred (Simulation-only) |

## Additional project targets (not organizer thresholds)
Zero runtime dependencies; 50,000-candle stress workload; near 60 FPS / 16.7 ms frame budget; under 50 KB minified library. Record device, browser, build configuration, dataset, method and measured values. Missing a target is a documented trade-off, not automatically an organizer-rule violation.

## Phase 0 coverage review (2026-12-13)

Compared every paragraph and bullet in `docs/CHALLENGE.md` to R01–R25. No challenge text changed. R01–R02 cover prohibitions/lean build; R03–R17 cover live behavior, mechanics, portability, API and touch; R18–R22 cover research, innovation and decision making; R23–R25 cover data hygiene. The organizer gives no numeric bundle, FPS or point-count threshold; those remain project targets. No omitted challenge requirement found.

## Revised Phase 0 gate evidence (2026-12-13)

- Required files read; `docs/CHALLENGE.md` preserved unchanged. Prior seven-tool research and decisions retained, with Twelve Data addenda and provider evaluation.
- `npm install --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=10000 --cache /tmp/pulsechart-npm-cache`: PASS, dev tools installed after restricted registry attempt stalled. `npm install --save-dev @types/node ...`: PASS.
- `npm run typecheck`: PASS after adding Node development types and ESNext lib for Vite/Rollup declarations. Initial run failed with missing Node types; corrected and rerun.
- `npm run build`: PASS, separate library and demo artifacts in `dist/lib` and `dist/demo`. The library artifact is only a Phase 0 placeholder; its tiny size is not a chart-engine benchmark.
- `npm test`: PASS, one scaffold smoke test. Core, browser, Playwright and performance tests: NOT RUN because their functionality is not implemented in Phase 0.
- `npm ls --omit=dev --all`: PASS, empty runtime dependency tree. Manifest/source review: no prohibited charting or framework package. A broad regex against `package-lock.json` matched opaque integrity hashes and is not dependency evidence.
- Twelve Data account limits, trial symbols, CORS, actual ticks and usage authorization: BLOCKED without account credentials and browser access. Public display of live data is not authorized by this research.
- Competitor timed trials: NOT RUN; benchmark method is documented, production core absent. R19 remains BLOCKED. Data Integrity Lens and Smart Range Intelligence remain provisional pending user/task validation.
- Phase 0 gate: BLOCKED overall by live-provider verification and comparative trials; scaffold/typecheck/build/smoke/dependency checks PASS. No Phase 1 core work has begun.

## Twelve Data implementation update (2026-12-13)

- Provider selection changed to host-supplied Twelve Data; no Binance code or dependency. `src/core/aggregate.ts` implements provider-free tick aggregation. Provider parsing/transport lives under `src/feed/`; MockFeed and scheduler are separate. `.env.example` contains placeholders; `.env` is gitignored.
- At the time of this earlier update, no credential was configured and account-specific checks were BLOCKED. Later Phase 1 evidence below supersedes that access status; browser CORS and public display rights remain unverified.
- `npm run typecheck`: PASS after correcting a strict optional-field error in `FeedSession`. `npm test`: PASS, 8 tests across scaffold, aggregation, feed and session suites. `npm run build`: PASS, separate library/demo artifacts. `npm ls --omit=dev --all`: PASS, zero runtime dependencies. Browser, actual WebSocket and account tests: NOT RUN.
- Scope note: this update implements requested core/feed foundations ahead of the revised roadmap, but does not mark Phase 1 or 4 complete. Full chart, lifecycle integration and browser tests remain outstanding.

## Phase 1 gate evidence (2026-12-13)

- Implemented `src/core/series-store.ts`, `scales.ts`, `state.ts`, `gaps.ts`, `geometry.ts`, `timeframe.ts`; extended `aggregate.ts`. Existing core/feed modules reused. No Canvas or DOM code added to core.
- `npm run typecheck`: PASS. `npm test`: PASS, 21 tests in five files, Node environment. `npm run build`: PASS, library 13.97 KB unminified Vite ES output (originally mislabelled "minified") and 4.20 KB gzip in this build. `npm ls --omit=dev --all`: PASS, no runtime dependencies. Package manifest has no prohibited charting/framework package. `rg` core import/API audit found no DOM, Canvas, WebSocket, Fetch, wall clock or timers in `src/core` (a Canvas mention occurs only in a comment).
- Credentialed Twelve Data checks: `/api_usage` HTTP 200, Pro plan limit 610 per minute; historical two-row request HTTP 200; WebSocket opened, subscribed and received five price events in six seconds. Credential values and prices were not logged. `.env.local` is gitignored. Browser CORS and public-display rights NOT RUN/UNVERIFIED.
- R06, R09, R11, R12, R16, R17, R23 have Phase 1 core evidence in `tests/core.test.ts` and `tests/aggregate.test.ts`; full challenge compliance remains NOT RUN until browser/API integration. R10 gap semantics have unit evidence; reconnect integration belongs to Phase 4. R19 comparative benchmark remains BLOCKED.
- Phase 1 gate: PASS for portable core, tests, typecheck, build and dependency boundary; remaining provider/browser permissions and future renderer/API work are not claimed complete. Stop for phase review.

## Phase 2 gate evidence (2026-12-13)

- Implemented native Canvas base/overlay renderer, dense OHLC-preserving display geometry, on-demand RAF scheduler, high-DPI/ResizeObserver host and minimal simulated BTC/USD demo. Relevant IDs: R01,R04–R06,R12,R13,R24.
- `npm run typecheck`: PASS. `npm test`: PASS, 27 tests in seven files, including renderer grouping, doji/unknown-volume, DPI, scheduler idle/coalescing/cancellation and chart observer/destroy. `npm run build`: PASS; `dist/lib/pulsechart.js` 22.89 KB unminified Vite ES output (originally mislabelled "minified"), 6.88 KB gzip. `npm ls --omit=dev --all`: PASS, zero runtime dependencies.
- Browser smoke: Vite localhost required elevated socket permission; headless Google Chrome first showed blank Canvas due to unbound RAF (`Illegal invocation`). After fix, a second screenshot visibly shows candles, wicks, axes, latest-price line and volume: `docs/evidence/phase2-demo.png`. This is one desktop Chrome smoke test, not mobile or full browser regression.
- `SeriesStore.visible` limits normal redraw to current range; `displayCandles` groups only contiguous intervals and preserves open, high, low, close and unknown volume. No 10k/50k draw-count benchmark, FPS, heap or latency result was measured; R24 remains partially verified.
- Phase 2 gate: PASS for implemented renderer, demo, tests, build and dependency boundary. Full interactions, provider integration, resource-heap trends and analytical features remain future work. Stop for review.

## Account limits and Phase 4 transport scope (2026-12-13)

- User-confirmed hackathon dashboard: Pro 610; 610 REST credits/minute; unlimited daily API credits; 500 WebSocket credits; maximum 3 simultaneous WebSocket connections. Prior credentialed `/api_usage` independently confirmed Pro and 610/minute, while BTC/USD REST and live WebSocket connectivity succeeded. Daily/WS/connection limits are dashboard evidence, not `/api_usage` response fields.
- Phase 4 planned checks for R03,R05,R10,R11,R13: one shared socket, multi-symbol multiplexing, reference-counted subscriptions, connection deduplication, configurable REST throttling, bounded reconnect/backfill, unsubscribe and destroy cleanup; assert limits are never exceeded. Status: NOT RUN for these new requirements.
- Public-display permissions, individual market entitlements and browser CORS remain UNVERIFIED. No Phase 2 Canvas source was changed by this account update.

## Phase 3 gate evidence (2026-12-13)

- Files: `src/browser/chart.ts`, `interactions.ts`, `canvas-renderer.ts`; `src/core/state.ts`, `geometry.ts`, `series-store.ts`; demo HTML/CSS/TS; interaction/core/chart tests; architecture/decisions/evidence docs. Original challenge preserved.
- `npm run typecheck`: PASS. `npm test`: PASS, 31 tests in 8 files. `npm run build`: PASS; library 32.62 KB unminified Vite ES output (originally mislabelled "minified"), 9.15 KB gzip. `npm ls --omit=dev --all`: PASS, zero runtime dependencies. No banned charting/framework package added.
- Chrome DevTools Protocol smoke: mouse hover, drag, wheel zoom, 5m switch, Go Live, touch-emulated pinch and single-finger pan changed the public viewport readout as expected; no browser exceptions. Hover-only redraw: base clear count 0, overlay 1. `docs/evidence/phase3-browser.txt` and `docs/evidence/phase3-interactions.png`. Touch result is emulation, not a physical device.
- Portable core remains free of DOM, Canvas, window, WebSocket, Fetch and implicit wall clock. Interactions live in browser layer. Simulated BTC/USD data remain labelled; no Twelve Data key is in the demo.
- Phase 3 gate: PASS for requested mechanics and tested environments. Live production transport, physical-device testing, full independent API consumers and both analytical features remain outstanding. Stop for review.

## Phase 4 gate evidence (2026-12-13)

- Relevant IDs: R03, R04, R05, R10, R11, R13, R25. Implemented shared Twelve Data socket/subscription lifecycle, credit-aware historical scheduling, history/live buffering, portable tick aggregation, closed-bar backfill, feed-health events, deterministic MockFeed, localhost key-protecting relay, and explicit demo modes. Original challenge and technology restrictions were preserved.
- `npm run typecheck`: PASS. `npm test`: PASS, 38 tests in 9 files; all 31 Phase 3 tests remain. Added multiplex/reference-count/credit cap, ack gating, bounded reconnect, stale detection, history race, backfill, credit spacing, buffer limit, duplicate and stale-symbol callback checks. `npm run build`: PASS; library 33.75 KB unminified Vite ES output (originally mislabelled "minified") / 9.38 KB gzip; demo 35.63 KB unminified Vite ES output (originally mislabelled "minified") / 11.42 KB gzip; separate server artifact 18.16 KB. `npm ls --omit=dev --all`: PASS, empty runtime tree. Library/demo output contains no upstream transport module or credential (source/build audit).
- Credentialed local test: localhost `/api/config` enabled BTC/USD; `/api/history` HTTP 200 / 58 candles in one-hour query; eight-second SSE observation had `connecting`/`connected` and six ticks. Credential and prices were not printed. A first bind attempt failed with sandbox `EPERM`; approved local socket execution succeeded. Headless Chrome `--dump-dom` loaded the localhost demo, showed connected simulation, one deliberate missing interval, enabled Local Live control and no browser exception in the returned DOM; this did not click through the live mode in Chrome.
- R03: PARTIAL — initial history and live event transport verified separately; live-mode chart rendering in a real browser and sustained cadence not measured. R04: PARTIAL — native on-demand renderer integration tested, live flicker capture NOT RUN. R05: PARTIAL — timer/socket/subscription cleanup tests pass, heap trend NOT RUN. R10: PARTIAL — bounded retry/backfill/stale/failure tests pass, extended outage behavior unmeasured. R11: PARTIAL — aggregation and duplicate tests pass, provider corrections without sequence IDs rely on authoritative REST history. R13: PARTIAL — public chart integration tested with a stub and demo, external consumer package test NOT RUN. R25: PARTIAL — local bundle/credential audit passed; public deployment and distribution permission UNVERIFIED.
- Phase 4 gate: PARTIAL. The local transport implementation and deterministic tests pass, but actual browser Local Live chart smoke and public-display permission remain open. Phase 5 analytics were not started.

## Phase 4 final browser verification (2026-12-13)

- Evidence: `docs/evidence/phase4-browser.txt`. The screenshot `phase4-live.png` was removed before publication because it showed Twelve Data prices. Chrome selected Local Live over the localhost relay, displayed BTC/USD historical candles, received 116 ticks in 137 seconds, crossed a 5m boundary, and showed changing Canvas pixels after a provisional equal-timestamp ordering fix. Pan, zoom, crosshair, historical viewport hold during nine incoming ticks, timeframe switch and Go Live were observed.
- A relay shutdown initially failed to close its SSE response. `server/index.ts` now ends active streams on shutdown; repeat Chrome test observed disconnected status, reconnect, one additional history request, recovered status and resumed ticks. Three repeated Simulation/Local Live cycles completed; four SSE requests had four matching close/completion events. The pagehide-to-about:blank close event was not visible in the one-second CDP check, so that browser-specific cleanup check remains inconclusive.
- `npm run typecheck`: PASS. `npm test`: PASS, 39/39 in nine files, including new equal-timestamp provisional-close regression. `npm run build`: PASS, library 33.72 KB unminified Vite ES output (originally mislabelled "minified") / 9.36 KB gzip, demo 35.60 KB / 11.40 KB gzip, separate server 18.36 KB. `npm ls --omit=dev --all`: PASS, empty runtime dependency tree.
- Browser network destinations: same-origin localhost only. Credential byte scan: absent from library bundle, demo bundle and PNG; screenshot visually checked; zero recorded browser runtime exceptions. Local evidence does not authorize public display or redistribution.
- Phase 4 final local verification: PASS for historical/live browser rendering, more than two minutes of updates, controls, deterministic mock faults and observed reconnect/backfill. Remaining R05 heap/pagehide evidence and public-display authorization are open; Phase 5 not started.

## Phase 5 product innovations (2026-12-13)

- Requirement IDs: R20, R21, R22 (primary); R02, R05, R12, R15, R23 (regression).
- `npm run typecheck`: PASS. `npm test`: PASS, 61/61 in 10 files. The 39 Phase 4 tests are preserved; the rest are analytics, integrity, selection and export tests in `tests/analytics.test.ts` and `tests/chart.test.ts`. `npm run build`: PASS (library, demo, server).
- Size: `dist/lib/pulsechart.js` 49.41 kB as printed by Vite (ES lib output is not whitespace-minified). `npx esbuild dist/lib/pulsechart.js --minify` gives 39,169 B, gzip 12,250 B. Earlier phases recorded Vite's printed figure as "minified"; the esbuild figure is the true minified size.
- `npm ls --omit=dev --all`: empty (zero runtime dependencies). A grep of src/, demo/ and package.json for prohibited chart and framework packages found none.
- Browser: PASS in emulated headless Chromium for overlay toggle, mouse and touch range selection, zoom/pan with a selection, duplicate counting, a correction updating analytics, gap recovery to filled, JSON download and copy, Escape, and listener cleanup on destroy. Evidence: `docs/evidence/phase5-browser.txt`, `phase5-*.png`, `phase5-range-export.json`, `phase5-verify.mjs`.
- NOT RUN: backfilling-state visual in the browser (unit-tested only), physical touch device, Local Live with Phase 5 features, heap trend. Phase 6 items remain open: pagehide verification in a real navigation, public data display permission, comparative benchmarks, independent consumer.
- Phase 5 gate: PASS for the implementation and automated and emulated verification. Not a claim of user-validated usefulness.

## Phase 6 final verification and audit (2026-12-13)

### Commands and outcomes (final build)
- `npm run typecheck`: PASS. `npm test`: PASS, 70/70 in 11 files (the 61 Phase 5 tests preserved; +9 for lifecycle, retention, structural refresh, reconnect and outage backfill). `npm run build`: PASS (library + declarations, demo, server). `npm run size`: minified 46,592 B (gzip-9 14,650 B), unminified ES 60,211 B (16,601 B); target < 50,000 B minified MET.
- `npm ls --omit=dev --all`: empty. Prohibited-library grep over `src`, `demo`, `examples`, `bench`, `package.json`: none (the only match is the substring `chart.js` inside our own `pulsechart.js` path). Competitor packages exist only in a scratch directory used by `research/competitors/`.
- Credential scan: the `.env.local` key value (read without printing) occurs in no tracked file in any commit, nor in the working tree, `dist`, or evidence images. `.env.local` is ignored by `.env.*`; `.env.example` holds placeholders only.
- `docs/CHALLENGE.md`: unchanged (`git diff` empty).

### Size labels corrected
Phases 1–4 recorded Vite's printed `dist/lib/pulsechart.js` size as "minified". It was the unminified ES output; those rows are now relabelled. The current build ships a real `pulsechart.min.js`. Historical and current figures measure different artifacts and must not be compared.

### Evidence index
| Area | Evidence |
|---|---|
| Lifecycle (unit) | `tests/lifecycle.test.ts`: 200 cycles at 0/0/0 listeners/frames/observers after destroy; destroy races for drag, pending history and backfill |
| Lifecycle (browser/relay) | `phase6-integration.txt`: streams/subscriptions/connections 0 after mode switch ×3, reload, real navigation, Back, browser close |
| Local Live with both innovations | `docs/data-provider.md` (Phase 6 Local Live section); raw log and screenshots removed before publication because they showed Twelve Data prices |
| Simulation demo, keyboard, touch | `phase6-integration.txt`, `phase6-demo.png`, `phase6-demo-mobile.png` |
| Independent consumers | `examples/`, `phase6-integration.txt` (packed tarball, Node import, vanilla, TS, iframe) |
| Benchmarks and memory | `docs/benchmarks.md`, `docs/evidence/benchmarks/*.json` |
| Static deployment rehearsal | `phase6-integration.txt` (CSP from `vercel.json`, non-localhost host, no `/api` calls) |

### Status changes this phase
- R05 PARTIAL → PASS (scoped): the real-navigation cleanup that was inconclusive in Phase 4 is now verified through relay diagnostics.
- R14 NOT RUN → PASS (Chromium).
- R19 BLOCKED → PARTIAL.
- R02, R13, R24, R25 → PASS with the evidence above.
- R04, R15, R17, R21 remain PARTIAL.

### Not run / blocked
- Physical mobile devices; Firefox and Safari; real-user validation.
- A Dart port.
- Public deployment: no hosting CLI or credentials on this machine; Simulation-only `vercel.json` prepared.
- Public display of Twelve Data: no written permission, so BLOCKED.

## Live-only single-service deployment and historical paging (2026-12-13, uncommitted)

Scope: the demo is now a live-only app served by one Node web service (Render Blueprint `render.yaml`). The Simulation and Local Live selector, fault injection and `vercel.json` were removed. `MockFeed` is still exported and used by the tests. Historical paging was added (`LiveChartController.loadOlder`, `PulseChart.mergeHistory`, `getHistoryRange`, `getCandleCount`, `initialVisibleCandles`).

| Check | Command | Result |
|---|---|---|
| Strict typecheck | `npm run typecheck` | PASS |
| Tests | `npm test` | 85/85 in 13 files: the original 70 unchanged, plus 10 relay config/limit/cache/reopen tests (`tests/server.test.ts`) and 5 paging tests (`tests/history.test.ts`) |
| Builds | `npm run build` (library + types, app, server) | PASS |
| Bundle | `npm run size` | `pulsechart.min.js` 48,489 B (15,197 gzip-9), under the 50,000 B target; `pulsechart.js` 63,664 B (17,624). `npm ls --omit=dev`: empty |
| Live browser verification | `node bench/live-verify.mjs <out>` | `docs/evidence/live-only-verify.txt` |

**Observed (live BTC/USD, Chromium 143)**
- **Hosted without authorization:** `/api/config` returned `not-authorized`, and `/api/history` and `/api/events` returned 403. The page showed UNAVAILABLE with 0 canvases and 0 page errors.
- **Static serving:** the CSP is present, HTML is `no-cache` and assets are `immutable`. Path traversal returned 403 or 404, POST returned 405, `HEAD /` returned 200. SIGTERM exit took 2–18 ms with no stream open and 3.5 s with an open stream.
- **Startup:** LIVE in 771 ms, holding 1,498 one-minute candles with 150 visible.
- **Paging back:** panning toward the oldest candle loaded a page, giving 2,999 candles (2,999 of 3,000 expected; 1 provider gap left missing). Live ticks kept arriving while the view was historical.
- **Timeframes:** 5m and 15m needed no extra requests (150 visible). 1h loaded two 5,000-candle pages, giving 12,998 held and 150 visible. Returning to 1m showed 150 visible.
- **Range analytics:** 66 of 66 candles, coverage 100%, volume unavailable with a warning. The export was `schemaVersion 1` with `simulated: false`. The selection was kept across timeframes.
- **History cache:** a repeated request was served the same body from cache.
- **Stream limits:** a fifth stream from one address got 503; closing the extras brought the count back to 1.
- **Outage (SIGTERM, 66 s down, restart):** the badge showed RECONNECTING with the candles kept, then returned to LIVE. Reconnects 1 and corrections 1 (from the reconnect backfill).
- **Backfill: PARTIAL.** The *backfilling* state was not caught by 100 ms sampling in this run; the pre-paging run of the same script on the same build path observed 0 → 1 → 0 and 1 filled. In this run the outage minute was not returned by provider REST history and stays *missing* (it was not fabricated).
- **Cleanup:** reload left 1 stream; navigating away left 0 streams and 0 upstream connections.
- **Authorization gate:** the hosted, authorized configuration returned `enabled`.
- **Credentials:** 0 occurrences in browser requests, responses, API bodies or the export.

**Not run / blocked**
- **Render deployment:** NOT RUN. Not authorized in this task, and not done.
- **Render proxy behaviour for SSE:** NOT RUN.
- **Public display of Twelve Data prices:** BLOCKED. There is no written authorization, and the gate defaults closed.
- **Firefox, Safari and physical mobile devices:** NOT RUN.

## Terminal UI redesign (2026-12-13, uncommitted)

Scope:
- `demo/` was rebuilt as a full-viewport terminal: toolbar, chart with OHLC strip, a Market Inspector with Overview, Integrity, Range and Agent Data tabs, and a status bar.
- Light (default) and dark themes are driven by CSS custom properties.
- Responsive layout: desktop sidebar, tablet overlay, phone bottom sheet.
- Library additions are limited to `setColors`, `getLatestCandle` and `getCandle`. All UI code lives in `demo/`.

| Check | Command | Result |
|---|---|---|
| Strict typecheck | `npm run typecheck` | PASS |
| Tests | `npm test` | 85/85 in 13 files |
| Builds | `npm run build` | PASS |
| Library size | `npm run size` | `pulsechart.min.js` 48,765 B (15,265 gzip-9), under the 50,000 B target; `npm ls --omit=dev` empty |
| UI verification | `node bench/ui-verify.mjs <out>` | `docs/evidence/terminal-ui-verify.txt` |
| Live regression on the new UI | `node bench/live-verify.mjs <out>` | Covered below; log kept outside the repo, with the same price-free format as `docs/evidence/live-only-verify.txt` |

**Desktop 1440×900**
- No page scroll; the chart is 1100×793 (67 % of the viewport) and the inspector 340 px.
- Light by default, with a white canvas. Dark gives an `rgb(14,19,32)` canvas. Viewport, selection, candles, badge and stream count were identical before and after the switch, and the theme persisted across reload.
- The crosshair lights the Inspect indicator, the OHLC strip switches between hovered and latest candles, and volume shows `N/A`.
- Range tab: 14 metrics, 67/67, `complete`, volume unavailable plus 1 warning.
- Integrity overlay: the toolbar button and the panel switch stay in sync.
- Agent tab: schema 1, source Twelve Data via PulseChart relay, `simulated: false`. The download matches the preview. Tabs work from the keyboard.
- Collapsing the inspector widens the chart from 1100 to 1440 px.
- Panning back loaded 1,500 → 3,000 one-minute candles.

**Tablet and phone**
- Tablet 1024×768 (touch): the inspector opens as an overlay without resizing the chart.
- Phone (Pixel 7 emulation): the chart is full width (412 px), the toolbar scrolls horizontally, touch pan works, pinch zooms 150 → 54 candles, and touch range selection gives 30/30. The inspector is a bottom sheet anchored at the bottom.

**Cleanup, errors, credentials**
- Streams return to 0 after the context closes or the page navigates away.
- 0 page errors and 0 console errors at every size.
- 0 credential occurrences.

**Live regression on the new UI**
- Startup: 1,500 held, 150 visible. 15m and 1h coverage loaded pages (6,500, then 11,499 held).
- Range and export worked, the fifth stream got 503, and the outage gave RECONNECTING then LIVE with reconnects 1.
- Cleanup returned to 0 streams, with 0 page errors.
- *Partial:* the backfilling state was again not sampled, and one outage minute stays missing.

**Not run**
- Physical phones and tablets, Firefox and Safari.
- Screen-reader testing.
- Render deployment.

## Crosshair inspection and volume panel (2026-12-13, uncommitted)

**Implementation**
- Pure geometry in `src/core/geometry.ts` (`chartPlot` with volume, `volumePanel`, `candleChange`, `tooltipBox`).
- Tooltip and axis labels in the `renderOverlay` function of `src/browser/canvas-renderer.ts`; the volume panel in its `renderBase` function.
- `setVolumeVisible` and `isVolumeVisible` in `src/browser/chart.ts`.
- The `#volume-toggle` button in the demo.

**Volume availability**
- Twelve Data BTC/USD `time_series` has no volume field (`meta.type` "Digital Currency").
- 0 of 43 live events in 45 s carried `day_volume`.
- Volume therefore stays `null`; the UI shows N/A and "Volume unavailable from data provider". Nothing is substituted.

**Commands and outcomes**

| Check | Result | Notes |
|---|---|---|
| `npm run typecheck` | PASS | |
| `npm test` | PASS, 100/100 in 14 files | Includes 15 new tests in `tests/crosshair-volume.test.ts`. They cover: crosshair bucket timestamp; tooltip flip and clamp; missing candle; change and %; negative formatting; actual vs unavailable volume; 5m aggregation; `dayVolume` dedup; pan alignment of bars and bodies; correction flag; overlay-only invalidation; theme `setColors`; volume hide; touch inspection; clear on leave; destroy. |
| `npm run build` | PASS | |
| `npm run size` | `pulsechart.min.js` 50,872 B (16,159 B gzip-9) | The optional < 50,000 B target is **NOT MET**; see `docs/limitations.md`. |
| `node bench/ui-verify.mjs` | PASS | Local live relay, Chromium 143. Tooltip appears right of the pointer and flips left at the right edge. Volume toggle aria state syncs. Leaving the chart clears the crosshair. Touch inspection works. 0 page errors on desktop, tablet and phone; 0 credential occurrences. Log: `docs/evidence/terminal-ui-verify.txt`; screenshots kept outside the repo because they show prices. |
| `node bench/live-verify.mjs` | PASS, with the known partial | No regression. Startup 1,500/150; paging to 3,001; 1h; range; export `simulated:false`; cache; per-IP 503; outage, reconnect and correction; cleanup to 0 streams. Still partial: the backfilling state was not sampled, and the outage minute remained missing because the provider did not supply it. |

## Market Intelligence Overview (2026-12-13, uncommitted)

- Scope: application-only EMA 20/50, SMA 20, Wilder RSI 14, MACD 12/26/9, exact-window returns, descriptive bias, recent levels, and an Integrity Lens quality summary. A small copied-candle getter was added to the library API. Formulas and limitations: `docs/market-intelligence.md`.
- `npm run typecheck`: PASS. `npm test`: PASS, 109/109 in 15 files, preserving the previous 100. `npm run build`: PASS. `npm ls --omit=dev --all`: empty. `npm run size`: 50,960 B minified and 16,182 B gzip-9; optional 50,000 B target NOT MET (the prior build was already over target).
- Actual local Chrome DevTools check: LIVE and connected at 1440×900 with five indicator cards, four available return windows, four descriptive signals, and volume N/A. Inspector 340 px, chart 1100 px, no horizontal overflow. Theme switch preserved the live state and metrics. A 412 px mobile emulation retained LIVE and no horizontal overflow; a separate check opened the 412 px inspector sheet with five cards. Internal panel scrolling and physical touch were not measured. Zero recorded runtime exceptions. Evidence: `docs/evidence/market-intelligence-verify.txt`.
- The existing `bench/ui-verify.mjs` could not run because `playwright-core` is absent in this checkout. No public deployment, screenshot of provider prices, or credential exposure. Public-display authorization remains unverified. Existing Integrity, Range, and Agent Data tabs were left in place; this turn did not rerun their full browser regression.

## Support and resistance visualization (2026-12-13, uncommitted)

- Pure application module uses confirmed two-wing pivot highs/lows, a 120-finalized-bar window and price clustering. It returns null on insufficient, flat, invalid, provisional or gapped data. See `docs/technical-levels.md` for formulas and labels; these are estimates, not recommendations.
- `npm run typecheck`: PASS. `npm test`: PASS, 115/115 in 16 files, preserving 109 prior tests. `npm run build`: PASS. `npm run size`: 52,233 B minified / 16,506 B gzip-9; optional <50,000 B target NOT MET. `npm ls --omit=dev --all` remains empty from the preceding gate; no dependency was added.
- Local LIVE Chromium: all four level fields available; chart overlay changed on show, zoom, theme and hide; 5m switch retained live state and four fields; no captured runtime exception. Evidence: `docs/evidence/technical-levels-verify.txt`. Automated tests cover pivot ordering, clustering, deduplication, flat/gapped/provisional inputs, corrections, distance and overlay coordinate placement.
- No public deployment or credentialed screenshots. Public-display authorization remains unverified. Long-running live stability, physical touch and cross-browser label collision checks were not run for this feature.
