# Reproducible benchmark plan

Status (Phase 6, 2026-12-13): executed. Results, deviations and limitations are in `docs/benchmarks.md`. Deviations from this plan: a scripted API-driven pan/zoom trace (120 frames) instead of a 10-second gesture trace; no input-to-frame latency or anchor-error measurement; no 5-minute real-time stream (replaced by 108k simulated ticks in `bench/memory-run.mjs`); heap via CDP after forced GC, not manual snapshots. Original plan text follows.

Original status: planned, no timed chart results. Run only when a built library and isolated competitor harness exist. Record date, OS, CPU, RAM, browser/version, DPR, power mode, Vite build mode, bundle hashes, tool versions, dataset seed, dimensions, warmup and raw measurements. Competitor packages stay in `/tmp` or a separate research checkout, never shipped or imported into PulseChart.

Use deterministic 1m OHLCV fixtures of 1k, 10k and 50k candles, with a separate injected gap/revision fixture. Compare a single candlestick chart at 1200×700 CSS px, DPR 1 and 2, same visible window, interactions and disabled animations where possible. Document any missing feature parity. Repeat 5 warmups and 20 measured runs; report median, p95 and raw samples. Never compare a competitor's line-only Boost path with our candlestick path as equivalent.

| Measure | Procedure and observation |
|---|---|
| Historical load | Performance marks around parse/validation, store load and first paint after `requestAnimationFrame`; report each and total. Separate network time from local rendering. |
| Live latency | Inject timestamped 1 Hz updates for 5 minutes plus 10 Hz burst; report push-to-visible-frame p50/p95/p99, dropped/coalesced frames and heap/retention. Use mock clock and `Performance.now`; real provider latency is separately labelled. |
| Rendering | Time core visible-geometry and Canvas draw separately, count visible candles and draw calls, record RAF frames, long tasks and idle frame count. |
| Pan/zoom | Script fixed 10-second drag, wheel and pinch traces; record input-to-frame latency and anchor error in milliseconds/price units. |
| Memory | Browser heap snapshot before load, after 50k, after 5-minute stream, after 20 create/destroy cycles; force GC only if available and label it. Report retained nodes/listeners/socket/timer counts. |
| Bundle | Production library build, minified bytes and gzip bytes from build artifact, inspect imports and runtime dependency tree. Under 50 KB minified is a project target, not organizer rule. |
| Cleanup | Instrument owned resource creation and disposal, then destroy twice; expect zero active owned RAF/timers/observers/listeners/fetches/sockets/subscriptions and no post-destroy callbacks. |

A browser test must also check stable plot bounds and no blank frames on updates, historical viewport preservation, flat/empty/one-candle scales and touch behavior. Phase 1 cannot execute these because the engine and browser harness do not exist. Phase 10 consolidates comparable actual measurements; earlier phases test their own implemented behavior.

Revised plan: use seeded MockFeed for reproducible edge cases and the browser Performance API for update/render timing. Add bounded candle, live-buffer and event-cache assertions. Playwright will count owned listeners, timers, observers, sockets, subscriptions and RAF callbacks across repeated destroy cycles. Chrome DevTools heap measurements, if available, are explicitly manual. Twelve Data network timing is reported separately from mock timings and only when account access and display rights permit it.
