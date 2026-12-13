# Revised phase gates — 2026-12-13, Dubai time

Original challenge remains authoritative. Every phase stops for review with typecheck, relevant tests, compliance check and a five-line summary. Deadlines guide scope of optional polish, not mandatory correctness. The previous eleven-phase plan is superseded by this seven-phase schedule.

| Phase | Deadline | Deliverables and gate | IDs |
|---|---|---|---|
| 0 — Research and scaffold | 13:45 | Seven-tool research and feature decisions; provider limitations; benchmark method; strict TS/Vite/Vitest scaffold with separate library/demo; typecheck/build/test and dependency audit. No production core. | R01,R02,R12,R18–R22,R25 |
| 1 — Portable core and unit tests | 15:15 | Canonical types, validation, ordered bounded store, state, scales, aggregation, tick reconciliation and deterministic Node tests. | R06,R09,R11,R12,R16,R17,R23 |
| 2 — Custom Canvas renderer | 16:45 | Visible-only geometry, native Canvas drawing, clipping, dense grouping, stable axes, high DPI and idle frame checks. | R01,R04,R06,R12,R24 |
| 3 — Interactions and mobile gestures | 18:00 | Pan, anchored zoom, crosshair, timeframe, resize, pinch/touch and historical viewport preservation. | R07–R09,R15,R16 |
| 4 — MockFeed and Twelve Data transport | 19:00 | Interchangeable adapters, seeded chaos cases, credit-aware REST scheduler, cancellation, bounded reconnect/backfill and live-provider eligibility checks. | R03,R04,R10,R11 |
| 5 — Integrity Lens and Range Intelligence | 20:30 | Two linked workflows, coverage-aware metric/JSON export, fixtures and user task walkthrough. | R20–R22 |
| 6 — Public API, verification, demo, docs and deployment-ready build | 22:00 | Independent TS/JS/embedded consumers; lifecycle tests; browser tests; comparative benchmarks; honest compliance and security docs. Deployment requires authorization. | R01–R25 |

Phase 0 historical evidence is in `docs/research.md`, `docs/decisions.md`, `docs/architecture.md`, `docs/benchmark-methodology.md`, and `docs/data-provider.md`. Subsequent phase status belongs in `docs/COMPLIANCE.md`; never turn a planned check into PASS without evidence.

## Phase status (2026-12-13, end of Phase 6)

Phases 0–6 delivered, each stopping for review. The final status per requirement is in `docs/COMPLIANCE.md` under "Phase 6 final verification and audit", and open items are in `docs/limitations.md`. Next work, if continued:
- physical-device and cross-browser testing;
- real-user task sessions;
- a tail-incremental integrity scan to remove the ~4 ms at 50k on new buckets;
- a Dart port driven by the `src/core` fixtures;
- public deployment once permission and hosting credentials exist.
