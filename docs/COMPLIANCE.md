# Requirement-to-test traceability

Status: Phase 5 innovations implemented and verified in Node and emulated Chromium; comparative benchmarks remain NOT RUN. PASS requires evidence; FAIL/BLOCKED remains visible. No organizer acceptance implied.

| ID | Challenge requirement | Phase | Planned verification | Status |
|---|---|---|---|---|
| R01 | Own chart engine; no third-party charting | 0,2,6 | Dependency/import and shipped bundle audit; inspect native rendering | RENDERER PASS — native Canvas/source and bundle audit; full product pending |
| R02 | Lean modular project; no heavy framework or bloated build | 0,6 | Dependency audit, build size, module review | PARTIAL — zero runtime dependencies; Phase 5 library 49.41 kB Vite ES output, 39,169 B esbuild-minified, 12,250 B gzip (under 50 KB); final audit pending |
| R03 | Historical data then live WebSocket (~1 Hz per symbol) | 4,6 | Initial history/live race, multi-symbol feed test, actual provider smoke test | PHASE 4 BROWSER PASS — local history, 116 ticks/137 s, 5m candle boundary; public deployment permission unverified |
| R04 | No flicker/layout jumps | 2,4,6 | Browser frame capture and stable plot/viewport checks during live updates | BROWSER PARTIAL — live Canvas changes and no observed layout jump; frame-by-frame flicker measurement pending |
| R05 | No memory leaks; cleanup all listeners/loops/timers | 0,6 | Repeated init/destroy, resource counts, heap trend, idle and post-destroy frame checks | PHASE 4 PARTIAL — lifecycle tests and four browser SSE releases; pagehide close/heap trend unverified |
| R06 | Clean time/price scaling | 1,2,6 | Round trips, empty/flat/single series, tick and clipping tests | CORE PASS — `tests/core.test.ts`; browser pending |
| R07 | Pan and zoom | 3,6 | Anchored zoom, bounds, historical viewport and gesture tests | PHASE 3 PASS — pan/zoom Node and Chrome smoke; broader devices pending |
| R08 | Crosshair and hover inspection | 3,6 | Hit testing, OHLC/time readout and overlay tests | PHASE 3 PASS — exact-gap hover, overlay-only redraw and Chrome inspection |
| R09 | Timeframe switching | 1,3,6 | UTC OHLCV buckets, partial/missing intervals and preserved anchor | PHASE 3 PASS — four timeframe core aggregation and demo switching |
| R10 | Reconnect and missing intervals | 4,6 | Fault injection, bounded retry, backfill, known closures vs unknown gaps | PHASE 4 BROWSER PASS — relay interruption, reconnect and backfill observed; extended outage and provider session schedule pending |
| R11 | Duplicate/out-of-order updates | 1,4,6 | Repeated snapshots, stale revisions, late insertion, volume reconciliation | PHASE 4 PASS — equal-timestamp provider case, MockFeed and core duplicate/out-of-order tests |
| R12 | Separate state/data/math/rendering; no DOM coupling | 0,1,2,6 | Node-only core tests, import boundary audit, portable render fixtures | CORE PASS — Node tests/import audit; renderer pending |
| R13 | Clear init/series/history/update/resize/destroy API | 0–6 | Black-box integration using built package, no private imports | PHASE 3 PARTIAL — navigation/events added; independent consumers pending |
| R14 | Web contexts: TS, vanilla JS, embedded views | 6 | Independent TS and plain JS examples, iframe/WebView-compatible smoke check; record actual environments | NOT RUN |
| R15 | Touch and mobile support | 3,6 | Pan, pinch, resize, pointer cancellation; device or emulation evidence | EMULATED PASS — single-touch pan and pinch in Chrome; physical device NOT RUN |
| R16 | Consistent scales/candles across pan/zoom/resize/timeframe | 1,3,6 | Cross-operation coordinate and viewport fixtures | PHASE 3 PASS — viewport/anchor/resize fixtures and browser smoke |
| R17 | Explicit portable data and update rules for Flutter | 1,6 | Schema/math documentation, deterministic cross-language fixtures and Dart port notes | CORE PARTIAL — types/math documented; Dart fixtures pending |
| R18 | Research seven named tools before build | 0 | Dated source references and competitor comparison | PASS — `docs/research.md` |
| R19 | Benchmark and choose focused features based on friction | 0,6 | Isolated comparable experiments, methodology, actual metrics and decisions | BLOCKED — comparable trials await engine/harness; `docs/benchmark-methodology.md` |
| R20 | At least two useful missing/awkward capabilities | 0,5,6 | Evidence of friction, feature acceptance tests and task-based demo | PHASE 5 PASS (functional) — Data Integrity Lens and Smart Range Intelligence implemented, unit and browser tested; rationale in `docs/research.md`; user validation NOT RUN |
| R21 | Friction-free UX and coherent analytical features | 5,6 | User task walkthrough, range/gap correctness, mobile usability check | PARTIAL — range/gap correctness tests and emulated browser walkthrough (`docs/evidence/phase5-browser.txt`); user task walkthrough and physical mobile NOT RUN |
| R22 | Explain decisions, rejected ideas and trade-offs | 0–6 | Decision log with actual experiments and reasons, demo review | IN PROGRESS — Phase 5 formulas, rejected options and fixes recorded in `docs/decisions.md`; final review pending |
| R23 | Raw series not in globals or DOM | 1,6 | Source and browser inspection; private storage and public API exposure review | CORE PASS — private store/copy tests; browser inspection pending |
| R24 | Render only current view needs | 2,6 | Instrument visible draw counts with 10k/50k data and dense grouping | PARTIAL — visible query/grouping tests; 10k/50k counts pending |
| R25 | Honest client-side protection limits | 0,6 | Security docs and no secret credentials audit | PHASE 4 PARTIAL — browser network/bundle/screenshot key audit passed; public-display permission unverified |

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
- `npm run typecheck`: PASS. `npm test`: PASS, 21 tests in five files, Node environment. `npm run build`: PASS, library 13.97 KB minified and 4.20 KB gzip in this build. `npm ls --omit=dev --all`: PASS, no runtime dependencies. Package manifest has no prohibited charting/framework package. `rg` core import/API audit found no DOM, Canvas, WebSocket, Fetch, wall clock or timers in `src/core` (a Canvas mention occurs only in a comment).
- Credentialed Twelve Data checks: `/api_usage` HTTP 200, Pro plan limit 610 per minute; historical two-row request HTTP 200; WebSocket opened, subscribed and received five price events in six seconds. Credential values and prices were not logged. `.env.local` is gitignored. Browser CORS and public-display rights NOT RUN/UNVERIFIED.
- R06, R09, R11, R12, R16, R17, R23 have Phase 1 core evidence in `tests/core.test.ts` and `tests/aggregate.test.ts`; full challenge compliance remains NOT RUN until browser/API integration. R10 gap semantics have unit evidence; reconnect integration belongs to Phase 4. R19 comparative benchmark remains BLOCKED.
- Phase 1 gate: PASS for portable core, tests, typecheck, build and dependency boundary; remaining provider/browser permissions and future renderer/API work are not claimed complete. Stop for phase review.

## Phase 2 gate evidence (2026-12-13)

- Implemented native Canvas base/overlay renderer, dense OHLC-preserving display geometry, on-demand RAF scheduler, high-DPI/ResizeObserver host and minimal simulated BTC/USD demo. Relevant IDs: R01,R04–R06,R12,R13,R24.
- `npm run typecheck`: PASS. `npm test`: PASS, 27 tests in seven files, including renderer grouping, doji/unknown-volume, DPI, scheduler idle/coalescing/cancellation and chart observer/destroy. `npm run build`: PASS; `dist/lib/pulsechart.js` 22.89 KB minified, 6.88 KB gzip. `npm ls --omit=dev --all`: PASS, zero runtime dependencies.
- Browser smoke: Vite localhost required elevated socket permission; headless Google Chrome first showed blank Canvas due to unbound RAF (`Illegal invocation`). After fix, a second screenshot visibly shows candles, wicks, axes, latest-price line and volume: `docs/evidence/phase2-demo.png`. This is one desktop Chrome smoke test, not mobile or full browser regression.
- `SeriesStore.visible` limits normal redraw to current range; `displayCandles` groups only contiguous intervals and preserves open, high, low, close and unknown volume. No 10k/50k draw-count benchmark, FPS, heap or latency result was measured; R24 remains partially verified.
- Phase 2 gate: PASS for implemented renderer, demo, tests, build and dependency boundary. Full interactions, provider integration, resource-heap trends and analytical features remain future work. Stop for review.

## Account limits and Phase 4 transport scope (2026-12-13)

- User-confirmed hackathon dashboard: Pro 610; 610 REST credits/minute; unlimited daily API credits; 500 WebSocket credits; maximum 3 simultaneous WebSocket connections. Prior credentialed `/api_usage` independently confirmed Pro and 610/minute, while BTC/USD REST and live WebSocket connectivity succeeded. Daily/WS/connection limits are dashboard evidence, not `/api_usage` response fields.
- Phase 4 planned checks for R03,R05,R10,R11,R13: one shared socket, multi-symbol multiplexing, reference-counted subscriptions, connection deduplication, configurable REST throttling, bounded reconnect/backfill, unsubscribe and destroy cleanup; assert limits are never exceeded. Status: NOT RUN for these new requirements.
- Public-display permissions, individual market entitlements and browser CORS remain UNVERIFIED. No Phase 2 Canvas source was changed by this account update.

## Phase 3 gate evidence (2026-12-13)

- Files: `src/browser/chart.ts`, `interactions.ts`, `canvas-renderer.ts`; `src/core/state.ts`, `geometry.ts`, `series-store.ts`; demo HTML/CSS/TS; interaction/core/chart tests; architecture/decisions/evidence docs. Original challenge preserved.
- `npm run typecheck`: PASS. `npm test`: PASS, 31 tests in 8 files. `npm run build`: PASS; library 32.62 KB minified, 9.15 KB gzip. `npm ls --omit=dev --all`: PASS, zero runtime dependencies. No banned charting/framework package added.
- Chrome DevTools Protocol smoke: mouse hover, drag, wheel zoom, 5m switch, Go Live, touch-emulated pinch and single-finger pan changed the public viewport readout as expected; no browser exceptions. Hover-only redraw: base clear count 0, overlay 1. `docs/evidence/phase3-browser.txt` and `docs/evidence/phase3-interactions.png`. Touch result is emulation, not a physical device.
- Portable core remains free of DOM, Canvas, window, WebSocket, Fetch and implicit wall clock. Interactions live in browser layer. Simulated BTC/USD data remain labelled; no Twelve Data key is in the demo.
- Phase 3 gate: PASS for requested mechanics and tested environments. Live production transport, physical-device testing, full independent API consumers and both analytical features remain outstanding. Stop for review.

## Phase 4 gate evidence (2026-12-13)

- Relevant IDs: R03, R04, R05, R10, R11, R13, R25. Implemented shared Twelve Data socket/subscription lifecycle, credit-aware historical scheduling, history/live buffering, portable tick aggregation, closed-bar backfill, feed-health events, deterministic MockFeed, localhost key-protecting relay, and explicit demo modes. Original challenge and technology restrictions were preserved.
- `npm run typecheck`: PASS. `npm test`: PASS, 38 tests in 9 files; all 31 Phase 3 tests remain. Added multiplex/reference-count/credit cap, ack gating, bounded reconnect, stale detection, history race, backfill, credit spacing, buffer limit, duplicate and stale-symbol callback checks. `npm run build`: PASS; library 33.75 KB minified / 9.38 KB gzip; demo 35.63 KB minified / 11.42 KB gzip; separate server artifact 18.16 KB. `npm ls --omit=dev --all`: PASS, empty runtime tree. Library/demo output contains no upstream transport module or credential (source/build audit).
- Credentialed local test: localhost `/api/config` enabled BTC/USD; `/api/history` HTTP 200 / 58 candles in one-hour query; eight-second SSE observation had `connecting`/`connected` and six ticks. Credential and prices were not printed. A first bind attempt failed with sandbox `EPERM`; approved local socket execution succeeded. Headless Chrome `--dump-dom` loaded the localhost demo, showed connected simulation, one deliberate missing interval, enabled Local Live control and no browser exception in the returned DOM; this did not click through the live mode in Chrome.
- R03: PARTIAL — initial history and live event transport verified separately; live-mode chart rendering in a real browser and sustained cadence not measured. R04: PARTIAL — native on-demand renderer integration tested, live flicker capture NOT RUN. R05: PARTIAL — timer/socket/subscription cleanup tests pass, heap trend NOT RUN. R10: PARTIAL — bounded retry/backfill/stale/failure tests pass, extended outage behavior unmeasured. R11: PARTIAL — aggregation and duplicate tests pass, provider corrections without sequence IDs rely on authoritative REST history. R13: PARTIAL — public chart integration tested with a stub and demo, external consumer package test NOT RUN. R25: PARTIAL — local bundle/credential audit passed; public deployment and distribution permission UNVERIFIED.
- Phase 4 gate: PARTIAL. The local transport implementation and deterministic tests pass, but actual browser Local Live chart smoke and public-display permission remain open. Phase 5 analytics were not started.

## Phase 4 final browser verification (2026-12-13)

- Evidence: `docs/evidence/phase4-browser.txt` and `docs/evidence/phase4-live.png`. Chrome selected Local Live over the localhost relay, displayed BTC/USD historical candles, received 116 ticks in 137 seconds, crossed a 5m boundary, and showed changing Canvas pixels after a provisional equal-timestamp ordering fix. Pan, zoom, crosshair, historical viewport hold during nine incoming ticks, timeframe switch and Go Live were observed.
- A relay shutdown initially failed to close its SSE response. `server/index.ts` now ends active streams on shutdown; repeat Chrome test observed disconnected status, reconnect, one additional history request, recovered status and resumed ticks. Three repeated Simulation/Local Live cycles completed; four SSE requests had four matching close/completion events. The pagehide-to-about:blank close event was not visible in the one-second CDP check, so that browser-specific cleanup check remains inconclusive.
- `npm run typecheck`: PASS. `npm test`: PASS, 39/39 in nine files, including new equal-timestamp provisional-close regression. `npm run build`: PASS, library 33.72 KB minified / 9.36 KB gzip, demo 35.60 KB / 11.40 KB gzip, separate server 18.36 KB. `npm ls --omit=dev --all`: PASS, empty runtime dependency tree.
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
