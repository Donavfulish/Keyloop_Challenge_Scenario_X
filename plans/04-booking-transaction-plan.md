# 04 Booking Transaction Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-11  
**References:** PRD §7 (#1–2, #8–15), §9.1 FR-1..FR-5, §9.2 FR-8/FR-9, §9.3 FR-10..FR-14, §9.4 FR-15/FR-19/FR-20, §11 UC-1/UC-2/UC-3/UC-5, §12 AC (booking + vehicle conflict), §14 · SYSTEM_DESIGN §2 (Booking service + Persistence), §3.1–3.2 (critical path + edges), §3.4 HTTP mapping, §6 ADR-3/ADR-5, §10 create API · AI_WORKFLOW §6 feature 04 · `.cursor/rules/booking-concurrency.mdc`, `api-errors.mdc`, `architecture-boundaries.mdc`, `timezone-hours.mdc`, `nestjs-conventions.mdc`, `testing-standards.mdc`

---

## Goal

Ship the atomic **`POST /appointments`** booking transaction: validate inputs and hours (via existing Clock helper from 03), resolve duration from service type, then in one PostgreSQL interactive transaction acquire mandatory pessimistic locks (`SELECT … FOR UPDATE` on **vehicle + candidate bays + candidate techs** in fixed order), enforce half-open overlap + first-fit allocation, insert a **`CONFIRMED`** appointment, and map all Design §3.4 failure codes to HTTP `{ code, message }`. This is the concurrency-critical write path for Scenario A; availability preview, get-by-id, and list-by-day stay in plan **05**.

---

## Acceptance Criteria

- [x] `POST /appointments` accepts body `{ dealershipId, customerId, vehicleId, serviceTypeId, startTime }` (ISO-8601) — **not** VIN — and returns **201** with appointment aggregate on success: id, status `CONFIRMED`, start/end, timezone `Asia/Ho_Chi_Minh`, customer, vehicle, service type (+ duration), assigned technician, assigned bay, dealership.
- [x] Before txn: load dealership / customer / vehicle / service type; missing refs → **404** with `DEALERSHIP_NOT_FOUND` / `CUSTOMER_NOT_FOUND` / `VEHICLE_NOT_FOUND` / `SERVICE_TYPE_NOT_FOUND`. Malformed DTO / bad ISO → **400** `VALIDATION_ERROR`. Past start or entire `[start, end)` outside Mon–Fri 08:00–17:00 local → **400** `OUTSIDE_OPERATING_HOURS` (Clock helper only; no DB session TZ).
- [x] Inside a **single** interactive transaction: select eligible active bays (`bay_type = requiredBayType`, same dealership) and qualified active techs (`requiredSkill ∈ skills`, same dealership), both **ORDER BY id ASC**; then `FOR UPDATE` **vehicle → bay ids ASC → tech ids ASC** before any occupancy reads that decide confirmation.
- [x] Overlap uses half-open rule `existing.start < end AND existing.end > start`; only **`CONFIRMED`** blocks. Vehicle overlap → **409** `VEHICLE_ALREADY_BOOKED` (no insert).
- [x] Allocation is deterministic **first-fit** (ascending bay id, then ascending tech id) for a pair both free on `[start, end)`. On failure: **409** with `NO_QUALIFIED_TECH` / `NO_BAY_AVAILABLE` / `NO_BAY_TECH_COMBINATION` per Design §3.2 differentiation; **no** appointment row left behind.
- [x] Insert sets `status = CONFIRMED`, `end_at = start + durationMinutes`. Unique `(customer_id, vehicle_id, start_at)` violation → **409** `DUPLICATE_APPOINTMENT`. Lock timeout / lost-race style failure (if configured) → **409** `CONFLICT`.
- [x] Controllers stay thin (DTO + HTTP mapping only); locking/overlap/first-fit live in booking service + Prisma/`$queryRaw` persistence path — not in the controller. Error body shape `{ code, message }`.
- [x] Automated tests cover happy path, hours rejection (wiring), not-found, vehicle overlap, qualification / bay-type / no-combination conflicts, back-to-back half-open success, natural-key duplicate, and **at least one parallel-create** case proving a single winner (expand exhaustive suite in **07** if needed).
- [x] Stack locks respected: **no** cancel API, Redis, auth, soft-holds, `Idempotency-Key`, optimistic `@version` as primary guard, VIN-on-create, `GET /availability`, get-by-id, or list-by-day in this plan.

---

## Task List

1. [x] Flesh out `src/appointments/` module (replace empty stub):
   - `appointments.module.ts` — import `PrismaModule`, `ClockModule`; register controller + booking service (+ optional repository).
   - `dto/create-appointment.dto.ts` — `class-validator` + `@ApiProperty` for the five create fields.
   - `appointments.controller.ts` — `POST /appointments` only; Swagger tags; map domain errors → HTTP (via filter or local mapper).
   - `appointments.service.ts` (or `booking.service.ts`) — orchestration matching Design §3.1 sequence.
2. [x] Ensure shared domain error + HTTP filter:
   - Reuse/extend `src/common/errors/domain-error.ts` (from 03) with all create-path codes.
   - Add (or complete) a global `ExceptionFilter` that maps Design §3.4 codes → status + `{ code, message }` (`VALIDATION_ERROR` 400, `OUTSIDE_OPERATING_HOURS` 400, `*_NOT_FOUND` 404, capacity/idempotency/`CONFLICT` 409, success create **201**).
3. [x] Implement **pre-txn** validation in booking service:
   - Load refs by id; throw typed not-found codes.
   - Resolve `durationMinutes` from service type; call Clock `evaluateBookableInterval` / equivalent; propagate `OUTSIDE_OPERATING_HOURS`.
   - Keep dealership.timezone assumed `Asia/Ho_Chi_Minh` (seeded); do not invent per-row TZ math beyond Clock.
4. [x] Implement persistence helpers used **inside** `prisma.$transaction` (interactive):
   - Query eligible bays + qualified techs (`ORDER BY id ASC`).
   - Raw SQL `SELECT … FOR UPDATE` on vehicle, then candidate bay ids, then candidate tech ids (stable lock order per `booking-concurrency.mdc`).
   - Overlap queries for vehicle / bay / tech with half-open predicate and `status = 'CONFIRMED'`.
   - Insert appointment; catch Prisma unique violation → `DUPLICATE_APPOINTMENT`.
   - Keep txn short; **no** external HTTP / sleep inside the transaction.
5. [x] Implement first-fit + capacity error differentiation (document briefly in service comments + tests):
   - Empty qualified-tech candidate set → `NO_QUALIFIED_TECH`.
   - Empty eligible-bay candidate set → `NO_BAY_AVAILABLE`.
   - Candidates exist but no free pair (e.g. overlapping occupancy so individuals free at different times but never together) → `NO_BAY_TECH_COMBINATION`.
   - Prefer checking vehicle overlap **after** locks, **before** allocation insert.
6. [x] Response mapping: serialize create success body per Design §10 (include assigned bay/tech ids and nested summary fields sufficient for Swagger demo; do not add get/list endpoints here).
7. [x] Wire OpenAPI: `@ApiTags('appointments')`, body/response schemas, documented error responses for key codes. Swagger must show `POST /appointments` for walkthrough.
8. [x] Tests (Jest; prefer service/integration over trivial DTO-only):
   - Happy path: OIL_CHANGE (or seeded type) inside hours → 201, `CONFIRMED`, bay+tech assigned, first-fit = lowest eligible free ids.
   - Outside hours / past → 400 `OUTSIDE_OPERATING_HOURS`.
   - Unknown ids → 404 correct codes.
   - Overlapping same vehicle → 409 `VEHICLE_ALREADY_BOOKED`.
   - Adjacent back-to-back (end == next start) → both succeed.
   - Skill / bay-type shortage fixtures → `NO_QUALIFIED_TECH` / `NO_BAY_AVAILABLE`.
   - Same natural key retry → `DUPLICATE_APPOINTMENT`.
   - Parallel creates on shared bay/tech and/or overlapping vehicle → exactly one 201 (other 409).
9. [x] README: short “Book an appointment” curl/Swagger note using seeded ids from plan 02; mention pessimistic lock path at a high level. No cancel/Redis/auth docs as if in scope.

**Out of scope for this plan:**

- `GET /availability`, `GET /appointments/:id`, `GET /appointments` list-by-day + pagination (→ **05**)
- Observability polish: request-id middleware metrics/Prometheus (→ **06**) — structured log lines on create outcome are OK if cheap, not required to finish 04
- Exhaustive domain/concurrency matrix beyond AC above (→ **07** may deepen)
- Cancel / reschedule, Redis, auth, soft-holds, VIN-on-create, `Idempotency-Key`, GiST `EXCLUDE`, optimistic locking as primary, DB session `SET TIME ZONE`

---

## Validation Strategy

- **Commands:**
  - `npm run build` — compiles
  - `npm test` — new appointment/booking specs green (clock + prior suites still green)
  - Ensure Postgres up (`docker compose` per README); seed applied
  - `npm run start:dev` — Swagger loads `POST /appointments`
- **Tests (required for this slice):**
  - Happy create + first-fit assignment
  - `OUTSIDE_OPERATING_HOURS` / `VALIDATION_ERROR` / each `*_NOT_FOUND`
  - `VEHICLE_ALREADY_BOOKED` overlapping interval
  - Back-to-back half-open success
  - `NO_QUALIFIED_TECH` / `NO_BAY_AVAILABLE` / `NO_BAY_TECH_COMBINATION` (at least two of three explicitly if seed allows all three)
  - `DUPLICATE_APPOINTMENT` on identical natural key
  - Parallel create: only one winner for conflicting resources / overlapping vehicle
- **Swagger / manual:**
  1. Health (or app boot) OK
  2. Create OIL_CHANGE for seeded customer/vehicle at a weekday 09:00+07:00 → 201 + bay/tech
  3. Retry same body → 409 `DUPLICATE_APPOINTMENT`
  4. Overlapping start for same vehicle → 409 `VEHICLE_ALREADY_BOOKED`
  5. Weekend or 16:30+90min ALIGNMENT → 400 `OUTSIDE_OPERATING_HOURS`
  6. Unknown `vehicleId` → 404 `VEHICLE_NOT_FOUND`
- **Concurrency:** parallel-create automated test required in this slice (prove Design ADR-5); deeper stress / multi-case matrix may land in **07**.

---

## Design / PRD References

- `PRD.md`:
  - §7 locks #1–2 (`vehicleId` / `customerId`), #8–9 (half-open / first-fit), #10–15 (API shape, concurrency, failure, idempotency, CONFIRMED only)
  - §9.1 FR-1..FR-5 (atomic bay+tech confirm)
  - §9.2 FR-8, FR-9 (not-found, `VEHICLE_ALREADY_BOOKED`)
  - §9.3 FR-10..FR-14 (overlap, CONFIRMED-only capacity, first-fit, concurrent losers, no side effects)
  - §9.4 FR-15, FR-19, FR-20 (POST create, natural-key idempotency, error codes)
  - §11 UC-1, UC-2, UC-3, UC-5
  - §12 AC (resource-constrained booking + vehicle conflict + concurrent creates)
  - §14 error catalog
- `SYSTEM_DESIGN.md`:
  - §2 Booking Service + Persistence Adapter roles (`FOR UPDATE` via raw SQL)
  - §3.1 sequence diagram (critical path) + lock order
  - §3.2 edge-case table
  - §3.4 HTTP status mapping + error body shape
  - §4.2–4.3 CONFIRMED-only occupancy; unique natural key
  - §6 ADR-3 (atomic create, DB-only idempotency), ADR-5 (pessimistic locking)
  - §10 create request/response contract
- Rules: `booking-concurrency.mdc`, `api-errors.mdc`, `architecture-boundaries.mdc`, `timezone-hours.mdc`, `nestjs-conventions.mdc`, `testing-standards.mdc`

---

## Risks / Edge Cases

- **Lock set completeness:** locking bays/techs but **skipping vehicle** is an explicit FAIL against Design/rules — vehicle must be locked even when dealership ids differ across concurrent clients.
- **Lock order / deadlocks:** always vehicle → bays ASC → techs ASC; never lock in request-body order.
- **TOCTOU:** do not check capacity outside the txn then insert unlocked; preview logic must not ship here as a substitute.
- **Empty candidates vs no free pair:** wrong error-code branching confuses reviewers — follow Design §3.2 (empty set vs combination).
- **Half-open adjacency:** `end == next.start` must succeed; using `<=`/`>=` incorrectly will false-conflict back-to-back demos.
- **Unique vs vehicle overlap:** identical natural key → `DUPLICATE_APPOINTMENT`; overlapping different start → `VEHICLE_ALREADY_BOOKED` — do not collapse these codes.
- **Hours vs booking:** Clock stays authoritative for past/hours; booking must not reimplement TZ math ad hoc.
- **Prisma `$queryRaw` + tx client:** use the transaction client for raw locks and writes so locks are not on a different connection.
- **Scope creep:** do not add get/list/availability “to verify create,” cancel, Redis, or optimistic version columns as the primary guard.

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
