# 05 Availability + Get + List Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-11  
**References:** PRD §6.1, §7 (#8–11, #10 API shape), §9.1 FR-3..FR-5 (shared rules), §9.3 FR-10..FR-12, §9.4 FR-16..FR-18/FR-20, §11 UC-4/UC-6/UC-7, §12 AC (confirmed record: get + list), §13 NFR-3 · SYSTEM_DESIGN §2 (Availability + Clock), §3.3 other API flows, §3.4 HTTP mapping + body shape, §6 ADR-3, §10 GET contracts · AI_WORKFLOW §6 feature 05 · `.cursor/rules/architecture-boundaries.mdc`, `timezone-hours.mdc`, `api-errors.mdc`, `nestjs-conventions.mdc`, `testing-standards.mdc`, `booking-concurrency.mdc` (read-path MUST NOT)

---

## Goal

Ship the three **read** APIs that complete the Scenario A demo surface beside create: **`GET /availability`** (read-only capacity preview sharing booking rules with **no** locks/writes), **`GET /appointments/:id`** (retrieve a confirmed aggregate), and **`GET /appointments`** list-by-day (dealership + local `Asia/Ho_Chi_Minh` calendar day, **paginated**). Clock-owned day bounds from plan 03 and create-path capacity/first-fit semantics from plan 04 are reused; this slice does **not** change the pessimistic booking transaction. Observability polish and exhaustive concurrency matrix stay in **06** / **07**.

---

## Acceptance Criteria

- [x] `GET /availability` accepts query **`dealershipId`**, **`vehicleId`**, **`serviceTypeId`**, **`startTime`** (ISO-8601) — **no** `customerId` — and evaluates the same capacity rules as create (hours via Clock, eligible active bays by `requiredBayType`, qualified active techs by skill, half-open overlap on **`CONFIRMED` only**, vehicle overlap, deterministic **first-fit** ascending bay then tech id).
- [x] Availability is **read-only**: **no** `FOR UPDATE`, **no** appointment insert/update/delete, **no** soft-holds. Response **200** body: `{ available: boolean, reason?: string, suggestedBayId?: string, suggestedTechnicianId?: string }`. When `available === true`, include first-fit bay/tech ids; when false due to capacity/vehicle, set `reason` to the matching product code (`NO_QUALIFIED_TECH` / `NO_BAY_AVAILABLE` / `NO_BAY_TECH_COMBINATION` / `VEHICLE_ALREADY_BOOKED`). Create must still re-check under locks (do not document preview as a reservation).
- [x] Availability validation errors use existing HTTP mapping: malformed query → **400** `VALIDATION_ERROR`; past / entire `[start, end)` outside hours → **400** `OUTSIDE_OPERATING_HOURS`; unknown dealership / vehicle / service type → **404** with the corresponding `*_NOT_FOUND` code. Capacity/vehicle infeasibility is **not** a 409 on preview — it is **200** + `available: false` + `reason`.
- [x] `GET /appointments/:id` returns **200** with the appointment aggregate (same field intent as create success: id, status, start/end, timezone `Asia/Ho_Chi_Minh`, customer, vehicle, service type + duration, assigned technician, assigned bay, dealership). Missing id → **404** `APPOINTMENT_NOT_FOUND` (stable code; fills Design §3.3 “404 if missing” gap not listed in §3.4 table).
- [x] `GET /appointments` list-by-day requires **`dealershipId`** + **`date`** (`YYYY-MM-DD`); optional **`page`** (default `1`, 1-based) and **`limit`** (default `20`, enforce a documented max e.g. `100`). Interpret `date` via Clock `localDayUtcBounds` in **`Asia/Ho_Chi_Minh`**; query that dealership’s appointments whose interval **intersects** the half-open local-day UTC window (`start < dayEnd AND end > dayStart`). Unknown dealership → **404** `DEALERSHIP_NOT_FOUND`; bad date/page/limit → **400** `VALIDATION_ERROR`.
- [x] List success **200** body: page of appointment summaries (sufficient for Swagger demo) + pagination metadata `{ page, limit, total }` (or equivalent). Empty day → empty `items`/`data` with `total: 0`, not 404.
- [x] Controllers stay thin (DTO/query validation + Swagger + delegate). Capacity/overlap/first-fit and list windowing live in Availability / Appointments (read) services + shared persistence helpers — **not** in controllers. Prefer shared read helpers with booking so NFR-3 holds; booking’s locked write path remains the only place that acquires `FOR UPDATE`.
- [x] Automated tests cover: available true + suggested first-fit ids; available false for vehicle overlap / empty candidates / no free pair; hours → 400 on availability; get-by-id happy + not-found; list-by-day intersects local day (incl. appointment spanning midnight edge if fixtureable) + pagination page/limit/total; back-to-back half-open consistency with create rules where touched.
- [x] Stack locks respected: **no** cancel API, Redis, auth, soft-holds, VIN-on-create, `Idempotency-Key`, changing POST lock order, or observability middleware beyond what’s already present.

---

## Task List

1. [x] Flesh out `src/availability/`:
   - `availability.module.ts` — import `PrismaModule`, `ClockModule`; register controller + service (+ optional repository).
   - `dto/availability-query.dto.ts` — `class-validator` + `@ApiProperty` for `dealershipId`, `vehicleId`, `serviceTypeId`, `startTime`.
   - `availability.controller.ts` — `GET /availability` only; `@ApiTags('availability')`.
   - `availability.service.ts` — orchestration matching Design §3.3 (validate → hours → eligible sets → read-only overlap → first-fit preview).
2. [x] Extract or reuse **read-only** persistence helpers shared with booking where practical (candidates by dealership/skill/bay type `ORDER BY id ASC`, half-open occupancy checks, first-fit pair selection). **Must not** call `FOR UPDATE` from the availability path. Do not weaken plan-04 booking locks while extracting.
3. [x] Extend `src/appointments/` for reads (keep create on existing controller or split if clearer — one module is fine):
   - `GET /appointments/:id` — load appointment + associations; map missing → `APPOINTMENT_NOT_FOUND`.
   - `GET /appointments` — query DTO: `dealershipId`, `date`, `page?`, `limit?`; service uses Clock `localDayUtcBounds`; Prisma findMany + count with intersect predicate; return paginated body.
   - Response DTOs for get + list items (reuse / mirror create aggregate shape where fields match).
4. [x] Domain error + filter: ensure `APPOINTMENT_NOT_FOUND` → 404 `{ code, message }`; availability capacity reasons stay on the **success** DTO, not as thrown 409s.
5. [x] OpenAPI: document all three GETs (query params, response schemas, key error codes). Swagger must support UC-4 / UC-6 / UC-7 walkthrough after a POST create.
6. [x] Tests (Jest; service/integration preferred):
   - Availability: free slot → `available: true` + lowest eligible free bay/tech ids.
   - Availability: overlapping vehicle → `available: false`, `reason: VEHICLE_ALREADY_BOOKED`.
   - Availability: skill / bay-type / no-combination fixtures → correct `reason` codes.
   - Availability: outside hours / past → 400 `OUTSIDE_OPERATING_HOURS` (not `available: false`).
   - Get: after create (or seed fixture) → 200 aggregate; unknown UUID → 404 `APPOINTMENT_NOT_FOUND`.
   - List: seeded/created appointments on a known local day → present; wrong day excluded; `page`/`limit`/`total` correct; empty day → empty page.
7. [x] README: short “Preview / Get / List” Swagger or curl notes using seeded ids + example `date=YYYY-MM-DD`; state clearly that availability is informational (create re-checks under locks).

**Out of scope for this plan:**

- Changes to `POST /appointments` lock / first-fit / error differentiation (already **04**)
- Observability polish: request-id middleware, metrics/Prometheus, structured log sweep (→ **06**)
- Exhaustive concurrency / domain matrix expansion (→ **07**)
- Cancel / reschedule, Redis, auth, soft-holds, VIN-on-create, `Idempotency-Key`, optimistic versioning, GiST `EXCLUDE`, DB session `SET TIME ZONE`
- Returning 409 from `GET /availability` for capacity shortage (preview uses 200 + `available: false`)

---

## Validation Strategy

- **Commands:**
  - `npm run build` — compiles
  - `npm test` — new availability + get/list specs green (clock + booking suites still green)
  - Postgres up (`docker compose` per README); seed applied
  - `npm run start:dev` — Swagger shows `GET /availability`, `GET /appointments/{id}`, `GET /appointments`
- **Tests (required for this slice):**
  - Availability happy + first-fit suggestions
  - Availability `available: false` for vehicle + at least two of the three `NO_*` reason codes
  - Availability hours → 400 `OUTSIDE_OPERATING_HOURS`
  - Get-by-id 200 + 404 `APPOINTMENT_NOT_FOUND`
  - List-by-day filter by dealership + local day + pagination metadata
- **Swagger / manual:**
  1. Boot / health OK; open Swagger
  2. `GET /availability` for a free weekday OIL_CHANGE slot with seeded dealership/vehicle/service type → `available: true` + suggested bay/tech
  3. Create that slot via `POST /appointments` → 201; re-call availability for same dimensions → `available: false`, `reason: VEHICLE_ALREADY_BOOKED` (or capacity reason if vehicle free but resources taken)
  4. `GET /appointments/{id}` with created id → 200 aggregate matching create
  5. Unknown id → 404 `APPOINTMENT_NOT_FOUND`
  6. `GET /appointments?dealershipId=…&date=<that local day>&page=1&limit=20` → includes the created appointment; `total` ≥ 1
  7. Same query with a different `date` → empty or no that appointment
- **Concurrency:** not required to expand parallel-create matrix here; only assert availability never takes locks / never writes (code review + no transaction write in availability service). Heavier concurrency stays **07**.

---

## Design / PRD References

- `PRD.md`:
  - §6.1 in-scope preview, get-by-id, list-by-day
  - §7 #8 (half-open + CONFIRMED-only), #10 (API shape incl. GET availability / get / list; no cancel), #11 (pagination on list)
  - §9.1 / §9.3 shared capacity rules used by preview
  - §9.4 FR-16, FR-17, FR-18, FR-20
  - §11 UC-4 (preview then book), UC-6 (fetch), UC-7 (list by day)
  - §12 AC confirmed record (retrievable + list-by-day)
  - §13 NFR-3 (preview and create share business rules)
  - §14 error codes reused for hours / not-found / capacity `reason` strings
- `SYSTEM_DESIGN.md`:
  - §2 Availability Service + Clock (list-by-day bounds)
  - §3.3 `GET /availability`, `GET /appointments/{id}`, `GET /appointments` flows
  - §3.4 HTTP mapping for validation / hours / not-found (capacity 409 applies to **create**, not preview success body)
  - §6 ADR-3 (preview-only; list pagination)
  - §10 query/body contracts + list success metadata
- Rules: `architecture-boundaries.mdc`, `timezone-hours.mdc`, `api-errors.mdc`, `nestjs-conventions.mdc`, `testing-standards.mdc`; `booking-concurrency.mdc` applies as **negative** constraint on this slice (no `FOR UPDATE` on reads)

---

## Risks / Edge Cases

- **Preview vs create mismatch:** diverging overlap / first-fit / eligibility between Availability and Booking violates NFR-3 — share helpers or mirror carefully and test both.
- **Availability HTTP semantics:** treating capacity shortage as 409 on GET confuses UC-4; keep **200 + `available: false` + `reason`**. Hours/not-found remain hard errors.
- **Stale preview:** concurrent create can still fail after `available: true` — document in Swagger/README; never skip create locks because preview said yes.
- **List day intersection:** appointments that start previous local evening and end after midnight still belong on the queried day if they intersect the window; filtering on `start_at` date-only truncation is wrong.
- **Pagination:** enforce max `limit`; reject `page < 1` / non-integers as `VALIDATION_ERROR`.
- **`APPOINTMENT_NOT_FOUND`:** not in PRD §14 table — keep as implementation code consistent with other `*_NOT_FOUND`; do not invent cancel or soft-delete semantics.
- **Query param lock:** this plan locks availability to **dealershipId + vehicleId + serviceTypeId + startTime** (no `customerId`); do not silently add VIN or customer requirements.
- **Scope creep:** do not add request-id/metrics (06), cancel, or rewrite the booking transaction “while touching appointments.”

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
