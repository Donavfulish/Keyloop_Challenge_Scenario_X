# 07 Concurrency & Domain Tests Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-12  
**References:** PRD §4.1 (#4 concurrent-safe, #5 seed+tests), §9.3 FR-10..FR-14, §9.4 FR-19/FR-20, §11 UC-1..UC-5, §12 AC (full challenge bar — tests), §13 NFR-1/NFR-2, §14, §16 · SYSTEM_DESIGN §3.1–3.2, §3.4, §5 (Jest + parallel-create), §6 ADR-5, §7.4 (#3 parallel evidence) · AI_WORKFLOW §6 feature 07 · `.cursor/rules/testing-standards.mdc`, `booking-concurrency.mdc`, `api-errors.mdc`, `timezone-hours.mdc`, `architecture-boundaries.mdc`

---

## Goal

Close the challenge **test / AC delivery bar**: expand the **parallel-create concurrency matrix** and fill any remaining **domain-rule gaps** so PRD §12 acceptance criteria (qualification, bay type, overlap, vehicle conflict, concurrency, happy path, natural-key idempotency) are demonstrably covered by automated tests (plus a thin HTTP e2e concurrency proof). Plans **03–06** already shipped clock, booking locks, reads, and observability; this slice is **tests + harness/docs only** — no new product APIs, no lock-order or capacity-semantics changes, no Redis/cancel/auth.

---

## Acceptance Criteria

- [x] **Concurrency matrix (automated)** proves at most one success and no silent overwrite for at least these parallel `POST /appointments` (or `BookingService.create`) scenarios — each asserts loser gets a documented 409-class domain code and **exactly one** appointment row for the contended capacity:
  1. Overlapping intervals, **same vehicle** → winner + `VEHICLE_ALREADY_BOOKED` (already present in 04 — keep green; do not remove).
  2. Same start / scarce **qualified tech** (different vehicles) → winner + capacity code (`NO_BAY_TECH_COMBINATION` / `NO_QUALIFIED_TECH` as fixture dictates) (already present — keep green).
  3. Same start / scarce **eligible bay** (different vehicles, enough techs) → winner + capacity code (`NO_BAY_AVAILABLE` / `NO_BAY_TECH_COMBINATION` as fixture dictates) — **new if missing**.
  4. Identical natural key `(customerId, vehicleId, startTime)` fired in parallel → exactly one insert; loser `DUPLICATE_APPOINTMENT` (or equivalent unique-violation mapping) — **new if missing**.
  5. **N≥3** concurrent overlapping creates on one vehicle (or one scarce resource) → exactly one winner; others reject; appointment count matches winners — **new**.
- [x] **HTTP-level concurrency proof:** at least one Supertest/e2e (or Nest HTTP integration) case fires parallel `POST /appointments` against a running app + Postgres and asserts a single `201` and a single `409` with `{ code, message }` (not only service-layer `Promise.allSettled`).
- [x] **Domain AC gap fill** (add only if not already asserted elsewhere — inventory first, then add):
  - Inactive bay and/or inactive tech are excluded from candidates (book fails with correct `NO_*` when only inactive resources remain).
  - `ALIGNMENT` (or non–`OIL_CHANGE`) happy path assigns matching bay type + skill (first-fit).
  - Failed capacity / vehicle / duplicate paths leave **zero** new appointment rows (side-effect assertion already implied — keep explicit in new cases).
  - Clock edges that gate booking remain covered: weekend, finish exactly at 17:00 allowed, overrun past 17:00 rejected (prefer existing `clock.service.spec.ts`; wire booking only if a gap remains).
- [x] **AC → test traceability:** README (or a short `plans/07` appendix section in README “Running tests”) lists which specs cover PRD §12 bullets (resource-constrained booking, real-time availability rules, confirmed record get/list, concurrency). No invented product requirements.
- [x] Integration suites that share Compose Postgres continue to run **serially** (`npm test` already uses `jest --runInBand`); do not reintroduce parallel Jest workers for booking/availability specs.
- [x] Full suite green: `npm test` (and e2e command used for the HTTP concurrency case) with Postgres up + migrate + seed.
- [x] Stack locks respected: **no** cancel API, Redis, auth, soft-holds, `Idempotency-Key`, VIN-on-create, GiST `EXCLUDE`, optimistic locking as primary, changing `FOR UPDATE` order, or “fixing” production booking logic unless a test exposes a real bug (then fix minimally + evolve `.mdc` + `ai-log.md` per workflow).

---

## Task List

1. [x] **Inventory existing coverage** against the AC matrix above (booking / availability / clock / read / observability specs). Produce a short checklist in the implement session notes or README table; mark already-green items as “keep,” gaps as “add.”
2. [x] **Shared test helpers** (only if duplication hurts): e.g. `test/helpers/` or `src/appointments/__fixtures__/` for seed ids, temporary vehicle creation, scarce-bay fixture setup/teardown, and a small `assertSingleWinner(results, expectedLoserCode?)` helper. Prefer reusing `SEED_IDS` from seed — do not invent a second catalog.
3. [x] **Expand concurrency specs** (prefer extending `booking.service.spec.ts` or a dedicated `booking.concurrency.spec.ts` next to it):
   - Scarce-bay parallel create (different vehicles, same start).
   - Parallel identical natural key → one success + `DUPLICATE_APPOINTMENT`.
   - N≥3 parallel overlapping same-vehicle (or same scarce resource) → one winner.
   - Keep existing vehicle-overlap and scarce-tech parallel cases green.
4. [x] **HTTP concurrency e2e:** extend `test/app.e2e-spec.ts` or add `test/appointments-concurrency.e2e-spec.ts`:
   - Boot `AppModule` with real ValidationPipe / exception filter (same as production `main` wiring as far as practical).
   - Parallel `POST /appointments` with Supertest; assert status codes + error `code`; assert DB count via Prisma or follow-up `GET`.
   - Document in README that e2e needs Postgres + `.env` (align with existing comment).
5. [x] **Domain gap tests** only where inventory shows holes (inactive resource exclusion; ALIGNMENT happy path; explicit no-row-on-failure if not already clear). Do **not** duplicate the entire 04/05 suite “for completeness.”
6. [x] **README:** replace “Not yet (plan 07+)” with concurrency/AC coverage status; add AC→spec traceability bullets under Running tests; note how to run the HTTP concurrency e2e.
7. [x] If a concurrency or domain bug is found while writing tests: minimal production fix → update/create focused `.mdc` → `ai-log.md` entry → re-run suite (evolution loop). Do not expand into observability or OpenAPI polish. (N/A — no production bug found.)

**Out of scope for this plan:**

- New REST endpoints or DTO/API contract changes (beyond test clients)
- Changing lock order, first-fit algorithm, or error-code semantics “for cleaner tests”
- Load/perf benchmarking, chaos, multi-instance / Redis distributed locks (Design §8)
- Full OpenTelemetry, auth, cancel/reschedule, soft-holds, `Idempotency-Key`, VIN-on-create
- Rewriting all prior unit tests into e2e; exhaustive combinatorial explosion of every error code × HTTP method
- Submission video / final README AI narrative polish beyond the test-status lines needed for this slice

---

## Validation Strategy

- **Commands:**
  - Postgres up + migrate + seed per README
  - `npm test` — full unit/integration suite green (`--runInBand`)
  - `npm run test:e2e` (or the package script used for the new HTTP concurrency file) — concurrency e2e green
  - `npm run build` — still compiles (no accidental prod breakage)
- **Tests (required for this slice):**
  - Matrix items 3–5 above (scarce bay, parallel duplicate natural key, N≥3) if not already present
  - HTTP parallel create → single `201` + single `409` with stable `code`
  - Any domain gaps identified in inventory (inactive resource and/or ALIGNMENT happy path)
  - Prior 03–06 suites remain green (no flaky shared-DB races)
- **Swagger / manual:**
  1. Optional smoke: README demo script still works (create → conflict → availability → get → list) — no Swagger feature work expected.
  2. If a production bug was fixed during this slice, re-demo that specific conflict path in Swagger once.
- **Concurrency:** primary deliverable of this plan — automated matrix + HTTP proof; do not claim “done” on narrative alone.

---

## Design / PRD References

- `PRD.md`:
  - §4.1 Goals #4 (safe concurrent booking), #5 (seed + tests for walkthrough)
  - §9.3 FR-10..FR-14 (half-open, CONFIRMED-only, first-fit, concurrent losers, no side effects)
  - §9.4 FR-19, FR-20 (natural-key idempotency, stable error codes)
  - §11 UC-1..UC-5 (happy, capacity conflict, vehicle booked, preview-then-book intent, duplicate natural key)
  - §12 AC — tests cover core business logic (qualification, bay type, overlap, vehicle conflict, concurrency/conflict, happy path)
  - §13 NFR-1 / NFR-2 (no double-book; atomic create)
  - §14 error catalog (`VEHICLE_ALREADY_BOOKED`, `NO_*`, `DUPLICATE_APPOINTMENT`, `CONFLICT`)
  - §16 success metrics — automated tests for concurrency/conflict
- `SYSTEM_DESIGN.md`:
  - §3.1 critical path + why locks prevent double-booking
  - §3.2 edge-case table (inactive, adjacent, vehicle overlap, duplicate, lock timeout → `CONFLICT`)
  - §3.4 HTTP mapping (201 / 409 body shape for e2e assertions)
  - §5 Jest + Supertest; include parallel-create concurrency case
  - §6 ADR-5 pessimistic locking
  - §7.4 demo/debug — evidence parallel creates yield a single winner
- `AI_WORKFLOW.md` §6 row **07**; §9 DoD — locking path tested under concurrency; Must ACs covered by tests
- Rules: `testing-standards.mdc`, `booking-concurrency.mdc`, `api-errors.mdc`, `timezone-hours.mdc`, `architecture-boundaries.mdc`

---

## Risks / Edge Cases

- **Flaky parallel tests:** use distinct start times / vehicles per case; clean appointments between cases; keep Jest `--runInBand`; avoid sharing one scarce fixture across overlapping `it` blocks without teardown.
- **Wrong loser code:** scarce-bay vs scarce-tech fixtures must match Design differentiation (`NO_BAY_AVAILABLE` vs `NO_BAY_TECH_COMBINATION` vs `NO_QUALIFIED_TECH`) — assert the code the **current** booking service emits for that fixture; do not “fix” production codes to match a preferred test name unless inventory proves a real bug vs Design §3.2.
- **Parallel natural key vs vehicle overlap:** identical `(customer, vehicle, start)` → `DUPLICATE_APPOINTMENT`; overlapping **different** starts same vehicle → `VEHICLE_ALREADY_BOOKED` — keep these distinct in the matrix.
- **E2e wiring drift:** HTTP test must use the same pipes/filters as `main.ts` or assertions on `{ code, message }` will false-fail.
- **Lock timeout rarity:** optional assertion for `CONFLICT` only if `lock_timeout` is configured and reliably reproducible; do not block the slice on flaky timeout simulation.
- **Scope creep:** do not re-open optimistic vs pessimistic, add Redis, or rewrite booking “while improving tests.”
- **Test-only schema changes:** forbidden — use seed + temporary rows in transactions/tests only.

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
