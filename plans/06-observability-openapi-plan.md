# 06 Observability + OpenAPI Polish Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-12  
**References:** PRD §4.1 (#5 seed+Swagger demo), §6.2 delivery boundary, §12 AC (OpenAPI/Swagger demo bar), §13 NFR-4 · SYSTEM_DESIGN §1–§2 (Cross-cutting), §5 (Pino/Nest logger), §7 Observability (full), §8 (full OTel deferred), §10 API surface (docs polish only) · AI_WORKFLOW §6 feature 06 · `.cursor/rules/architecture-boundaries.mdc`, `nestjs-conventions.mdc`, `api-errors.mdc`

---

## Goal

Ship the Design **§7 observability strategy** and **OpenAPI/Swagger polish** so booking attempts are correlatable in logs/metrics and the four APIs are demo-ready for Swagger/Postman walkthroughs (PRD NFR-4 + challenge delivery bar). This slice adds request-id correlation, structured booking outcome logs, booking-path metrics (Prometheus text **or** equivalent log metric events), and documentation/examples polish — **without** changing booking locks, capacity rules, or adding cancel/auth/Redis/OTel.

---

## Acceptance Criteria

- [ ] Middleware (or Nest middleware/interceptor equivalent) **honors inbound `X-Request-Id`** when present (non-empty string) or **generates a UUID**; **echoes the same id** on every HTTP response (`X-Request-Id` response header).
- [ ] Structured logs on the **booking create path** include at least: `requestId`, `route` (or method+path), `dealershipId`, `vehicleId`, `appointmentId` (when created), `outcome` ∈ `{ created | conflict | validation | not_found }`, `errorCode` (when rejected), `durationMs`, and on success `bayId` / `technicianId`. Use Nest structured logger **or** Pino — one choice, JSON-friendly fields (no real PII; seed data only).
- [ ] Booking-path **metrics** are instrumented per Design §7.3:
  - `appointments_created_total` (counter)
  - `appointments_rejected_total` labeled/keyed by error `code`
  - `booking_transaction_duration_ms` (histogram, timer, or logged duration that can be demoed)
  - Prefer a simple **`GET /metrics`** Prometheus text exposition; if that threatens schedule, **log metric events** with the same names/fields is acceptable — pick **one** approach and document it in README.
- [ ] OpenAPI/Swagger polish: DocumentBuilder title/description/version reflect the live API; all four endpoints (`POST /appointments`, `GET /availability`, `GET /appointments/:id`, `GET /appointments`) have clear `@ApiOperation` summaries + documented success/error responses; DTOs expose **seed-friendly `@ApiProperty` examples** (stable UUIDs from seed/README) where helpful; document `X-Request-Id` as optional request header and that it is returned on responses; error body shape `{ code, message }` is visible in Swagger for key 400/404/409 cases.
- [ ] README: short **Observability** subsection (request id, log fields, metrics endpoint or log-metric approach) + ensure the existing **Swagger / Postman demo script** remains a complete happy-path → conflict → preview → get → list walkthrough (polish only; do not invent new product APIs).
- [ ] Controllers stay thin; observability lives in **cross-cutting** middleware/interceptor + booking service instrumentation (or a small metrics helper) — **no** Prisma in controllers; **no** change to `FOR UPDATE` order or capacity semantics.
- [ ] Automated tests cover: request-id generate + honor + echo; booking metrics/counters increment on at least one success and one rejection path (unit or light integration). Existing clock/booking/availability suites remain green.
- [ ] Stack locks respected: **no** full OpenTelemetry → Jaeger/Grafana, Redis, auth, cancel, soft-holds, `Idempotency-Key`, VIN-on-create, or rewriting the booking transaction “for better logs.”

---

## Task List

1. [ ] Add cross-cutting request correlation under `src/common/` (e.g. `request-id.middleware.ts` + optional `RequestId` ALS/async-local or request-scoped holder):
   - Read `X-Request-Id` or generate UUID.
   - Set response header.
   - Make `requestId` available to booking logs (ALS, interceptor, or request object attachment — keep Nest-idiomatic).
2. [ ] Wire middleware/interceptor in `AppModule` / `main.ts` so **all** routes (including health) get the header; do not break ValidationPipe / `DomainExceptionFilter`.
3. [ ] Instrument `BookingService.create` (or thin wrapper) for **outcome logs** + **durationMs** around the create attempt (include txn time in duration; keep txn itself free of sleep/external HTTP). Map domain outcomes to Design §7.1 `outcome` values; attach `errorCode` from existing domain errors.
4. [ ] Add metrics helper (e.g. `src/common/metrics/booking-metrics.ts`):
   - Increment created / rejected-by-code; record duration.
   - Expose `GET /metrics` (dedicated thin controller OK) **or** emit structured metric log lines — document choice in README.
5. [ ] OpenAPI polish (no new domain endpoints):
   - Refresh `DocumentBuilder` description (mention request-id + four APIs + create re-checks under locks).
   - Ensure Swagger examples on create/availability/list query DTOs use README seed UUIDs.
   - Add `@ApiHeader` (or equivalent) for optional `X-Request-Id` on appointments/availability controllers.
   - Document error response schema consistently (`{ code, message }`) for mapped statuses already returned by the filter.
6. [ ] Tests:
   - Request-id: missing header → response has UUID-shaped `X-Request-Id`; provided header → echoed unchanged.
   - Metrics/logs: create success bumps `appointments_created_total` (or equivalent assertion); one conflict/validation rejection bumps rejected counter for that code (mock logger/metrics if needed).
7. [ ] README: Observability subsection + confirm demo script steps still match shipped APIs; update “Not yet (plan 06+)” status line for this slice.

**Out of scope for this plan:**

- Exhaustive concurrency / domain AC matrix expansion (→ **07**)
- Changing `POST /appointments` lock order, first-fit, or error differentiation (already **04**)
- Availability/get/list business-rule changes (already **05**)
- Full OpenTelemetry, Jaeger, Grafana, distributed tracing exporters (Design §8 deferred)
- Auth, cancel/reschedule, Redis, soft-holds, `Idempotency-Key`, VIN-on-create
- Logging real PII or production APM dashboards

---

## Validation Strategy

- **Commands:**
  - `npm run build` — compiles
  - `npm test` — new request-id / metrics specs green; prior suites still green
  - Postgres up + seed per README; `npm run start:dev`
- **Tests (required for this slice):**
  - Request-id generate + honor + echo
  - Booking created counter (or log-metric spy) on success
  - Booking rejected counter for at least one known `code` (e.g. `DUPLICATE_APPOINTMENT` or `OUTSIDE_OPERATING_HOURS`)
- **Swagger / manual:**
  1. Open `/api` — four operations visible; examples usable; description mentions create locks + availability preview-only.
  2. Call `GET /health` (or any route) without `X-Request-Id` → response includes `X-Request-Id`; call again with a custom id → same id echoed.
  3. `POST /appointments` happy path → `201`; logs show `outcome=created`, `requestId`, bay/tech ids; metrics show created increment (hit `/metrics` or inspect log metric lines).
  4. Force a rejection (duplicate body or outside hours) → structured log `outcome` + `errorCode`; rejected metric for that code increments.
  5. Smoke the README demo script steps 1–9 still work (create → conflict demos → availability → get → list) with request ids present on responses.
- **Concurrency:** not required in this slice (deferred to **07**); do not claim parallel-create proof here.

---

## Design / PRD References

- `PRD.md`:
  - §4.1 Goals #5 (seed + Swagger/Postman walkthrough)
  - §6.2 Backend-only; Swagger/Postman as client
  - §12 AC — OpenAPI/Swagger suitable for demo video
  - §13 NFR-4 Observability (traceable booking attempts; strategy in Design)
  - §14 Error catalog (codes appear in logs/metrics labels — mapping unchanged)
- `SYSTEM_DESIGN.md`:
  - §1–§2 Cross-cutting: Request ID · Structured Logs · Metrics · Exception Filter
  - §5 Technologies — Pino or Nest structured logger
  - §7 Strategy for Observability (logging fields, correlation, metrics table, demo watches)
  - §8 Future — full OTel deferred (explicit non-goal for this plan)
  - §10 API surface — documentation/examples only; no path/shape changes beyond headers/docs
- `AI_WORKFLOW.md` §6 row **06**

---

## Risks / Edge Cases

- **Request-id propagation:** ensure domain exception responses still include `X-Request-Id` (middleware/interceptor must run for error paths, not only 2xx).
- **Log noise vs signal:** instrument **booking create** richly; keep list/get/availability at request-level correlation only unless already trivial — avoid flooding logs on list pagination.
- **Metrics vs schedule:** if Prometheus exposition slips, fall back to structured metric log events with the same names — do not block the slice on prom-client polish.
- **No PII:** never log emails/VINs as first-class fields; ids only (synthetic seed data).
- **Do not weaken locking:** logging/metrics around the txn must not move overlap checks outside locks or add external I/O inside the transaction.
- **Header casing:** treat `X-Request-Id` case-insensitively on inbound (HTTP header norms); always set a consistent outbound header name.
- **Scope creep:** do not start plan-07 parallel-create suites “while adding metrics.”

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
