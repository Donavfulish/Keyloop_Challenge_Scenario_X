# System Design: Unified Service Scheduler

**Product:** Keyloop Technical Assessment — Scenario A (Ownership)  
**Layer:** Backend service (REST + PostgreSQL); client mocked via OpenAPI / Swagger UI / Postman  
**Status:** Finalized for implementation  
**Related docs:** [`PRD.md`](./PRD.md) (product contract) · [`CONTEXT.md`](./CONTEXT.md) (challenge brief) · [`SCENARIO_A_RESEARCH.md`](./SCENARIO_A_RESEARCH.md) (domain research)

> This document fulfills Keyloop Part 1 mandatory sections (architecture diagram, component roles, data flow, technologies with justifications, observability strategy, dedicated GenAI design section) and expands with schema, ADRs/assumptions, API contract mapping, and future considerations aligned to the locked PRD.

---

## 1. Architecture Diagram

High-level topology: a single NestJS backend owns booking rules and talks to **one monolithic PostgreSQL database** that is the source of truth for capacity. Capacity is derived from **individual ServiceBay and Technician rows** (resource-level tracking), not abstract capacity counters.

**Scale assumption:** v1 targets **single-dealership demo load** (one primary seeded dealership is sufficient). The API still requires `dealershipId` for correctness and future multi-location readiness, without distributed services.

```mermaid
flowchart LR
  subgraph Clients["Mocked Frontend / Demo Clients"]
    SW["Swagger UI"]
    PM["Postman / curl"]
  end

  subgraph Backend["NestJS Backend (Node.js + TypeScript)"]
    API["API Layer<br/>Controllers + DTO Validation + OpenAPI"]
    DOM["Domain / Application Services<br/>Booking · Availability · Clock/Hours"]
    PER["Persistence Adapter<br/>Prisma Client + raw SQL FOR UPDATE"]
    XCUT["Cross-cutting<br/>Request ID · Structured Logs · Metrics · Exception Filter"]
    API --> DOM
    DOM --> PER
    API -.-> XCUT
    DOM -.-> XCUT
    PER -.-> XCUT
  end

  subgraph Data["PostgreSQL (Monolithic System of Record)"]
    DB[(Unified Service Scheduler DB<br/>Catalog · Resources · Appointments<br/>Unique constraints · Indexes)]
  end

  SW -->|HTTPS JSON| API
  PM -->|HTTPS JSON| API
  PER -->|TCP SQL / Txn| DB
```

**Architectural style:** modular monolith. One deployable service, clear internal layers, no Redis/message bus in v1.

---

## 2. Component Roles

| Component | Responsibility |
| --- | --- |
| **API Layer (Controllers + DTOs)** | Expose REST endpoints; validate request shapes (`class-validator`); map domain errors → HTTP status + stable error codes; generate OpenAPI/Swagger for demo. Does **not** implement allocation or locking. |
| **Appointment / Booking Service** | Core use case: validate business rules (hours, past time), resolve duration from service type, orchestrate candidate selection, drive the transactional confirm path, apply first-fit allocation, emit structured outcome logs/metrics. |
| **Availability Service** | Same capacity rules as booking, **read-only** (no `FOR UPDATE`, no insert). Used by `GET /availability`. Create always re-checks under locks. |
| **Clock / Operating-Hours helper** | **App-layer** timezone parsing and business-hour evaluation: interpret ISO-8601 `startTime`, compute `end`, enforce Mon–Fri 08:00–17:00 in `Asia/Ho_Chi_Minh`, require the **entire** `[start, end)` to fit (finish by 17:00), and resolve list-by-day calendar bounds. Controllers stay thin; DB stores `timestamptz` without owning dealership-local calendar logic. |
| **Persistence Adapter (Prisma)** | Loads/saves entities; runs interactive transactions; executes `SELECT … FOR UPDATE` via `$queryRaw` / `$executeRaw` on **VEHICLE + candidate SERVICE_BAY + candidate TECHNICIAN** rows; maps unique-constraint violations to `DUPLICATE_APPOINTMENT`. |
| **PostgreSQL** | Monolithic system of record for catalog, resources, and appointments; enforces `UNIQUE (customer_id, vehicle_id, start_at)`; indexes support overlap and list-by-day queries; serializes concurrent bookers via row locks. |
| **Cross-cutting** | Request correlation id middleware; structured logging; booking latency/conflict counters; global exception filter. |

**Boundary choices**

- ServiceBay, Technician, and Vehicle capacity decisions are **internal DB resources**, not external calendar microservices.  
- Frontend is intentionally out of scope; Swagger/Postman is the presentation client per Keyloop “choose one layer.”  
- Create uses **`vehicleId`**. Seeded vehicles may carry a **synthetic VIN** for demo believability only (documented make-up validation rules for seed data). No live NHTSA/third-party VIN decode; create payload does **not** accept VIN.

---

## 3. Data Flow

### 3.1 Booking transaction — `POST /appointments` (critical path)

**Overlap rule (half-open intervals):** a resource conflicts when  
`existing.start < requested.end AND existing.end > requested.start`.  
Back-to-back slots (10:00–11:00 then 11:00–12:00) do **not** conflict.

**Mandatory pessimistic locks:** before overlap checks that drive confirmation, the transaction **MUST** acquire `SELECT … FOR UPDATE` on:

1. the target **VEHICLE** row  
2. all candidate **SERVICE_BAY** rows  
3. all candidate **TECHNICIAN** rows  

This prevents double-booking the same bay/tech **and** the same vehicle across concurrent requests (including requests that might target different dealership ids / concurrent clients). Lock acquisition order is fixed to avoid deadlocks: **vehicle → bays (ascending id) → technicians (ascending id)**.

```mermaid
sequenceDiagram
  autonumber
  participant C as Client (Swagger/Postman)
  participant API as Controller
  participant S as Booking Service
  participant CLK as Clock / Hours Helper
  participant DB as PostgreSQL

  C->>API: POST /appointments<br/>{dealershipId, customerId, vehicleId, serviceTypeId, startTime}
  API->>API: DTO validation
  API->>S: createAppointment(cmd)
  S->>S: Load refs (dealership, customer, vehicle, service type)
  alt missing ref
    S-->>API: NOT_FOUND code
    API-->>C: 404 + error body
  end
  S->>CLK: Parse startTime (ISO-8601)<br/>end = start + duration<br/>evaluate Asia/Ho_Chi_Minh hours
  CLK-->>S: valid interval or rejection
  alt past start / entire interval outside Mon–Fri 08:00–17:00
    S-->>API: OUTSIDE_OPERATING_HOURS / past
    API-->>C: 400 + error body
  end

  Note over S,DB: BEGIN interactive transaction
  S->>DB: BEGIN
  S->>DB: SELECT eligible active bays<br/>AND qualified active techs<br/>ORDER BY id ASC
  S->>DB: SELECT … FOR UPDATE<br/>VEHICLE + candidate BAYS + candidate TECHS<br/>(order: vehicle → bay ids → tech ids)
  Note over DB: Concurrent bookers wait on locked rows

  S->>DB: Overlap check for vehicle (CONFIRMED only)
  alt vehicle overlapping CONFIRMED
    S->>DB: ROLLBACK
    S-->>API: VEHICLE_ALREADY_BOOKED
    API-->>C: 409
  end

  S->>S: First-fit bay+tech both free on [start,end)
  alt no pair
    S->>DB: ROLLBACK
    S-->>API: NO_QUALIFIED_TECH / NO_BAY_AVAILABLE / NO_BAY_TECH_COMBINATION
    API-->>C: 409
  end

  S->>DB: INSERT appointment status=CONFIRMED
  alt unique (customer, vehicle, start) violation
    S->>DB: ROLLBACK
    S-->>API: DUPLICATE_APPOINTMENT
    API-->>C: 409
  end
  S->>DB: COMMIT
  S-->>API: Appointment aggregate
  API-->>C: 201 Created + body
```

**Why this flow prevents double-booking**

1. Capacity decision and insert share **one transaction** (no partial side effects on failure).  
2. **VEHICLE**, candidate **SERVICE_BAY**, and candidate **TECHNICIAN** rows are **pessimistically locked** before overlap reads that drive allocation.  
3. A second concurrent txn targeting the same vehicle and/or resources **waits**, then re-reads occupancy and fails cleanly if capacity is gone.  
4. Unique constraint on `(customer_id, vehicle_id, start_at)` is a **defense-in-depth** idempotency backstop — not a substitute for resource/vehicle locking.  
5. Only **`CONFIRMED`** appointments block capacity (v1 has no cancel/hold statuses).

### 3.2 Edge cases enforced in this flow

| Edge case | Behavior |
| --- | --- |
| Past `startTime` | Reject (400) |
| Interval spans outside Mon–Fri 08:00–17:00 `Asia/Ho_Chi_Minh` | Reject — **entire** `[start, end)` must fit; finish by 17:00 |
| Weekend start | Reject (`OUTSIDE_OPERATING_HOURS`) |
| Adjacent bookings (end == next start) | Allowed (half-open) |
| Tech lacks required skill | Not in candidate set → may yield `NO_QUALIFIED_TECH` |
| Bay type mismatch (e.g. ALIGNMENT needs ALIGNMENT bay) | Not in eligible set → may yield `NO_BAY_AVAILABLE` |
| Resources free individually but no free pair | `NO_BAY_TECH_COMBINATION` |
| Same vehicle overlapping any CONFIRMED appointment | `VEHICLE_ALREADY_BOOKED` |
| Retry same `(customerId, vehicleId, startTime)` | `DUPLICATE_APPOINTMENT` (unique constraint) |
| Inactive bay/tech | Excluded from candidates |
| Lock wait timeout (if configured) | Map to `CONFLICT` (409); no partial write |

### 3.3 Other API flows (brief)

| API | Flow summary |
| --- | --- |
| `GET /availability` | Validate → app-layer interval/hours check → load eligible bays/qualified techs → **read-only** overlap scan → return `{ available, reason?, suggestedBayId?, suggestedTechnicianId? }`. No locks; no writes. Create must still re-check under locks. |
| `GET /appointments/{id}` | Load appointment + associations; `404` if missing. |
| `GET /appointments?dealershipId=&date=&page=&limit=` | Interpret `date` as a calendar day in `Asia/Ho_Chi_Minh` at the **app layer**; query that dealership’s appointments intersecting the local day window; apply **pagination** (`page`, `limit`); return list (+ total/meta as implementation detail) for demo. |

### 3.4 HTTP status mapping (locked for implementation)

| Situation | Error code (body) | HTTP |
| --- | --- | ---: |
| DTO / malformed input | `VALIDATION_ERROR` | 400 |
| Past start / entire interval outside hours | `OUTSIDE_OPERATING_HOURS` | 400 |
| Unknown customer / vehicle / dealership / service type | `CUSTOMER_NOT_FOUND` / `VEHICLE_NOT_FOUND` / `DEALERSHIP_NOT_FOUND` / `SERVICE_TYPE_NOT_FOUND` | 404 |
| No qualified tech / no bay / no combination | `NO_QUALIFIED_TECH` / `NO_BAY_AVAILABLE` / `NO_BAY_TECH_COMBINATION` | 409 |
| Vehicle overlapping booking | `VEHICLE_ALREADY_BOOKED` | 409 |
| Lock timeout / lost race after lock | `CONFLICT` | 409 |
| Natural key already exists | `DUPLICATE_APPOINTMENT` | 409 |
| Success | — | 201 |

Error body shape (v1): `{ "code": "...", "message": "..." }`.

---

## 4. Database Schema

### 4.1 ERD

```mermaid
erDiagram
  DEALERSHIP ||--o{ SERVICE_BAY : has
  DEALERSHIP ||--o{ TECHNICIAN : has
  DEALERSHIP ||--o{ APPOINTMENT : hosts
  CUSTOMER ||--o{ VEHICLE : owns
  CUSTOMER ||--o{ APPOINTMENT : books
  VEHICLE ||--o{ APPOINTMENT : for
  SKILL ||--o{ TECHNICIAN_SKILL : tagged
  TECHNICIAN ||--o{ TECHNICIAN_SKILL : has
  SKILL ||--o{ SERVICE_TYPE : required_by
  SERVICE_TYPE ||--o{ APPOINTMENT : typed_as
  TECHNICIAN ||--o{ APPOINTMENT : assigned
  SERVICE_BAY ||--o{ APPOINTMENT : uses

  DEALERSHIP {
    uuid id PK
    string name
    string timezone
    boolean is_active
  }
  CUSTOMER {
    uuid id PK
    string name
    string email
  }
  VEHICLE {
    uuid id PK
    uuid customer_id FK
    string vin
    string make
    string model
    int year
  }
  SKILL {
    uuid id PK
    string code UK
  }
  SERVICE_TYPE {
    uuid id PK
    string code UK
    string name
    int duration_minutes
    uuid required_skill_id FK
    string required_bay_type
  }
  SERVICE_BAY {
    uuid id PK
    uuid dealership_id FK
    string code
    string bay_type
    boolean is_active
  }
  TECHNICIAN {
    uuid id PK
    uuid dealership_id FK
    string name
    boolean is_active
  }
  TECHNICIAN_SKILL {
    uuid technician_id FK
    uuid skill_id FK
  }
  APPOINTMENT {
    uuid id PK
    uuid dealership_id FK
    uuid customer_id FK
    uuid vehicle_id FK
    uuid service_type_id FK
    uuid technician_id FK
    uuid service_bay_id FK
    timestamptz start_at
    timestamptz end_at
    string status
    timestamptz created_at
  }
```

### 4.2 Modeling notes

- **Resource-level tracking:** each bay and each technician is a row. Capacity is derived from absence of overlapping `CONFIRMED` appointments — not a denormalized “slots remaining” counter.  
- **Typed bays:** `SERVICE_TYPE.required_bay_type` must equal `SERVICE_BAY.bay_type` (e.g. `ALIGNMENT` → `ALIGNMENT`).  
- **Qualification:** technician is qualified iff `required_skill(serviceType) ∈ technician.skills`, same dealership, `is_active = true` (single required skill per service type).  
- **Vehicle identity:** API references **`vehicleId`**. Column `vin` is **synthetic seed/demo metadata** only (made-up validation rules for believable fixtures; never real customer VINs; no live decoder).  
- **Status:** v1 writes `CONFIRMED` only; only `CONFIRMED` blocks capacity; **no cancel API**.  
- **Duration:** fixed per service type (`duration_minutes`); no advisor override in v1.  
- **Catalog (seeded — exactly three types):**

| Code | Duration | Skill | Bay type |
| --- | ---: | --- | --- |
| `OIL_CHANGE` | 60 | `LUBE` | `GENERAL` |
| `BRAKE_INSPECT` | 60 | `BRAKES` | `GENERAL` |
| `ALIGNMENT` | 90 | `ALIGNMENT` | `ALIGNMENT` |

### 4.3 Constraints & indexes

| Kind | Definition | Purpose |
| --- | --- | --- |
| Unique | `(customer_id, vehicle_id, start_at)` | Natural-key idempotency (PRD) — DB constraint only; no Redis / no `Idempotency-Key` |
| Index | `(service_bay_id, start_at, end_at)` | Bay overlap checks |
| Index | `(technician_id, start_at, end_at)` | Tech overlap checks |
| Index | `(vehicle_id, start_at, end_at)` | `VEHICLE_ALREADY_BOOKED` |
| Index | `(dealership_id, start_at)` | List-by-day |

Timestamps stored as `timestamptz`. Business-hour and calendar-day evaluation use **`Asia/Ho_Chi_Minh` at the application layer** (Clock helper), not ad-hoc DB session timezone assumptions.

### 4.4 Seed data expectations

In-repo seed only (no third-party dependency for core booking): ≥1 dealership (`timezone = Asia/Ho_Chi_Minh`), mixed bay types (`GENERAL` + `ALIGNMENT`), technicians with distinct skills (`LUBE`, `BRAKES`, `ALIGNMENT`), customers, vehicles (optional synthetic VIN fields), and the three service types above — enough to demo happy path, qualification conflict, bay-type conflict, vehicle overlap, and back-to-back success.

---

## 5. Technologies & Justifications

| Choice | Role | Why (locked rationale) |
| --- | --- | --- |
| **NestJS + TypeScript** | HTTP framework / DI / modules | Fast assessment setup; first-class OpenAPI/Swagger; clear Controller → Service → Prisma layering; strong TypeScript ergonomics for a **~2-day** implementation window. |
| **Prisma** | ORM + migrations | Single schema source; interactive `$transaction` fits booking; raw SQL escape hatch for mandatory `FOR UPDATE` without abandoning type-safe queries elsewhere. |
| **PostgreSQL** | Monolithic system of record | ACID transactions, row-level locks, unique constraints — required by concurrency + idempotency story. Prefer over SQLite/H2 for a credible concurrency demo. |
| **Docker Compose** | Local PG (+ app optional) | Reproducible run/demo path for README and video. |
| **Jest + Supertest** | Tests | Cover domain rules and HTTP contract; include parallel-create concurrency case (bay/tech/vehicle). |
| **luxon / date-fns-tz (or equivalent)** | App-layer timezone math | Explicit `Asia/Ho_Chi_Minh` parsing, operating-hours checks, and list-by-day bounds. |
| **Pino or Nest structured logger** | Logging | JSON logs with correlation fields for observability (§7). |

**Stack alternatives considered**

| Alternative | Why not for v1 |
| --- | --- |
| Spring Boot + Kotlin + JPA | Excellent locking ergonomics (`@Lock`), but higher ceremony risk inside a 2-day window unless already daily-driver. |
| Optimistic locking (`version`) as primary | Fits single-row updates (stock--); poor fit for multi-resource **interval insert** TOCTOU without inventing fake counter rows. |
| Redis locks / Idempotency-Key store | Explicitly out of PRD v1 scope; adds infra without improving the demo’s correctness story beyond Postgres. |

---

## 6. Key Architectural Decisions (ADRs) & Assumptions

ADRs are ordered **outside → inside** (topology → stack → API → domain model → concurrency core).

### ADR-1 — Modular monolith + single PostgreSQL *(system topology)*

- **Decision:** One NestJS deployable and **one monolithic PostgreSQL** database. No service mesh, no Redis, no message bus in v1.  
- **Why:** Challenge scale is **single-dealership demo load**; distributing write capacity across services would inflate ops without changing the scheduling proof. PostgreSQL remains the single source of truth for catalog, resources, and appointments.  
- **Assumption:** Horizontal multi-instance deployment with distributed locks is a **future** concern (see §8).

### ADR-2 — NestJS + TypeScript + Prisma + PostgreSQL *(framework / tech stack)*

- **Decision:** Implement the backend with NestJS, Prisma, and PostgreSQL (Dockerized).  
- **Why:** Maximizes setup speed and Swagger/OpenAPI demo quality for a 2-day assessment; Prisma interactive transactions + raw SQL support the mandatory `FOR UPDATE` path; PostgreSQL provides ACID + constraints required by the PRD.  
- **Rejected:** Spring/Kotlin as default (timeline risk); SQLite/H2 (weak concurrency story).

### ADR-3 — Atomic check + book API shape & DB-only idempotency *(API / interface)*

- **Decision:**  
  - `POST /appointments` performs availability check + persist **atomically**.  
  - `GET /availability` is preview-only (no locks, no holds).  
  - Create body uses **`vehicleId`** (not VIN).  
  - Idempotency via **`UNIQUE (customer_id, vehicle_id, start_at)`** only — no `Idempotency-Key` header, no Redis.  
  - No cancel/reschedule endpoint in v1.  
  - List-by-day supports **`page`** and **`limit`** pagination.  
- **Why:** Matches “before confirming, check…” without a soft-hold state machine; preview never replaces the locked re-check on create; natural key covers Postman retries with minimal infra; `vehicleId` keeps FKs stable and avoids live VIN/PII risk.

### ADR-4 — Resource-level bay/tech tracking *(domain / data modeling)*

- **Decision:** Model each ServiceBay and Technician as a first-class row; occupancy = overlapping `CONFIRMED` appointments. Do **not** use aggregate capacity counters. Service types carry `requiredSkill` + `requiredBayType`. Allocation = **first-fit** by ascending resource id.  
- **Why:** Matches Scenario A language (“ServiceBay” + “qualified Technician”); enables skill matching, typed-bay eligibility, and deterministic assignment for tests. Counters obscure *which* resource is reserved and complicate qualification/bay-type rules.  
- **Related:** Vehicles are rows locked on book; synthetic VIN may exist on seed rows only.

### ADR-5 — Pessimistic row-level locking *(core concurrency)*

- **Decision:** Inside `POST /appointments`, **MUST** `SELECT … FOR UPDATE` the **VEHICLE** row and all candidate **SERVICE_BAY** and **TECHNICIAN** rows (stable order: vehicle → bay ids asc → tech ids asc) before overlap checks and insert.  
- **Why:** Booking is a check-then-insert across multiple resources. Optimistic `@version` on a newly inserted appointment does **not** prevent two transactions from both observing “free” and both inserting (TOCTOU). Row-level pessimistic locks serialize capacity decisions for the same vehicle and the same bay/tech candidates — including concurrent requests that could otherwise double-book a vehicle across overlapping intervals.  
- **Latency tradeoff:** Contended requests may wait briefly. At dealership / assessment scale this is acceptable; correctness beats micro-latency. Mitigations: lock only the target vehicle + candidates, keep the txn short, set `lock_timeout`, consistent lock order.  
- **Defense in depth:** unique `(customer_id, vehicle_id, start_at)`; future optional GiST `EXCLUDE` on bay/tech ranges (see §8).

### Locked assumptions (product + engineering)

1. Backend-only delivery; Swagger/Postman is the mocked client.  
2. One primary seeded dealership is enough for demo; API still requires `dealershipId`.  
3. Timezone: **`Asia/Ho_Chi_Minh`**, evaluated at the **application layer**.  
4. Hours: Mon–Fri **08:00–17:00**; reject past starts; **entire** `[start, end)` must fit.  
5. Half-open intervals; only `CONFIRMED` blocks capacity.  
6. First-fit allocation; load-balancing deferred.  
7. Exactly three seeded service types (oil / brake / alignment) with fixed durations.  
8. Synthetic VIN on vehicle seed rows only; create uses `vehicleId`.  
9. Auth, cancel, SMS, parts, DMS, soft-holds, Redis — out of scope for v1.  
10. Concurrent demo/test load is modest; design remains correct under parallel creates on shared resources.

---

## 7. Strategy for Observability

Pragmatic v1 aligned to Keyloop (logging, metrics, tracing mindset) without standing up a full APM stack.

### 7.1 Logging

- Structured JSON logs (Nest logger or Pino).  
- Fields: `requestId`, `route`, `dealershipId`, `vehicleId`, `appointmentId` (if any), `outcome` (`created` | `conflict` | `validation` | `not_found`), `errorCode`, `durationMs`, chosen `bayId` / `technicianId` on success.  
- Synthetic seed data only — no real PII.

### 7.2 Correlation / tracing (lightweight)

- Middleware: honor `X-Request-Id` or generate UUID; return it on responses; include on every log line.  
- Full OpenTelemetry → Jaeger/Grafana is deferred; request-id propagation satisfies tracing **intent** for the assessment.

### 7.3 Metrics

| Metric | Type | Purpose |
| --- | --- | --- |
| `appointments_created_total` | counter | Success volume |
| `appointments_rejected_total{code}` | counter | Conflict/validation taxonomy |
| `booking_transaction_duration_ms` | histogram/timer | Lock + check + insert latency |

Expose a simple Prometheus endpoint **or** log metric events if Prometheus wire-up threatens the schedule — instrument the **booking path** either way.

### 7.4 What we watch in demo/debug

1. Happy create latency.  
2. Conflict code distribution (`VEHICLE_ALREADY_BOOKED` vs bay/tech codes).  
3. Evidence that parallel creates on one vehicle and/or bay/tech yield a single winner.

---

## 8. Future Considerations

Explicitly deferred — known evolutions, not v1 work:

| Theme | Future enhancement |
| --- | --- |
| Concurrency | PostgreSQL `tstzrange` + `EXCLUDE USING gist` per bay/tech; Redis distributed locks for multi-instance fleets |
| Idempotency | `Idempotency-Key` header store (Redis/DB) for safer client retries beyond natural key |
| UX workflow | Soft-hold / provisional reservation with TTL; then confirm |
| Lifecycle | Cancel / reschedule; statuses `CHECKED_IN` → `IN_PROGRESS` → `COMPLETED` / `NO_SHOW` |
| Allocation | Load-balanced tech selection; minimize schedule gaps |
| Platform | AuthN/AuthZ; multi-tenant dealership isolation hardenings |
| Integration | DMS sync; SMS/email confirmations; parts/loaner checks |
| Data | Live VIN decode (e.g. NHTSA) if product requires VIN-first booking UX |
| Observability | Full OTel traces, dashboards, alerting on conflict spikes |
| Scale | Read replicas for list/availability; write path remains primary for booking |

---

## 9. GenAI Design Assistance

This section records how GenAI was orchestrated during the **design** phase (not implementation). The candidate directed scope, overruled unsafe defaults, and owned final decisions.

### Phase 1: Context & Scope Bounding

- Fed the raw Keyloop brief (email process + Scenario A requirements from the assessment PDF / [`CONTEXT.md`](./CONTEXT.md)) into the AI collaborator.  
- Instructed extraction of a lean, strict product contract: backend-only, Scenario A, explicit non-goals, and decision locks (timezone, hours, catalog, `vehicleId`, error codes, out-of-scope cancel/Redis).  
- Outcome: research workbook + locked [`PRD.md`](./PRD.md) as the product source of truth before engineering detail.

### Phase 2: Architectural Sparring

- Debated concurrency approaches for real-time availability (optimistic version columns vs pessimistic row locks vs exclusion constraints).  
- Early AI comparison material included optimism as a low-latency default pattern for “update an entity safely.”  
- **Candidate override:** enforced **pessimistic row-level locking** because booking is a multi-resource **interval insert** with classic TOCTOU risk — optimistic versioning on the new appointment row does not serialize bay/tech/vehicle capacity decisions.  
- Also locked NestJS + Prisma + PostgreSQL for assessment timeline vs Spring/Kotlin.

### Phase 3: Schema & Edge Case Refinement

- Collaborated on resource modeling: rejected capacity counters; adopted **individual ServiceBay / Technician rows** with skill + bay-type constraints.  
- Refined edge cases: half-open intervals, entire interval must fit `Asia/Ho_Chi_Minh` hours, `VEHICLE_ALREADY_BOOKED`, first-fit allocation, app-layer timezone parsing, synthetic VIN on seed only.  
- Added **DB unique constraint** `(customerId, vehicleId, startTime)` for idempotency (explicitly no Redis / no Idempotency-Key in v1).  
- Strengthened locking: **MUST** `FOR UPDATE` **vehicle + candidate bays + candidate techs** (not optional vehicle lock).

### Phase 4: Document Generation

- Instructed the AI to compile finalized decisions into this System Design document.  
- Required coverage of all Keyloop mandatory sections (architecture, components, data flow, tech + justifications, observability, GenAI design) plus ADRs (outside→inside order), schema ERD, future considerations, and API surface.  
- Candidate reviewed and refined wording, lock semantics, pagination, and completeness against the PRD before treating the design as implementation-ready.

**Ownership statement:** GenAI accelerated research, alternatives comparison, and drafting. All product locks, concurrency strategy, schema shape, and assessment scope bounds were directed and verified by the candidate.

---

## 10. API Surface (implementation checklist)

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/appointments` | Atomic check + book |
| `GET` | `/availability` | Read-only capacity preview |
| `GET` | `/appointments/:id` | Fetch confirmed appointment |
| `GET` | `/appointments` | List by dealership + local day (**paginated**) |

### Query / body contracts

**`POST /appointments` body:** `dealershipId`, `customerId`, `vehicleId`, `serviceTypeId`, `startTime` (ISO-8601).

**`GET /availability` (logical query):** same booking dimensions needed to evaluate a slot (dealership, service type, start, and identifiers required by shared rules).

**`GET /appointments` (list-by-day) query:**

| Param | Required | Notes |
| --- | --- | --- |
| `dealershipId` | Yes | Scope to dealership |
| `date` | Yes | Calendar day interpreted in `Asia/Ho_Chi_Minh` |
| `page` | No | 1-based page index (default `1`) |
| `limit` | No | Page size (default e.g. `20`; enforce a max in implementation) |

**Create success body:** appointment id, status `CONFIRMED`, start/end, timezone (`Asia/Ho_Chi_Minh`), customer, vehicle, service type (+ duration), assigned technician, assigned bay, dealership.

**List success body:** page of appointments for that local day + pagination metadata (`page`, `limit`, `total` or equivalent).

---

## 11. Traceability to Keyloop Scenario A

| Challenge / PRD requirement | Design coverage |
| --- | --- |
| Resource-constrained booking (vehicle, service type, dealership, time) | §3.1, §10 create API, §4 schema, ADR-3 |
| Real-time availability: ServiceBay + qualified Technician for full duration | §3.1 lock → overlap → first-fit; ADR-4, ADR-5 |
| Confirmed Appointment associating customer, vehicle, technician, bay | §4 `APPOINTMENT`; 201 response aggregate |
| Observability (logging, metrics, tracing intent) | §7 |
| GenAI in design phase | §9 (timeline) |
| Build-for-future mindset | §8 Future Considerations |

---

## 12. Document control

| Field | Value |
| --- | --- |
| Status | **Finalized** — ready for implementation |
| Stack lock | NestJS + TypeScript + Prisma + PostgreSQL |
| Concurrency lock | Pessimistic `FOR UPDATE` on **VEHICLE + candidate SERVICE_BAY + candidate TECHNICIAN** + unique natural key |
| Topology lock | Modular monolith + single/monolithic PostgreSQL; single-dealership scale |
| Time lock | App-layer `Asia/Ho_Chi_Minh`; Mon–Fri 08:00–17:00; entire interval must fit |
| Product lock | [`PRD.md`](./PRD.md) (2026-08-10) |
| Revision | Refined: mandatory vehicle lock, ADR outside→inside order, list pagination, completeness pass, GenAI timeline |
