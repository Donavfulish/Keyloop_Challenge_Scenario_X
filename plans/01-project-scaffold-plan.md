# 01 Project Scaffold Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Done  

**Owner:** Do  
**Date:** 2026-08-11  
**References:** PRD §4.1, §6.2, §12 (delivery bar) · SYSTEM_DESIGN §1, §2, §5, ADR-1, ADR-2 · AI_WORKFLOW §6 feature 01

---

## Goal

Ship a runnable **NestJS + TypeScript + Prisma + PostgreSQL** modular-monolith shell so later feature plans can add schema, booking, and APIs without re-debating stack or layout. This slice establishes the deployable app, Dockerized Postgres, env-based config (`DATABASE_URL`), Prisma client wiring, baseline OpenAPI/Swagger plug-in, Jest harness, and a thin README runbook — matching Design ADR-1/ADR-2 and the PRD backend-only delivery bar. No domain schema, booking logic, or business endpoints yet (those are plans 02+).

---

## Acceptance Criteria

- [x] NestJS TypeScript app boots with `npm run start:dev` (or equivalent documented script).
- [x] `docker compose up -d` starts a local **PostgreSQL** instance; app connects via `DATABASE_URL` from `.env` (`.env.example` committed; `.env` gitignored).
- [x] Prisma is initialized (`prisma/schema.prisma` datasource = PostgreSQL), `@prisma/client` generates, and a Nest `PrismaModule` / `PrismaService` is injectable (no full ERD yet — minimal placeholder schema only so `prisma generate` works).
- [x] App uses `@nestjs/config` for configuration; no hardcoded DB credentials in source.
- [x] Swagger/OpenAPI is mounted at a documented path (e.g. `/api`) with an empty/placeholder title so later APIs can annotate.
- [x] Baseline module layout exists under `src/` aligning to Design layers (e.g. empty or stub modules for appointments / availability / catalog / common) without implementing domain rules.
- [x] Jest (unit) project runs successfully (`npm test`); at least one smoke test (e.g. app module compiles / health) passes.
- [x] README Setup / prerequisites TODOs filled with exact commands that work on a clean clone (Node 20+, Docker Compose, install, compose up, generate, start).
- [x] Stack locks respected: **no** Redis, auth guards, cancel API, soft-holds, or SQLite for the runtime DB path.

---

## Task List

1. [x] Add Node project root: `package.json`, Nest CLI config (`nest-cli.json`), TypeScript configs (`tsconfig.json` / `tsconfig.build.json`), and scripts (`start`, `start:dev`, `build`, `test`, `prisma:*`). Prefer Nest CLI scaffold (`@nestjs/cli`) into the repo root (or `apps/` only if already agreed — **default: repo root `src/`** per README).
2. [x] Create `.gitignore` entries for `node_modules/`, `dist/`, `.env`, coverage, Prisma engines noise if needed; keep `.env.example`.
3. [x] Add `docker-compose.yml` with a single **PostgreSQL** service (named volume, exposed port e.g. `5432`, credentials matching `.env.example`). No Redis/app container required in v1.
4. [x] Add `.env.example` with `DATABASE_URL`, `PORT` (default `3000`), and any Nest env vars needed; document copy to `.env` in README.
5. [x] Initialize Prisma: `prisma/schema.prisma` with `provider = "postgresql"` + `url = env("DATABASE_URL")`; include a **minimal placeholder** model only if required for a clean `prisma generate` (or empty schema with generator only — whichever works with the Prisma version used). **Do not** implement Design §4 ERD, unique constraints, indexes, or seed (plan 02).
6. [x] Wire Nest persistence shell: `src/prisma/prisma.module.ts` + `prisma.service.ts` (`OnModuleInit`/`OnModuleDestroy` connect/disconnect); export globally or for feature modules.
7. [x] Bootstrap Nest app: `src/main.ts` + `src/app.module.ts` importing `ConfigModule.forRoot({ isGlobal: true })` and `PrismaModule`; enable ValidationPipe readiness (can be global now even if no DTOs yet); mount Swagger (`DocumentBuilder` + `SwaggerModule`) at documented path.
8. [x] Add structural stubs (empty controllers/services optional; prefer empty modules) reflecting Architecture §2:
   - `src/appointments/` (booking later)
   - `src/availability/`
   - `src/catalog/` (or equivalent for dealership/service-type reads later)
   - `src/common/` (filters/middleware later — stub folder or exception-filter placeholder only if zero-cost)
9. [x] Add a minimal **health/root** endpoint (`GET /health` or `GET /`) returning `{ status: "ok" }` for smoke checks — **not** appointment APIs.
10. [x] Configure Jest (`package.json` / `jest` config) with a smoke unit test (`app.controller` or `AppModule` compile). No e2e concurrency suite in this plan.
11. [x] Update `README.md` Setup section: pin Node 20+, exact `docker compose`, `npm install`, `npx prisma generate`, `npm run start:dev`, API + Swagger URLs. Leave seed/migrate/demo IDs marked as next feature if not yet applicable.
12. [x] Sanity-check stack boundaries in comments/README only: modular monolith, single Postgres, no Redis/auth in v1.

**Out of scope for this plan:**

- Full Prisma ERD, migrations for domain tables, seed data (→ **02**)
- Clock / operating-hours helper (→ **03**)
- Booking transaction, `FOR UPDATE`, allocation (→ **04**)
- Availability / get / list-by-day APIs (→ **05**)
- Observability polish (request id middleware, metrics) beyond what Nest defaults give (→ **06**)
- Domain/concurrency test suites (→ **07**)
- Cancel, Redis, auth, soft-holds, VIN-on-create, Idempotency-Key header

---

## Validation Strategy

- **Commands:**
  - `docker compose up -d` → Postgres healthy
  - `cp .env.example .env` (or Windows equivalent)
  - `npm install`
  - `npx prisma generate`
  - `npm run build` — TypeScript compiles
  - `npm run start:dev` — app listens on documented port
  - `npm test` — smoke suite green
- **Manual / Swagger:** open Swagger UI path; confirm empty/placeholder API docs load; `GET /health` (or root) returns OK.
- **Connectivity:** with Postgres up, Nest boots without Prisma connection errors (connect on init). With Postgres down, failure mode should be obvious (acceptable for scaffold; no retry orchestration required).
- **Concurrency:** N/A for this slice (no booking path yet).

---

## Design / PRD References

- `PRD.md`:
  - §4.1 Goals (REST API, seed+tests later; runnable backend)
  - §4.2 / §6.2 Non-goals & delivery boundary (backend only; Swagger/Postman client; no auth/Redis/cancel)
  - §12 AC — Challenge delivery bar (runnable from README; OpenAPI suitable for demo — foundation only here)
  - §15 Assumptions (PostgreSQL as system of record; backend-only)
- `SYSTEM_DESIGN.md`:
  - §1 Architecture (modular monolith; NestJS → Postgres; no Redis)
  - §2 Component roles (API layer, persistence adapter shell, cross-cutting later)
  - §5 Technologies (NestJS, Prisma, PostgreSQL, Docker Compose, Jest)
  - ADR-1 Modular monolith + single PostgreSQL
  - ADR-2 NestJS + TypeScript + Prisma + PostgreSQL
  - §10 API surface — **not implemented** in 01; scaffold only prepares routing/Swagger home
- Locked engineering constraints (carry into later plans, enforce in repo rules):
  - App-layer `Asia/Ho_Chi_Minh` (not DB session TZ) — do not invent hours logic in scaffold
  - Pessimistic `FOR UPDATE` on vehicle + candidate bays + techs — not in this plan
  - No Redis / cancel / auth / soft-holds / VIN-on-create

---

## Risks / Edge Cases

- **Scope creep into schema:** implementing Design §4 in this plan duplicates **02** and bloats the scaffold review; keep Prisma minimal.
- **SQLite temptation:** do not use SQLite “for convenience”; Design forbids it for the concurrency demo path — even for local scaffold, use Compose Postgres.
- **Monorepo vs root layout:** keep `src/` at repo root unless human instructs otherwise; avoid inventing an apps/packages monorepo.
- **Windows env:** document PowerShell-friendly copy for `.env`; Compose path must work on Windows Docker Desktop.
- **Prisma generate without models:** some Prisma versions warn on empty schema — use a one-line placeholder model (e.g. `_ScaffoldProbe`) only if needed, and remove/replace in plan 02.
- **Global ValidationPipe / ExceptionFilter:** wire ValidationPipe early; full `{ code, message }` filter can wait until first real API (or empty stub now) — do not invent error codes here.
- **Port conflicts:** document default `3000` / `5432` and how to override via env.

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
