# Twelve Data provider evaluation — 2026-12-13

Selection for the revised plan: Twelve Data REST and price WebSocket adapter, interchangeable with a deterministic seeded MockFeed. Twelve Data hosts the hackathon and supplied credentials. A credentialed Phase 1 probe and the user-reported account dashboard limits are recorded below. Live public display is deferred until permissions are confirmed.

| Criterion | Verified documentation finding / remaining check |
|---|---|
| History | `/time_series` provides OHLCV via REST and requires a key or limited demo key. Exact interval, output size and backfill behavior must be verified against the selected account. [Introduction](https://twelvedata.com/docs/introduction/libraries) |
| Live | `/v1/quotes/price` sends symbol, Unix timestamp, price and `day_volume` where available; it does **not** send OHLC candles. [WebSocket reference](https://twelvedata.com/docs/websocket/websocket-getting-started), [FAQ](https://support.twelvedata.com/en/articles/5194610-websocket-faq) |
| Credits | Hackathon dashboard: Pro 610, 610 REST credits/minute, unlimited daily API credits, 500 WebSocket credits and at most 3 simultaneous WebSocket connections. `/api_usage` independently returned `plan_limit=610` and `plan_category=pro`; it did not return daily or WebSocket limits. [API usage](https://twelvedata.com/docs/advanced/batch-requests) |
| Entitlements | BTC/USD historical REST access and a live WebSocket subscription were observed. Individual market entitlements beyond those checks remain unverified; Basic/Grow trial limits do not describe this Pro hackathon account. |
| Browser/CORS | WebSocket URL is browser-capable but query-string API key would be exposed. REST CORS, target region and account authorization need an actual browser smoke test. No private credential may be embedded in the demo. |
| Usage | Terms restrict external display/redistribution unless tier, add-on or agreement expressly permits it; restrictions also address competing products. Confirm the proposed hackathon/demo use with account terms before publishing live data. [Terms](https://twelvedata.com/terms) |
| Recovery | No provider sequence ID is documented in the referenced price schema. Event time orders provisional ticks but equal timestamp events are ambiguous. Use bounded exact-event dedupe, REST reconciliation and gap status; never infer perfect ordering. |

The previous Phase 1 Binance evaluation is superseded by the user's Twelve Data choice. A prior Binance REST probe failed at DNS and has no bearing on Twelve Data. The credentialed Twelve Data checks below succeeded; browser CORS, other regions and market entitlements remain unverified. MockFeed will power automated edge-case tests and the labelled demo chaos panel.

## Credential and connectivity procedure

`.env.example` contains placeholders only; `.env` is gitignored. Configure the actual key only in a trusted local process. Do not pass it through a `VITE_` variable, log it, or place it in a public frontend. Test `/api_usage` (one credit per request), a permitted `/time_series` symbol and a WebSocket subscription; record status, quota numbers, symbol eligibility and event schema without recording the key. The browser must use a credential-protecting host/proxy if live data is permitted. The user’s statement about hackathon provisioning does not itself establish redistribution or public demo rights; obtain the applicable credential terms. [API usage](https://twelvedata.com/docs/advanced/batch-requests), [historical data](https://support.twelvedata.com/en/articles/5214728-getting-historical-data), [WebSocket](https://twelvedata.com/docs/websocket/websocket-getting-started).

## Phase 1 credentialed connectivity (2026-12-13)

A local, gitignored `.env.local` was found after the Phase 1 request. Minimal read-only checks used the configured key without printing it: `GET /api_usage` returned HTTP 200, `plan_category=pro`, `plan_limit=610`, `current_usage=2`, with no daily-limit fields. A `time_series` request for the configured symbol, `1min`, `outputsize=2`, UTC returned HTTP 200 and two rows; observed fields were open, high, low, close and datetime, with no volume field. A six-second `/quotes/price` WebSocket test opened, subscribed successfully and received five price events. These observations establish access from this execution environment only. CORS in a browser, regional behavior elsewhere and public-display permission remain unverified. The dashboard reports 500 WebSocket credits and 3 connections; these figures were supplied by the user, not returned by `/api_usage`. The adapter now maps internal `1m`/`5m`/`15m` to provider `1min`/`5min`/`15min`.

## Phase 4 transport requirements (planned, not implemented)

Use one shared, credential-protecting WebSocket manager for multiple symbols, with reference-counted subscriptions and connection deduplication. Enforce the dashboard limits of 500 WebSocket credits and 3 simultaneous connections, preferring a single connection; never assume unused credits or open another connection without accounting for limits. Centralize configurable REST throttling at or below 610 credits/minute, bounded retry/reconnect, serialized historical backfill, unsubscribe and idempotent cleanup. Test concurrent charts, duplicate subscriptions, reconnect and teardown with MockFeed before live checks. Keep credentials outside public bundles. Public-display rights, individual market entitlements and browser CORS remain unverified.

## Phase 4 credentialed relay check (2026-12-13)

The supplied `.env.local` was loaded only by the optional localhost relay (`PULSECHART_LOCAL_LIVE=1 npm run serve:local`). `/api/config` reported local live available for BTC/USD. A same-origin `/api/history` request for roughly one hour returned HTTP 200 with 58 candles. An eight-second `/api/events` observation reported `connecting`, `connected`, and six price ticks. The check logged only statuses/counts, not the key or prices. The earlier `/api_usage` Pro 610 and 610/minute check and user-confirmed dashboard figures remain the account-limit evidence: daily allowance shown as unlimited, 500 WS credits, max 3 simultaneous connections. This smoke check does not establish access to other symbols, browser CORS to Twelve Data, public redistribution rights, or sustained tick cadence.

The localhost relay binds `127.0.0.1` and is for development verification only. The published demo must stay in simulation until entitlement, public-display terms, and a secure deployment arrangement are confirmed. `.env.example` contains placeholders; `.env.local` is ignored by Git. The REST scheduler defaults to a conservative 480 credits/minute and enforces the configured 610 ceiling; one shared upstream socket enforces 500 symbol credits and uses one of the three connection slots. See [Twelve Data WebSocket getting started](https://twelvedata.com/docs/websocket/websocket-getting-started) and [timezone support](https://support.twelvedata.com/en/articles/5745849-timezones).

## Phase 5 market-session assumption (2026-12-13)

BTC/USD is treated as a **continuous 24/7 market**: every 1m interval is expected, so a missing interval is reported as `missing`. Other symbols default to an unknown schedule (`null`), which makes expected counts and coverage `null` rather than inventing closures. Callers can pass `expectedSession` to supply exchange hours, in which case closures (`false`) are never counted as missing.

## Phase 6 Local Live verification (2026-12-13)

`bench/live-verify.mjs` started the relay on 127.0.0.1:4175 with `.env.local`, which the relay process alone reads, and drove Chromium. Observed (the raw log and screenshots were removed before publication because they contained Twelve Data prices; rerun `bench/live-verify.mjs` locally to reproduce):
- **History and stream:** BTC/USD history rendered: 359 finalized of 359 expected at the start of the final run; an earlier run had one provider gap, 358 of 359. Live ticks moved the last candle, and a 1m boundary was crossed during a 70 s sample.
- **Volume:** history had no volume, so range volume was `null` with a warning.
- **Range on real history:** 49 of 49 candles, provisional live candle excluded. The analytics panel changed twice in 70 s as live data arrived. The UTC selection survived a 5m/15m/1h/1m cycle.
- **Outage:** relay stopped for 70 s. The lens showed *disconnected* and no new missing intervals.
- **Restart:** reconnects 1; backfilling 0 → 1 → 0; "history recovered"; 1 historical correction recorded. One interval the REST history did not supply stayed *missing*: coverage 361 of 362, 99.72%.
- **Duplicates:** 23–33 duplicate or superseded events per 70 s. Twelve Data price events carried minute-resolution timestamps, so identical prices within a minute are indistinguishable from duplicates without event IDs.

## Phase 6 permission and deployment status (2026-12-13)

- No written hackathon-specific permission to publicly display or redistribute Twelve Data prices exists in this repository or the project notes. The provider terms (row "Usage" above) restrict external display unless expressly permitted.
- Decision: any public deployment serves **Simulation only** (`vercel.json`, `npm run build:demo`). Local Live remains available to judges who run the localhost relay with their own authorized credentials (README "Local Live").
- The repository is private. Committed evidence that shows Twelve Data-derived prices is listed in `docs/limitations.md` for removal or redaction before any public release.

## Live-only deployment gate and history depth (2026-12-13)
- **Bind-dependent gate:** the relay decides whether to serve prices from its bind address.
  - On loopback (local development), `PULSECHART_LIVE_ENABLED=1` with a key and an allowed symbol is enough.
  - On any other bind, including Render's `0.0.0.0`, it also requires `PULSECHART_PUBLIC_LIVE_AUTHORIZED=1`.
  - That flag is a deliberate human switch for when written authorization to display Twelve Data prices publicly exists. No such authorization is recorded in this repository.
- **History requests:** a `time_series` request (`interval=1min`, `outputsize=5000`, UTC) costs 1 REST credit.
  - The app's initial load is one request for 1,500 candles.
  - Each older page is one request: 1,500 candles when panning, 5,000 when filling a coarse timeframe.
  - The relay caps a window at 5,000 minutes, which matches the provider's per-request row limit, and paces requests at or below `min(480, TWELVE_DATA_REST_CREDITS_PER_MINUTE)` per minute.
- **No fabrication:** minutes the provider omits stay missing in the Integrity Lens. Nothing is interpolated or forward-filled.

## Volume availability for BTC/USD (checked 2026-12-13)
- **REST:** a raw `time_series` response (`symbol=BTC/USD`, `interval=1min`) has `meta.type = "Digital Currency"`, and its rows contain only `datetime, open, high, low, close`. There is **no `volume` field**. Through the relay, 1,500 of 1,500 historical candles had `v: null`.
- **WebSocket:** over 45 s, 43 price events arrived, and **none carried `day_volume`**.
- **Consequence:** PulseChart keeps volume `null` end to end.
  - The volume panel says "Volume unavailable from data provider".
  - Tooltips and the OHLC strip show `N/A`.
  - Range analytics report volume as unavailable, with a warning.
- **Never substituted:** volume is never replaced by zero, by tick counts or by another source.
- **If a symbol does supply volume:**
  - History volume is kept as given.
  - Live volume is derived only from monotone `day_volume` differences within a bucket, with exact duplicates ignored.
  - Timeframe aggregation sums volume only when every minute has it.
  - Authoritative history replaces provisional live values.
