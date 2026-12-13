# Known limitations (Phase 6, 2026-12-13)

These are stated plainly. None is hidden by a PASS elsewhere.

## Validation
- **No real-user validation.** No interviews, usability sessions, user counts or satisfaction data exist. Product rationale rests on documented API friction and our own task walkthroughs (`docs/research.md`).
- **No physical mobile device.** Touch, pinch, touch range selection and responsive layout were verified only by Chromium touch emulation (CDP touch events, `isMobile`, DPR 3). Real iOS Safari and Android Chrome behaviour, including scroll interplay on actual hardware, is NOT RUN.
- **One machine and one engine** for benchmarks: an Apple M2 on battery, Chromium 143. Firefox and Safari were not run.

## Data and provider
- **Twelve Data timestamps are minute-resolution** for the price stream we observed. Without provider event IDs, a repeated price within the same minute can't be told apart from a duplicate, so it is counted under "duplicate / superseded". In one 70 s Local Live sample, 23–33 events were counted this way. Order within a minute is arrival order; authoritative history later reconciles it.
- **Volume:** Twelve Data BTC/USD history carried no volume in our checks ("Volume unavailable: 119" on screen), so range volume is `null`. Day-volume deltas are used only when every tick in the bucket has them.
- **Backfill completeness depends on the provider.** After a real 70 s relay outage, REST history did not contain one interval. The lens shows it as **missing** (coverage 99.72%) rather than inventing a candle.
- **Market sessions:** only BTC/USD has a built-in session model (continuous 24/7). Other symbols report coverage as unknown (`null`) unless the integrator supplies `expectedSession`.
- **Late ticks** for buckets older than the 240-bucket event window (4 h at 1m) are treated as superseded and are not merged. Authoritative history is expected to correct those buckets.

## Performance
- Each **new 1m bucket and each historical correction** re-runs the integrity scan over the retained history: about 4.2 ms median at 50,000 candles on the benchmark machine. Lightweight Charts applies the equivalent update in about 0.3–0.7 ms without integrity bookkeeping. A tail-incremental scan is possible future work.
- With the **whole 50,000-candle dataset in view**, render CPU is about 3.1 ms per frame, against about 1.5 ms for Lightweight Charts on the same machine.
- Frame-cadence results (16.7 ms median, no frame over 25 ms) apply to this machine and its 60 Hz display only.

## Lifecycle and memory
- Cleanup was verified through resource accounting:
  - unit tests: 200 create/destroy cycles;
  - relay diagnostics: streams, socket subscriptions and connections back to 0 after destroy, reload, real navigation and browser close;
  - automated heap readings over CDP.
- No manual Chrome DevTools heap snapshot was taken. Absence of a demonstrated leak is not proof that none exists.
- **Back-forward cache:** the demo destroys everything on `pagehide` and reloads on a persisted `pageshow`. In our run, returning with Back showed a fresh Simulation page with 0 relay streams. We did not determine whether Chromium actually used the bfcache.

## Security and data hygiene
- Raw series live in private class fields, not globals or DOM attributes. That is hygiene, **not** confidentiality: anyone with DevTools can read what reaches the browser.
- The Twelve Data key is read only by the localhost relay process. A credential scan of history, working tree, `dist` and evidence images found no occurrence of the key.
- Evidence files showing Twelve Data prices were removed from the working tree and are gitignored. In this public repository they were also removed from all historical commits with `git filter-repo`, so commit IDs differ from the private development repository.

## Deployment
- **Not deployed.** The app is live-only and runs as one Render web service (`render.yaml`): the Node relay serves the built frontend, `/api/*` and SSE. The former Simulation-only `vercel.json` was removed, because a static host cannot run the relay.
- Public display of live Twelve Data prices is **not authorized** by anything in this repository (see `docs/data-provider.md`). On any non-loopback host the relay serves market data only when `PULSECHART_PUBLIC_LIVE_AUTHORIZED=1`. Without it the deployed site shows "Live data unavailable" and no candles. It never falls back to simulated data.
- **Not validated:** Render-specific behaviour (proxy buffering of SSE, idle timeouts, instance restarts) has not been checked on Render itself. Locally, SIGTERM shutdown, 503-reopen and reconnect backfill were verified.
- **Single instance:** caches, limits and the upstream socket are per process. Horizontal scaling would need one upstream socket per instance (more provider connections) and per-instance limits.

## Historical depth
- The app opens with 1,500 one-minute candles (25 hours) and pages further back on demand, at up to 5,000 candles per provider request, which is Twelve Data's `outputsize` maximum. Coarse timeframes are aggregated from 1m. A full 150-candle 1h view needs about 9,000 minutes, so it costs about two extra requests; coverage loading is bounded to 4 pages per switch.
- An empty page is taken as the start of the provider's data, and paging stops. A provider outage that returns an empty window would also stop paging until reload.
- Retention is bounded at 50,000 one-minute candles per series (`maxCandles`). Once the store is full, candles older than the oldest retained one are rejected rather than evicting recent data.

## Volume and bundle size
- Twelve Data supplies no volume for BTC/USD (see `docs/data-provider.md`), so the volume panel only shows its unavailable state with live data. The coloured histogram is covered by unit tests with candles that have volume, not by live data.
- After adding the tooltip and volume panel, `pulsechart.min.js` is about 50.9 KB, over the optional 50,000 B target. Removing about 0.66 KB of ES2022 class-field declarations would need a class-semantics change across the library (`useDefineForClassFields: false`). That was judged not worth the correctness risk.
- The support/resistance overlay raises the library artifact to 52,233 B minified. This optional target remains unmet; the level calculation itself stays in the application.

## Scope
- **No Flutter implementation exists.** Only portable contracts exist: explicit types, pure math, platform-neutral geometry, and injected clocks and transports (see `docs/architecture.md`).
- Timeframes are limited to 1m, 5m, 15m and 1h. The application Overview now has bounded technical indicators; the reusable chart library has no indicator engine, drawing tools or multiple panes.
- Only one symbol per chart instance. Multiple symbols need multiple instances; the relay's shared socket multiplexes symbols server-side.
