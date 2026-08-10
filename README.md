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

- Node.js 20+  
- Docker & Docker Compose (PostgreSQL)  
- npm or pnpm  

<!-- TODO: pin exact versions after scaffold -->

---

## Setup

```bash
# TODO: confirm commands after scaffold
git clone <REPO_URL>
cd Keyloop_Challenge_Scenario_X

cp .env.example .env   # TODO: add file
docker compose up -d   # PostgreSQL

npm install
npx prisma migrate deploy
npx prisma db seed

npm run start:dev
```

API default: `http://localhost:3000` <!-- TODO: confirm port -->  
Swagger UI: `http://localhost:3000/api` <!-- TODO: confirm path -->

---

## Running tests

```bash
npm test
# npm run test:e2e   # TODO if added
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
<!-- TODO: fill after Nest scaffold -->
src/
prisma/
plans/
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
