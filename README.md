# Unified Service Scheduler

**Keyloop Technical Assessment — Scenario A (Ownership)**  
Backend appointment scheduler: capacity-constrained booking with ServiceBay + qualified Technician reservation, persisted as a Confirmed Appointment.

| Doc | Purpose |
| --- | --- |
| [`PRD.md`](./PRD.md) | Product requirements |
| [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md) | Architecture & ADRs |
| [`AI_WORKFLOW.md`](./AI_WORKFLOW.md) | PIV AI operating manual |
| [`CONTEXT.md`](./CONTEXT.md) | Challenge brief |
| [`ai-log.md`](./ai-log.md) | AI mistake / prompt-pivot log |

---

## Stack

- **Runtime:** NestJS + TypeScript  
- **ORM / DB:** Prisma + PostgreSQL  
- **Client (mocked):** OpenAPI / Swagger UI / Postman  

---

## Prerequisites

- **Node.js 20+** (engines field; developed on Node 22)
- **Docker Desktop** with Compose v2+ (local PostgreSQL only)
- **npm** (lockfile committed)

---

## Setup

Modular monolith + single PostgreSQL. No Redis, auth, or app container in v1.

```bash
git clone <REPO_URL>
cd Keyloop_Challenge_Scenario_X

# Env (bash / Git Bash)
cp .env.example .env
# PowerShell: Copy-Item .env.example .env

docker compose up -d          # Postgres on localhost:5432 (override POSTGRES_PORT if busy)
npm install
npx prisma generate           # or: npm run prisma:generate
npx prisma migrate dev        # or: npm run prisma:migrate — applies domain schema
npx prisma db seed            # or: npm run prisma:seed — idempotent upserts

npm run start:dev             # http://localhost:3000
```

| URL | Purpose |
| --- | --- |
| `http://localhost:3000/health` | Smoke health `{ "status": "ok" }` |
| `http://localhost:3000/api` | Swagger UI — create, availability preview, get, list |

**Defaults:** `PORT=3000`, Compose Postgres on host `5432`,  
`DATABASE_URL=postgresql://uss:uss@localhost:5432/uss?schema=public`.

If another local Postgres already owns `5432`, set in `.env`:

```bash
POSTGRES_PORT=5433
DATABASE_URL=postgresql://uss:uss@localhost:5433/uss?schema=public
```

then `docker compose up -d` again.

### Migrate + seed

| Command | Purpose |
| --- | --- |
| `npx prisma migrate dev` / `npm run prisma:migrate` | Apply Prisma migrations to Compose Postgres |
| `npx prisma db seed` / `npm run prisma:seed` | Upsert catalog + demo resources (safe to re-run) |
| `npx prisma migrate reset` | Drop schema, re-apply migrations, then seed (full local refresh) |

**Timezone note:** seed sets dealership `timezone = Asia/Ho_Chi_Minh` as **data** only. Operating-hours evaluation is app-layer via `ClockService` (`src/common/clock/`): Mon–Fri **08:00–17:00** `Asia/Ho_Chi_Minh`, entire half-open `[start, end)` must fit (finish by 17:00). Persisted times remain UTC `timestamptz`; no DB session timezone. See `plans/03-clock-hours-plan.md`.

**Appointments:** seed writes **zero** appointment rows so booking/availability plans start from empty capacity.

### Seed identifiers (stable UUIDs)

Use these in later Swagger / Postman demos:

| Entity | Code / label | UUID |
| --- | --- | --- |
| Dealership | Keyloop Demo Dealership HCMC | `d0000000-0000-4000-8000-000000000001` |
| Customer | Demo Customer | `c0000000-0000-4000-8000-000000000001` |
| Vehicle | Toyota Corolla 2022 (`DEMOVIN0000000001`) | `c1000000-0000-4000-8000-000000000001` |
| Service type | `OIL_CHANGE` (60m, LUBE, GENERAL) | `b0000000-0000-4000-8000-000000000001` |
| Service type | `BRAKE_INSPECT` (60m, BRAKES, GENERAL) | `b0000000-0000-4000-8000-000000000002` |
| Service type | `ALIGNMENT` (90m, ALIGNMENT, ALIGNMENT) | `b0000000-0000-4000-8000-000000000003` |
| Bay | `GEN-01` GENERAL | `e0000000-0000-4000-8000-000000000001` |
| Bay | `GEN-02` GENERAL | `e0000000-0000-4000-8000-000000000002` |
| Bay | `ALN-01` ALIGNMENT | `e0000000-0000-4000-8000-000000000003` |
| Technician | Alex Lube (`LUBE`) | `f0000000-0000-4000-8000-000000000001` |
| Technician | Bailey Brakes (`BRAKES`) | `f0000000-0000-4000-8000-000000000002` |
| Technician | Casey Alignment (`ALIGNMENT`) | `f0000000-0000-4000-8000-000000000003` |
| Skill | `LUBE` | `a0000000-0000-4000-8000-000000000001` |
| Skill | `BRAKES` | `a0000000-0000-4000-8000-000000000002` |
| Skill | `ALIGNMENT` | `a0000000-0000-4000-8000-000000000003` |

**Done (plan 04–07):** `POST /appointments` atomic booking; `GET /availability` read-only preview; `GET /appointments/:id`; `GET /appointments` list-by-day (paginated); request-id correlation; booking outcome logs + `GET /metrics` Prometheus text; concurrency matrix + HTTP parallel-create proof (plan 07).

### Book an appointment

Capacity check + insert run in **one** PostgreSQL interactive transaction with mandatory row locks (vehicle, then bay ids ASC, then tech ids ASC). Concurrent losers get `409` with a stable `code` — no partial appointment rows.

PowerShell example (weekday 09:00 ICT; adjust `startTime` to a future Mon–Fri slot):

```powershell
$body = @{
  dealershipId  = "d0000000-0000-4000-8000-000000000001"
  customerId    = "c0000000-0000-4000-8000-000000000001"
  vehicleId     = "c1000000-0000-4000-8000-000000000001"
  serviceTypeId = "b0000000-0000-4000-8000-000000000001"  # OIL_CHANGE
  startTime     = "2026-09-07T09:00:00+07:00"
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri http://localhost:3000/appointments `
  -ContentType "application/json" -Body $body
```

Or use Swagger at `/api` → **appointments** → `POST /appointments`. Same body retry → `409` `DUPLICATE_APPOINTMENT`.

### Preview / Get / List

Availability is **informational only** — same capacity rules as create, but no locks/writes. Create always re-checks under `FOR UPDATE`.

```powershell
# Preview free OIL_CHANGE slot
Invoke-RestMethod "http://localhost:3000/availability?dealershipId=d0000000-0000-4000-8000-000000000001&vehicleId=c1000000-0000-4000-8000-000000000001&serviceTypeId=b0000000-0000-4000-8000-000000000001&startTime=2026-09-07T09:00:00%2B07:00"

# After create — copy $id from POST response
Invoke-RestMethod "http://localhost:3000/appointments/$id"

# List that local day (Asia/Ho_Chi_Minh calendar date)
Invoke-RestMethod "http://localhost:3000/appointments?dealershipId=d0000000-0000-4000-8000-000000000001&date=2026-09-07&page=1&limit=20"
```

Swagger tags: **availability** (`GET /availability`), **appointments** (POST + GET by id + GET list).

### Observability

Lightweight Design §7 strategy (no full OpenTelemetry / Jaeger / Grafana):

| Concern | Behavior |
| --- | --- |
| **Request id** | Optional inbound `X-Request-Id` (non-empty) is honored; otherwise a UUID is generated. The same value is set on every HTTP response (including errors). |
| **Booking logs** | Nest structured logger on `POST /appointments` only: `requestId`, `route`, `dealershipId`, `vehicleId`, `appointmentId` (when created), `outcome` ∈ `{created\|conflict\|validation\|not_found}`, `errorCode` (on reject), `durationMs`, and on success `bayId` / `technicianId`. Ids only — no PII fields. |
| **Metrics** | In-process Prometheus text at **`GET /metrics`**: `appointments_created_total`, `appointments_rejected_total{code}`, `booking_transaction_duration_ms` (histogram). |

```powershell
# Correlation demo
Invoke-WebRequest http://localhost:3000/health | Select-Object -ExpandProperty Headers
Invoke-WebRequest http://localhost:3000/health -Headers @{ 'X-Request-Id' = 'demo-42' } | Select-Object -ExpandProperty Headers

# Scrape booking metrics after a few creates / rejects
Invoke-RestMethod http://localhost:3000/metrics
```
---

## Running tests

Needs Compose Postgres up, migrate, and seed (see above). Suites that share that DB run **serially** (`jest --runInBand`).

```bash
npm test            # unit + booking/availability/read/observability integration
npm run test:e2e    # HTTP smoke + parallel POST /appointments concurrency proof
```

### PRD §12 AC → spec traceability

| Acceptance focus | Spec(s) |
| --- | --- |
| Happy path + first-fit (OIL_CHANGE / ALIGNMENT bay+skill) | `booking.service.spec.ts` |
| Qualification / inactive tech → `NO_QUALIFIED_TECH` | `booking.service.spec.ts`, `availability.service.spec.ts` |
| Bay type / inactive bay → `NO_BAY_AVAILABLE` | `booking.service.spec.ts`, `availability.service.spec.ts` |
| Half-open overlap + vehicle conflict | `booking.service.spec.ts`, `availability.service.spec.ts` |
| Natural-key idempotency (`DUPLICATE_APPOINTMENT`) | `booking.service.spec.ts` (sequential + parallel) |
| Operating hours / weekend / finish-at-17:00 / overrun | `clock.service.spec.ts` (+ booking outside-hours cases) |
| Confirmed record get / list-by-day | `appointments.read.spec.ts` |
| Concurrency — same vehicle overlap (1 winner) | `booking.service.spec.ts` |
| Concurrency — scarce tech / scarce bay (1 winner) | `booking.service.spec.ts` |
| Concurrency — N≥3 overlapping same vehicle | `booking.service.spec.ts` |
| Concurrency — HTTP parallel `POST` → one `201` + one `409` `{code,message}` | `test/appointments-concurrency.e2e-spec.ts` |

---

## Swagger / Postman demo script

Use seed IDs below (or Swagger examples).

1. **Happy path** — `POST /appointments` OIL_CHANGE at weekday 09:00+07:00 → `201` with bay + technician (`GEN-01` + Alex Lube first-fit).  
2. **Duplicate** — retry identical body → `409` `DUPLICATE_APPOINTMENT`.  
3. **Vehicle already booked** — overlapping interval same `vehicleId` → `VEHICLE_ALREADY_BOOKED`.  
4. **Back-to-back** — adjacent half-open intervals → both succeed.  
5. **Outside hours** — weekend or 16:30+90min ALIGNMENT → `400` `OUTSIDE_OPERATING_HOURS`.  
6. **Unknown vehicle** — `404` `VEHICLE_NOT_FOUND`.  
7. **Preview** — `GET /availability` free OIL_CHANGE → `available: true` + suggested bay/tech; after create, same slot → `available: false` + `VEHICLE_ALREADY_BOOKED` (or a `NO_*` reason).  
8. **Get** — `GET /appointments/{id}` → aggregate; unknown UUID → `404` `APPOINTMENT_NOT_FOUND`.  
9. **List** — `GET /appointments?dealershipId=…&date=2026-09-07&page=1&limit=20` → includes created rows + `{ page, limit, total }`.

Responses include `X-Request-Id`. After creates/rejects, `GET /metrics` shows counter increments.
---

## API surface (v1)

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/appointments` | Atomic check + book |
| `GET` | `/availability` | Read-only preview |
| `GET` | `/appointments/:id` | Fetch one |
| `GET` | `/appointments` | List by dealership + day (`page`, `limit`) |

No cancel/reschedule in v1.

---

## Project layout

```text
src/
  main.ts                 # Config, ValidationPipe, Swagger @ /api
  app.module.ts
  app.controller.ts       # GET /health
  prisma/                 # PrismaModule / PrismaService
  appointments/           # POST create + GET by id + GET list-by-day
  availability/           # GET /availability read-only preview
  catalog/                # stub
  common/
    clock/                # ClockService — Asia/Ho_Chi_Minh hours + day bounds
    errors/               # DomainError + DomainExceptionFilter ({ code, message })
    request-id/           # X-Request-Id middleware + ALS
    metrics/              # BookingMetrics + GET /metrics Prometheus text
    observability/        # Booking outcome taxonomy helpers
prisma/
  schema.prisma           # Design §4 ERD (resource-level bays/techs, CONFIRMED appointments)
  seed.ts                 # Idempotent catalog + demo fixtures (fixed UUIDs)
  migrations/             # Prisma Migrate history
plans/
docker-compose.yml        # PostgreSQL only
.env.example
.cursor/rules/
.cursor/skills/
```

---

## AI Collaboration Narrative

> **Placeholder — fill before Keyloop submission.** Mirror Design §9 and draw concrete examples from [`ai-log.md`](./ai-log.md).

### High-level strategy for guiding the AI

<!-- How you used PIV: plan → context clear → implement → validate -->

### Process for verifying and refining output

<!-- Review skill, tests, rule evolution loop: Bug → Fix → .mdc → Re-audit -->

### How final code quality was ensured

<!-- Concurrency tests, AC coverage, refusal of scope creep -->

### Design-phase summary (see also `SYSTEM_DESIGN.md` §9)

<!-- Optimistic vs pessimistic override, resource-level modeling, etc. -->

---

## License / notice

Assessment submission for Keyloop Software Engineer technical challenge. Not affiliated with Keyloop products beyond the public assessment brief.
