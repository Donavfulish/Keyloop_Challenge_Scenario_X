# Unified Service Scheduler

**Keyloop Technical Assessment — Scenario A (Ownership)**  
Backend appointment scheduler: capacity-constrained booking with ServiceBay + qualified Technician reservation, persisted as a Confirmed Appointment.

**Walkthrough video:** [https://youtu.be/PwQPAxHeado](https://youtu.be/PwQPAxHeado)


| Doc                                      | Purpose                       |
| ---------------------------------------- | ----------------------------- |
| `[PRD.md](./PRD.md)`                     | Product requirements          |
| `[SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md)` | Architecture & ADRs           |
| `[AI_WORKFLOW.md](./AI_WORKFLOW.md)`     | PIV AI operating manual       |
| `[CONTEXT.md](./CONTEXT.md)`             | Challenge brief               |
| `[ai-log.md](./ai-log.md)`               | AI mistake / prompt-pivot log |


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


| URL                            | Purpose                                              |
| ------------------------------ | ---------------------------------------------------- |
| `http://localhost:3000/health` | Smoke health `{ "status": "ok" }`                    |
| `http://localhost:3000/api`    | Swagger UI — create, availability preview, get, list |


**Defaults:** `PORT=3000`, Compose Postgres on host `5432`,  
`DATABASE_URL=postgresql://uss:uss@localhost:5432/uss?schema=public`.

If another local Postgres already owns `5432`, set in `.env`:

```bash
POSTGRES_PORT=5433
DATABASE_URL=postgresql://uss:uss@localhost:5433/uss?schema=public
```

then `docker compose up -d` again.

### Migrate + seed


| Command                                             | Purpose                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| `npx prisma migrate dev` / `npm run prisma:migrate` | Apply Prisma migrations to Compose Postgres                      |
| `npx prisma db seed` / `npm run prisma:seed`        | Upsert catalog + demo resources (safe to re-run)                 |
| `npx prisma migrate reset`                          | Drop schema, re-apply migrations, then seed (full local refresh) |


**Timezone note:** seed sets dealership `timezone = Asia/Ho_Chi_Minh` as **data** only. Operating-hours evaluation is app-layer via `ClockService` (`src/common/clock/`): Mon–Fri **08:00–17:00** `Asia/Ho_Chi_Minh`, entire half-open `[start, end)` must fit (finish by 17:00). Persisted times remain UTC `timestamptz`; no DB session timezone. See `plans/03-clock-hours-plan.md`.

**Appointments:** seed writes **zero** appointment rows so booking/availability plans start from empty capacity.

### Seed identifiers (stable UUIDs)

Use these in later Swagger / Postman demos:


| Entity       | Code / label                              | UUID                                   |
| ------------ | ----------------------------------------- | -------------------------------------- |
| Dealership   | Keyloop Demo Dealership HCMC              | `d0000000-0000-4000-8000-000000000001` |
| Customer     | Demo Customer                             | `c0000000-0000-4000-8000-000000000001` |
| Vehicle      | Toyota Corolla 2022 (`DEMOVIN0000000001`) | `c1000000-0000-4000-8000-000000000001` |
| Service type | `OIL_CHANGE` (60m, LUBE, GENERAL)         | `b0000000-0000-4000-8000-000000000001` |
| Service type | `BRAKE_INSPECT` (60m, BRAKES, GENERAL)    | `b0000000-0000-4000-8000-000000000002` |
| Service type | `ALIGNMENT` (90m, ALIGNMENT, ALIGNMENT)   | `b0000000-0000-4000-8000-000000000003` |
| Bay          | `GEN-01` GENERAL                          | `e0000000-0000-4000-8000-000000000001` |
| Bay          | `GEN-02` GENERAL                          | `e0000000-0000-4000-8000-000000000002` |
| Bay          | `ALN-01` ALIGNMENT                        | `e0000000-0000-4000-8000-000000000003` |
| Technician   | Alex Lube (`LUBE`)                        | `f0000000-0000-4000-8000-000000000001` |
| Technician   | Bailey Brakes (`BRAKES`)                  | `f0000000-0000-4000-8000-000000000002` |
| Technician   | Casey Alignment (`ALIGNMENT`)             | `f0000000-0000-4000-8000-000000000003` |
| Skill        | `LUBE`                                    | `a0000000-0000-4000-8000-000000000001` |
| Skill        | `BRAKES`                                  | `a0000000-0000-4000-8000-000000000002` |
| Skill        | `ALIGNMENT`                               | `a0000000-0000-4000-8000-000000000003` |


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


| Concern          | Behavior                                                                                                                                                                                                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Request id**   | Optional inbound `X-Request-Id` (non-empty) is honored; otherwise a UUID is generated. The same value is set on every HTTP response (including errors).                                                                                                                                                  |
| **Booking logs** | Nest structured logger on `POST /appointments` only: `requestId`, `route`, `dealershipId`, `vehicleId`, `appointmentId` (when created), `outcome` ∈ `{created|conflict|validation|not_found}`, `errorCode` (on reject), `durationMs`, and on success `bayId` / `technicianId`. Ids only — no PII fields. |
| **Metrics**      | In-process Prometheus text at `GET /metrics`: `appointments_created_total`, `appointments_rejected_total{code}`, `booking_transaction_duration_ms` (histogram).                                                                                                                                          |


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


| Acceptance focus                                                            | Spec(s)                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------- |
| Happy path + first-fit (OIL_CHANGE / ALIGNMENT bay+skill)                   | `booking.service.spec.ts`                                 |
| Qualification / inactive tech → `NO_QUALIFIED_TECH`                         | `booking.service.spec.ts`, `availability.service.spec.ts` |
| Bay type / inactive bay → `NO_BAY_AVAILABLE`                                | `booking.service.spec.ts`, `availability.service.spec.ts` |
| Half-open overlap + vehicle conflict                                        | `booking.service.spec.ts`, `availability.service.spec.ts` |
| Natural-key idempotency (`DUPLICATE_APPOINTMENT`)                           | `booking.service.spec.ts` (sequential + parallel)         |
| Operating hours / weekend / finish-at-17:00 / overrun                       | `clock.service.spec.ts` (+ booking outside-hours cases)   |
| Confirmed record get / list-by-day                                          | `appointments.read.spec.ts`                               |
| Concurrency — same vehicle overlap (1 winner)                               | `booking.service.spec.ts`                                 |
| Concurrency — scarce tech / scarce bay (1 winner)                           | `booking.service.spec.ts`                                 |
| Concurrency — N≥3 overlapping same vehicle                                  | `booking.service.spec.ts`                                 |
| Concurrency — HTTP parallel `POST` → one `201` + one `409` `{code,message}` | `test/appointments-concurrency.e2e-spec.ts`               |


---



## Swagger / Postman demo script

Use seed IDs below (or Swagger examples).

1. **Happy path** — `POST /appointments` OIL_CHANGE at weekday 09:00+07:00 → `201` with bay + technician (`GEN-01` + Alex Lube first-fit).
2. **Duplicate** — retry identical body → `409` `DUPLICATE_APPOINTMENT`.
3. **Vehicle already booked** — overlapping interval same `vehicleId` → `VEHICLE_ALREADY_BOOKED`.
4. **Back-to-back** — adjacent half-open intervals → both succeed.
5. **Outside hours** — weekend or 16:30+90min ALIGNMENT → `400` `OUTSIDE_OPERATING_HOURS`.
6. **Unknown vehicle** — `404` `VEHICLE_NOT_FOUND`.
7. **Preview** — `GET /availability` free OIL_CHANGE → `available: true` + suggested bay/tech; after create, same slot → `available: false` + `VEHICLE_ALREADY_BOOKED` (or a `NO_`* reason).
8. **Get** — `GET /appointments/{id}` → aggregate; unknown UUID → `404` `APPOINTMENT_NOT_FOUND`.
9. **List** — `GET /appointments?dealershipId=…&date=2026-09-07&page=1&limit=20` → includes created rows + `{ page, limit, total }`.

## Responses include `X-Request-Id`. After creates/rejects, `GET /metrics` shows counter increments.



## API surface (v1)


| Method | Path                | Notes                                      |
| ------ | ------------------- | ------------------------------------------ |
| `POST` | `/appointments`     | Atomic check + book                        |
| `GET`  | `/availability`     | Read-only preview                          |
| `GET`  | `/appointments/:id` | Fetch one                                  |
| `GET`  | `/appointments`     | List by dealership + day (`page`, `limit`) |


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

I used Cursor as a constrained collaborator, not as the architect of record. Product truth is [`PRD.md`](./PRD.md), engineering truth is [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md), and process truth is [`AI_WORKFLOW.md`](./AI_WORKFLOW.md). Every slice followed **PIV**:

- **Plan** — `plans/*-plan.md` with acceptance criteria, ordered tasks, explicit out of scope, and a validation strategy; then a **context-clear** new session
- **Implementation** — implement only that plan, loading only the approved plan and .cursor/rules. Stack and non-goals were locked.
- **Verification** — Validate with the implementation-review skill, then a numbered manual checklist I ran myself

Stack and non-goals were locked in `.cursor/rules` so later sessions could not “helpfully” expand v1: NestJS + TypeScript + Prisma + PostgreSQL; **no cancel, Redis, auth, soft-holds, or VIN-on-create**. One plan per coding session — discarded chat options were not allowed to leak into code. Raw pivots live in [`ai-log.md`](./ai-log.md).

### High-level strategy for guiding the AI

I directed the model with written contracts, not vibes.

- **Plan contracts** — Before any coding, I approved a feature plan that cited PRD/Design section numbers and named what **not** to build.
- **Session bounds** — Implementation chats loaded only that plan plus `.cursor/rules`.
- **Assumptions over invention** — When the brief was ambiguous, I documented an assumption in the PRD or Design instead of letting the AI invent a feature.

That is how I kept a one-week assessment inside Scenario A’s three core requirements (resource-constrained booking, real-time availability, confirmed record) without a cancel API or a cache layer.

### Process for verifying and refining output

Validate was never “it compiled.”

- **AI-Audit** — After coding, the Review Skill audited the diff against the approved plan and Design invariants (lock order, half-open overlap, `Asia/Ho_Chi_Minh` hours, error codes).
- **Human gate** — On PASS I still executed a manual checklist (Compose, migrate, seed, tests, Swagger/API demos). Only after I approved did the AI emit PowerShell `git add` / `git commit` commands; it never runs `git commit`.
- **Evolution loop** — Failures — including bugs I found by hand — entered the same evolution loop: fix → update or create a `.cursor/rules/*.mdc` → log in `ai-log.md` → re-audit → new checklist.

That loop was itself a process pivot. After plan 01, PIV stopped at Review Skill PASS with no forced human gate ([`ai-log.md`](./ai-log.md), 2026-08-11 post-validate human gates). I added `piv-validate-handoff.mdc` so “done” required hands-on proof.

Three implementation pivots I kept because they were real:

1. **Seed UUID hex** — a mnemonic vehicle id `v0000000-…` is not a valid UUID; PostgreSQL/Prisma returned `P2023`. I switched to hex-valid `c1000000-…` and updated `prisma-database.mdc`.
2. **Prisma `FOR UPDATE` uuid cast** — `WHERE id IN (${Prisma.join(ids)})` bound `uuid` PKs as `text`. Booking aborted with `uuid = text`. Each id is now `::uuid` inside `Prisma.join`.
3. **Jest `--runInBand`** — parallel workers raced shared Postgres fixtures (`deleteMany` / seed) and produced false `DUPLICATE_APPOINTMENT` / `CONFLICT`. `npm test` is serial.

### How final code quality was ensured

I treated scope creep as a quality defect.

- **Scope lock** — v1 appointments are `CONFIRMED` only; idempotency is a PostgreSQL unique natural key, not Redis or `Idempotency-Key`.
- **Acceptance bar** — The delivery bar is PRD §12 mapped to specs (plan 07): qualification, bay type, half-open overlap, vehicle conflict, operating hours, get/list, and parallel creates — including an HTTP e2e that expects one `201` and one `409`.
- **Lock ownership** — The booking path always `FOR UPDATE`s vehicle, then candidate bays, then technicians, in that order. I owned those locks; I did not accept the model’s first concurrency draft.

### Design-phase summary (see also `SYSTEM_DESIGN.md` §9)

During design I fed Scenario A into the AI to extract a lean PRD. Candidate overrides I locked:

- **Pessimistic locking** — I **overruled optimistic locking**. Booking is a multi-resource interval insert with classic TOCTOU risk; versioning a new appointment row does not serialize bay, tech, and vehicle capacity.
- **Resource-level modeling** — I rejected capacity counters in favor of individual ServiceBay / Technician rows.
- **App-layer hours** — I locked hours evaluation to the app layer in `Asia/Ho_Chi_Minh`.
- **Mandatory row locks** — I made vehicle + bay + tech row locks mandatory.

GenAI accelerated alternatives and drafting; I directed and verified every product lock. Full timeline: [`SYSTEM_DESIGN.md` §9](./SYSTEM_DESIGN.md#9-genai-design-assistance). Process: [`AI_WORKFLOW.md`](./AI_WORKFLOW.md).

---



## License / notice

Assessment submission for Keyloop Software Engineer technical challenge. Not affiliated with Keyloop products beyond the public assessment brief.