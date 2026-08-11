# 03 Clock / Hours Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  


**Owner:** Do  
**Date:** 2026-08-11  
**References:** PRD §7 (#6–7), §9.2 FR-6/FR-7, §9.4 FR-18, §12 AC (hours), §14 `OUTSIDE_OPERATING_HOURS` · SYSTEM_DESIGN §2 (Clock helper), §3.1–3.2 (hours/past edges), §3.3 (list-by-day bounds), §3.4 HTTP mapping, §5 (luxon / date-fns-tz), locked assumptions #3–4 · AI_WORKFLOW §6 feature 03 · `.cursor/rules/timezone-hours.mdc`

---

## Goal

Ship an **app-layer Clock / Operating-Hours helper** that owns all dealership-local calendar math for v1: interpret ISO-8601 `startTime`, compute `end = start + durationMinutes`, enforce Mon–Fri **08:00–17:00** in **`Asia/Ho_Chi_Minh`**, require the **entire** half-open `[start, end)` to fit (finish by 17:00), reject past starts, and resolve list-by-day `[dayStart, dayEnd)` UTC bounds from a local calendar `date`. Persisted times remain `timestamptz` (UTC instants); the helper never relies on DB session timezone. This unblocks booking (04) and availability/list (05) without implementing those APIs or the locking path here.

---

## Acceptance Criteria

- [ ] A reusable Nest-injectable helper (e.g. `ClockService` / `OperatingHoursService` under `src/common/clock/` or `src/clock/`) evaluates operating hours in **`Asia/Ho_Chi_Minh` only** at the application layer (Luxon, date-fns-tz, or equivalent — Design §5).
- [ ] Given `start` (parsed ISO-8601) and `durationMinutes`, helper computes `end = start + duration` and validates that **entire** `[start, end)` lies inside Mon–Fri 08:00–17:00 local (end local time ≤ 17:00; weekends rejected).
- [ ] Past starts are rejected (relative to an injectable “now”; default = real wall clock). Product error code for hours/past failures is **`OUTSIDE_OPERATING_HOURS`** (Design §3.4 maps past + outside-hours both to this code / HTTP 400 when wired later).
- [ ] Helper exposes **list-by-day bounds**: input calendar `date` (local day in `Asia/Ho_Chi_Minh`) → UTC `timestamptz` range covering that local day for later Prisma queries (plan 05 consumes; 03 only implements the conversion API).
- [ ] Domain result shape is explicit and testable (e.g. `{ ok: true, start, end }` vs `{ ok: false, code: 'OUTSIDE_OPERATING_HOURS', message }`) — **no** Prisma calls, **no** booking orchestration, **no** REST create/availability/list endpoints in this plan.
- [ ] Unit tests cover: happy weekday interval; finish exactly at 17:00 (allowed); overrun past 17:00; weekend; past start; ISO parse edge; list-by-day span for a known local date (incl. awareness that VN is UTC+7 with no DST).
- [ ] Dependency for TZ math is added to `package.json`; `timezone-hours.mdc` invariants are not violated (no “set DB timezone and hope”).
- [ ] Stack locks respected: **no** Redis, cancel, auth, soft-holds, VIN-on-create, `FOR UPDATE` / booking txn, or appointment HTTP APIs.

---

## Task List

1. [ ] Choose and add one Design-approved TZ library (`luxon` **or** `date-fns-tz` + `date-fns`; prefer **luxon** for IANA zone + interval clarity unless repo already constrained). Add `@types` if needed.
2. [ ] Create module file layout (match existing stub style from 01):
   - e.g. `src/common/clock/clock.module.ts` (exportable), `clock.service.ts`, optional `operating-hours.ts` pure helpers, `clock.constants.ts` (`TIMEZONE = 'Asia/Ho_Chi_Minh'`, `OPEN = { hour: 8, minute: 0 }`, `CLOSE = { hour: 17, minute: 0 }`, weekdays Mon–Fri).
   - Wire `ClockModule` into `AppModule` (or mark `@Global()` if that matches how PrismaModule is shared) so 04/05 can inject without re-import debates.
3. [ ] Implement **time provider** seam for past-start tests: e.g. `now(): Date` defaulting to `new Date()`, overridable in unit tests (Nest custom provider or constructor inject). Do **not** build a full feature-flag/config clock UI.
4. [ ] Implement public helper API (names indicative; keep thin and pure where possible):
   - `parseStart(iso8601: string): Date` — reject malformed input with a clear validation failure (malformed may surface as `VALIDATION_ERROR` later; this plan may throw/return a distinct parse failure so controllers in 04 stay thin).
   - `computeEnd(start: Date, durationMinutes: number): Date`
   - `assertBookableInterval(start, durationMinutes)` / `evaluateBookableInterval(...)` — past check + entire-interval-within-hours; on failure return/throw domain error with code `OUTSIDE_OPERATING_HOURS`
   - `localDayUtcBounds(date: string /* YYYY-MM-DD */): { startUtc: Date; endUtc: Date }` — half-open local day `[00:00, nextDay 00:00)` in `Asia/Ho_Chi_Minh`, expressed as UTC instants
5. [ ] Encode hours rule precisely (document in code comments briefly + tests):
   - Local weekday ∈ {Mon…Fri}
   - Local start ≥ 08:00 and local end ≤ 17:00 (half-open finish-by-17:00 ⇒ end-at-17:00 allowed; end-after-17:00 rejected)
   - Interval must not cross outside the same local operating window (no “start Friday, end Saturday” via long duration)
6. [ ] Add focused unit specs: `clock.service.spec.ts` (or pure-helper specs) under `src/` Jest layout — cover AC cases in Validation Strategy below. No e2e/Supertest booking flows.
7. [ ] Optionally export a tiny **domain error type** shared later (`AppError` / `DomainError` with `code` + `message`) under `src/common/errors/` if zero-cost and keeps 04 from inventing a second shape — **do not** implement global ExceptionFilter HTTP mapping here (→ 04/06 as needed).
8. [ ] README: one short note under Setup/domain that operating hours are enforced in app layer (`Asia/Ho_Chi_Minh`, Mon–Fri 08:00–17:00, entire interval must fit); point to this plan / helper path. No new Swagger ops required.

**Out of scope for this plan:**

- Booking transaction, `SELECT … FOR UPDATE`, first-fit allocation, capacity error codes (`NO_*`, `VEHICLE_ALREADY_BOOKED`, `DUPLICATE_APPOINTMENT`) (→ **04**)
- `POST /appointments`, `GET /availability`, `GET /appointments/:id`, list-by-day HTTP + pagination (→ **04**/**05**) — 03 only supplies the day-bounds **function**
- Full exception filter ↔ HTTP status wiring demos via Swagger (unless already present for health)
- Observability polish (→ **06**)
- Concurrency / parallel-create suites (→ **07**)
- Cancel, Redis, auth, soft-holds, VIN-on-create, DB session `SET TIME ZONE`, GiST `EXCLUDE`

---

## Validation Strategy

- **Commands:**
  - `npm install` (after adding TZ dependency)
  - `npm run build` — compiles
  - `npm test` — new clock/hours unit specs green (existing smoke still green)
  - `npm run start:dev` — app still boots (ClockModule wired; no new required env vars)
- **Tests (required for this slice):**
  - Weekday 09:00 + 60 min → ok; end = start+60
  - Start 16:00 + 60 min → ok (ends exactly 17:00 local)
  - Start 16:00 + 90 min → `OUTSIDE_OPERATING_HOURS` (ALIGNMENT overrun)
  - Start 07:59 or end after close → reject
  - Saturday/Sunday start → reject
  - Start in the past (freeze `now`) → reject
  - `localDayUtcBounds('2026-08-11')` (Tue) → UTC range equals local midnight→midnight +07:00 (e.g. `2026-08-10T17:00:00.000Z` … `2026-08-11T17:00:00.000Z`)
  - Adjacent-booking half-open semantics are **not** claimed here beyond finish-by-17:00; bay/tech overlap tests stay in 04/07
- **Swagger / manual:** no new domain endpoints required; health + existing Swagger shell still load. Optional: call helper from a temporary REPL/unit-only demo — do **not** add a debug HTTP route “for convenience.”
- **Concurrency:** N/A (pure time rules; no locks).

---

## Design / PRD References

- `PRD.md`:
  - §7 Locked decisions #6 (timezone `Asia/Ho_Chi_Minh`), #7 (Mon–Fri 08:00–17:00; reject past; **entire** interval must fit / finish by 17:00)
  - §9.2 FR-6, FR-7 (hours + past)
  - §9.4 FR-18 (list-by-day uses dealership local day — helper supplies bounds for later API)
  - §12 AC — “Entire interval outside Mon–Fri 08:00–17:00 `Asia/Ho_Chi_Minh` is rejected”
  - §14 `OUTSIDE_OPERATING_HOURS`
- `SYSTEM_DESIGN.md`:
  - §2 Clock / Operating-Hours helper role (app-layer; controllers stay thin; DB stores `timestamptz`)
  - §3.1 sequence: booking calls CLK before txn
  - §3.2 edge table (past, entire interval, weekend)
  - §3.3 list-by-day: interpret `date` in `Asia/Ho_Chi_Minh` at app layer
  - §3.4 HTTP: past / outside hours → `OUTSIDE_OPERATING_HOURS` / 400 (mapping consumed in later plans)
  - §4.3 note: business-hour evaluation at application layer
  - §5 technology: luxon / date-fns-tz
  - Locked assumptions #3–4
- Rules: `.cursor/rules/timezone-hours.mdc`

---

## Risks / Edge Cases

- **Finish-by-17:00 vs half-open:** end **equal** to 17:00 local must be allowed (`[16:00, 17:00)` fits); end **after** 17:00 must reject. Off-by-one here breaks ALIGNMENT (90 min) latest-start demos.
- **Past vs hours code:** Design collapses both to `OUTSIDE_OPERATING_HOURS` — do not invent a separate `PAST_START` code unless PRD changes.
- **Malformed ISO vs hours failure:** keep parse/validation distinct from hours rejection so 04 can map `VALIDATION_ERROR` (400) vs `OUTSIDE_OPERATING_HOURS` (400) without ambiguity.
- **“Now” in tests:** without an injectable clock, past-start tests flake or become impossible — include the seam in this plan.
- **DST:** `Asia/Ho_Chi_Minh` has no DST; still use IANA zone APIs (do not hardcode `+07:00` string math alone for list-by-day / hours if the library can do zone-aware conversion — fixed offset constants in assertions are OK in tests).
- **Duration source:** helper takes `durationMinutes` as an argument; it does **not** load `ServiceType` from Prisma (catalog lookup stays in booking/availability services).
- **Scope creep:** do not implement booking “because hours are ready,” do not set Postgres `timezone`, do not add cancel/Redis/auth.

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
