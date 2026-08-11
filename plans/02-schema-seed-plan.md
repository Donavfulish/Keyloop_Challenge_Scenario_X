# 02 Schema + Seed Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  

**Owner:** Do  
**Date:** 2026-08-11  
**References:** PRD §4.1, §6.1, §7 (locks 1–5, 14–16), §8, §9.5 FR-22/FR-23, §10, §15 · SYSTEM_DESIGN §4 (ERD, modeling, constraints/indexes, seed), ADR-3, ADR-4 · AI_WORKFLOW §6 feature 02

---

## Goal

Replace the scaffold Prisma placeholder with the **locked Design §4 ERD**, unique natural-key constraint, overlap/list indexes, and an **in-repo seed** that establishes one dealership, mixed bay types, skill-qualified technicians, three service types, customers, and vehicles — so later booking/availability plans can load catalog and resources without inventing fixtures. This slice is **schema + migrate + seed only**: no booking transaction, no `FOR UPDATE`, no clock/hours helper, and no appointment REST APIs.

---

## Acceptance Criteria

- [ ] `prisma/schema.prisma` models match Design §4.1 entities: Dealership, Customer, Vehicle, Skill, ServiceType, ServiceBay, Technician, TechnicianSkill, Appointment (PascalCase Prisma models; snake_case DB columns via `@map` / `@@map` as needed).
- [ ] Placeholder `ScaffoldProbe` / `_scaffold_probe` is **removed** (migrated away cleanly).
- [ ] Appointment status storage supports `CONFIRMED` (v1 write target); timestamps are `timestamptz`; FKs link appointment to dealership, customer, vehicle, service type, technician, and service bay.
- [ ] DB **unique** constraint on `(customer_id, vehicle_id, start_at)` exists (PRD/Design natural-key idempotency; no Redis / no Idempotency-Key).
- [ ] Indexes exist for bay/tech/vehicle overlap and list-by-day: `(service_bay_id, start_at, end_at)`, `(technician_id, start_at, end_at)`, `(vehicle_id, start_at, end_at)`, `(dealership_id, start_at)`.
- [ ] Exactly **three** seeded service types match PRD §10 / Design §4.2 catalog (`OIL_CHANGE` 60/`LUBE`/`GENERAL`, `BRAKE_INSPECT` 60/`BRAKES`/`GENERAL`, `ALIGNMENT` 90/`ALIGNMENT`/`ALIGNMENT`).
- [ ] Seed creates ≥1 active dealership with `timezone = Asia/Ho_Chi_Minh`, ≥2 bay types represented (`GENERAL` + `ALIGNMENT`), technicians covering skills `LUBE` / `BRAKES` / `ALIGNMENT` (via `TechnicianSkill`), ≥1 customer with ≥1 vehicle (synthetic VIN optional on vehicle rows only).
- [ ] `npx prisma migrate dev` (or documented migrate path) applies schema to Compose Postgres; `prisma db seed` (or equivalent npm script) is idempotent enough for local re-runs (document upsert/reset strategy in README).
- [ ] Seeded IDs (or stable codes) needed for later Swagger demos are documented in README (dealership, customer, vehicle, service type codes/ids) — no booking endpoints required yet.
- [ ] Stack locks respected: PostgreSQL only; **no** booking APIs, cancel, Redis, auth, soft-holds, VIN-on-create payload, or operating-hours logic in this plan.

---

## Task List

1. [ ] Replace `prisma/schema.prisma` content: keep `generator` + PostgreSQL `datasource`; **delete** `ScaffoldProbe`; add full ERD models from Design §4.1.
2. [ ] Model field mapping (align names to Design; use Prisma conventions):
   - **Dealership:** `id` (uuid), `name`, `timezone`, `isActive`
   - **Customer:** `id`, `name`, `email`
   - **Vehicle:** `id`, `customerId` FK, `vin` (synthetic demo string), `make`, `model`, `year`
   - **Skill:** `id`, `code` **unique** (`LUBE`, `BRAKES`, `ALIGNMENT`)
   - **ServiceType:** `id`, `code` **unique**, `name`, `durationMinutes`, `requiredSkillId` FK, `requiredBayType` (string; values `GENERAL` | `ALIGNMENT`)
   - **ServiceBay:** `id`, `dealershipId` FK, `code`, `bayType`, `isActive`; uniqueness of `(dealershipId, code)` recommended for seed clarity
   - **Technician:** `id`, `dealershipId` FK, `name`, `isActive`
   - **TechnicianSkill:** composite PK `(technicianId, skillId)`
   - **Appointment:** `id`, FKs to dealership/customer/vehicle/serviceType/technician/serviceBay, `startAt`/`endAt` (`Timestamptz`), `status` (string/`enum` with at least `CONFIRMED`), `createdAt`
3. [ ] Add Design §4.3 constraints & indexes on Appointment (and Skill/ServiceType unique codes as above):
   - `@@unique([customerId, vehicleId, startAt])`
   - `@@index([serviceBayId, startAt, endAt])`
   - `@@index([technicianId, startAt, endAt])`
   - `@@index([vehicleId, startAt, endAt])`
   - `@@index([dealershipId, startAt])`
4. [ ] Create initial migration under `prisma/migrations/` via `prisma migrate dev` against Docker Postgres (migration name e.g. `init_domain_schema`). Drop leftover `_scaffold_probe` if present.
5. [ ] Add `prisma/seed.ts` (or `.js`) + wire `package.json` `"prisma": { "seed": "…" }` and an npm script (e.g. `prisma:seed`). Prefer TypeScript via `ts-node` / `tsx` consistent with Nest tooling already in repo.
6. [ ] Implement seed content (stable demo fixtures; prefer fixed UUIDs or documented codes):
   - Skills: `LUBE`, `BRAKES`, `ALIGNMENT`
   - Service types: exactly the three catalog rows (§10)
   - One primary dealership: `timezone = "Asia/Ho_Chi_Minh"`, `isActive = true`
   - Bays: multiple active, including ≥1 `GENERAL` and ≥1 `ALIGNMENT`
   - Technicians: multiple active with distinct skill coverage so later demos can show happy path, `NO_QUALIFIED_TECH`, and `NO_BAY_AVAILABLE` / bay-type mismatch
   - Customers + vehicles owning FKs; vehicle `vin` synthetic only
   - **Do not** seed conflicting `CONFIRMED` appointments unless a single optional demo row is explicitly useful — default: **zero appointments** so book/availability plans start from empty capacity
7. [ ] Update README Setup: migrate + seed commands; table of seed identifiers (dealershipId, customerId, vehicleId, service type codes); note timezone field is data, hours evaluation remains app-layer in plan **03**.
8. [ ] Confirm `npx prisma generate` succeeds and Nest still boots (`PrismaService` connects); no new domain HTTP routes.

**Out of scope for this plan:**

- Clock / operating-hours helper (→ **03**)
- Booking transaction, `SELECT … FOR UPDATE`, first-fit allocation, error HTTP mapping (→ **04**)
- Availability / get / list-by-day APIs + pagination (→ **05**)
- Observability polish (→ **06**)
- Domain/concurrency test suites (→ **07**) — a tiny schema smoke (optional) is fine; not required beyond migrate+seed verification
- Cancel, Redis, auth, soft-holds, VIN-on-create, GiST `EXCLUDE`, capacity counters, load-balancing

---

## Validation Strategy

- **Commands:**
  - `docker compose up -d` → Postgres healthy
  - Ensure `.env` has valid `DATABASE_URL`
  - `npx prisma migrate dev` (or documented script) — migration applies cleanly
  - `npx prisma generate`
  - `npx prisma db seed` (or `npm run prisma:seed`) — seed completes without error
  - `npm run build` — TypeScript (including seed if typed) compiles
  - `npm run start:dev` — app boots; Prisma connects
- **DB inspection (manual):**
  - `npx prisma studio` **or** SQL: count rows for skills (3), service types (3), dealerships (≥1), bays (≥2 types), technicians + technician_skills, customers, vehicles
  - Verify unique constraint exists on appointments `(customer_id, vehicle_id, start_at)` (e.g. `\d appointments` / Prisma schema review)
  - Confirm `_scaffold_probe` table is gone
- **Swagger / API:** no new domain endpoints required; existing health endpoint still OK; Swagger may remain empty of booking ops
- **Concurrency:** N/A for this slice (no booking path; natural-key unique is schema-only defense-in-depth)

---

## Design / PRD References

- `PRD.md`:
  - §4.1 Goals (seed + persistent appointment model foundation)
  - §6.1 In scope (seeded domain data; DB unique idempotency)
  - §7 Locked decisions #1–5 (vehicleId, customerId, service types, qualification, typed bays), #14 (unique natural key), #15–16 (CONFIRMED-only status; in-repo seed)
  - §8 Glossary (entities persisted here)
  - §9.5 FR-22 / FR-23 (three service types; dealership with mixed bays/techs)
  - §10 v1 service catalog (exact three rows)
  - §15 Assumptions (synthetic VIN seed metadata; PostgreSQL as SoR)
- `SYSTEM_DESIGN.md`:
  - §4.1 ERD
  - §4.2 Modeling notes (resource-level rows; typed bays; qualification; synthetic VIN; CONFIRMED-only; fixed durations; catalog table)
  - §4.3 Constraints & indexes
  - §4.4 Seed data expectations
  - ADR-3 (DB-only unique idempotency shape — enforce in schema here; API later)
  - ADR-4 (resource-level bay/tech tracking — model rows, not counters)
  - §2 Boundary (VIN not on create payload; seed-only metadata)
- Locked engineering constraints (do **not** implement in 02, but do not violate):
  - App-layer `Asia/Ho_Chi_Minh` hours — store `timezone` on dealership; do not put hours math in seed/SQL
  - Pessimistic `FOR UPDATE` on vehicle + candidate bays + techs — booking plan **04**
  - No Redis / cancel / auth / soft-holds / VIN-on-create

---

## Risks / Edge Cases

- **ScaffoldProbe leftover:** failing to drop `_scaffold_probe` leaves junk in demo DB — migration must remove it.
- **UUID vs cuid:** Design ERD shows uuid PKs; use `@default(uuid())` (or Prisma `uuid`) consistently — do not mix cuid leftover from scaffold probe into domain models without a reason.
- **Bay type / skill as enums vs strings:** Design uses string codes; Prisma `enum` is fine if values match catalog exactly — do not invent extra bay types/skills beyond seed needs.
- **Non-idempotent seed:** naive `create` fails on re-run; use upsert-by-code/id or document `migrate reset` + seed for local refresh.
- **Seeding appointments early:** can hide capacity bugs in later demos; prefer empty appointment table unless human asks otherwise.
- **Inactive resources:** seed should include mainly active resources; optional inactive row is nice for later exclusion tests but not required in 02.
- **Composite TechnicianSkill:** forgetting the join table breaks qualification modeling (ADR-4 / PRD §7 #4).
- **Unique natural key column names:** map Prisma `startAt` → `start_at` so constraint matches Design wording and raw SQL later.
- **Scope creep:** do not add booking services, availability endpoints, or clock helpers “because schema is ready.”

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
