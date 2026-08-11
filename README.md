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

npm run start:dev             # http://localhost:3000
```

| URL | Purpose |
| --- | --- |
| `http://localhost:3000/health` | Smoke health `{ "status": "ok" }` |
| `http://localhost:3000/api` | Swagger UI (placeholder OpenAPI) |

**Defaults:** `PORT=3000`, Compose Postgres on host `5432`,  
`DATABASE_URL=postgresql://uss:uss@localhost:5432/uss?schema=public`.

If another local Postgres already owns `5432`, set in `.env`:

```bash
POSTGRES_PORT=5433
DATABASE_URL=postgresql://uss:uss@localhost:5433/uss?schema=public
```

then `docker compose up -d` again.

**Not yet (plan 02+):** `prisma migrate` / domain ERD, `db seed`, appointment APIs.

---

## Running tests

```bash
npm test          # unit smoke (health)
# npm run test:e2e  # optional; needs Postgres + .env (AppModule connects via Prisma)
```

---

## Swagger / Postman demo script

Use seed IDs from seed output or Swagger examples.

1. **Happy path** — `POST /appointments` (oil change in hours) → `201` with bay + technician.  
2. **Conflict** — overlapping slot requiring same scarce tech/bay → `409` + stable `code`.  
3. **Vehicle already booked** — overlapping interval same `vehicleId` → `VEHICLE_ALREADY_BOOKED`.  
4. **Back-to-back** — adjacent half-open intervals → both succeed.  
5. **Get** — `GET /appointments/:id`.  
6. **List by day** — `GET /appointments?dealershipId=&date=&page=&limit=`.  
7. **Availability preview** — `GET /availability` then create (create still re-checks under locks).

<!-- TODO: paste example JSON bodies with real seed UUIDs -->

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
  appointments/           # stub (booking later)
  availability/           # stub
  catalog/                # stub
  common/                 # cross-cutting later
prisma/
  schema.prisma           # PostgreSQL datasource + scaffold placeholder model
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
