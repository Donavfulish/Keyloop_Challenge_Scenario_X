# AI Workflow Manual — Unified Service Scheduler

**Purpose:** Strict, repeatable operating system for AI-assisted implementation of Scenario A.  
**Sources of truth:** [`PRD.md`](./PRD.md) · [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md) · this file · `.cursor/rules/` · feature `*-plan.md`  
**Stack:** NestJS + Prisma + PostgreSQL

---

## 0. Non-negotiables

1. **Never invent product requirements.** If unclear → stop and ask, or document an assumption against PRD/Design.
2. **PIV is mandatory** for every feature slice: Plan → (Context Clear) → Implement → Validate → **Manual check + human approve** → commit-command handoff.
3. **One feature plan per implementation session.** Do not carry chat history from planning into coding.
4. **Rules evolve when bugs teach us.** Bug (AI audit **or human manual test**) → fix → update/create `.mdc` → re-audit → new manual checklist.
5. Log meaningful AI mistakes and prompt pivots in [`ai-log.md`](./ai-log.md) (Keyloop narrative evidence).
6. **Never execute `git commit`.** After manual approval only, emit PowerShell `git add` / `git commit` commands.

---

## 1. The PIV Loop

```text
┌─────────────────────────────────────────────────────────────┐
│  [P] PLAN          →  write/approve `[feature]-plan.md`     │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
              ★ CONTEXT CLEARING GATE ★
         New chat/session. Load ONLY:
         - the approved `*-plan.md`
         - triggered `.cursor/rules/*.mdc`
         - (on demand) PRD/Design sections cited by plan
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  [I] IMPLEMENT     →  code strictly per plan task list      │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│  [V] VALIDATE      →  Review Skill + tests + AC check       │
│       │                                                     │
│       ├─ FAIL → Bug Found → Fix → Update/Create .mdc        │
│       │         → ai-log → AI Audit again (re-enter V)      │
│       └─ PASS → Manual testing checklist → WAIT for human   │
│                 │                                           │
│                 ├─ Human finds bug → same evolution loop    │
│                 │   → re-enter V → new checklist            │
│                 └─ Human approves → PowerShell git add/     │
│                    commit commands ONLY (never auto-commit) │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. [P] Task Planning

### When

Before **any** non-trivial coding (module, endpoint, schema change, concurrency path, seed, test suite slice).

### How

1. Open a **planning-only** session (or explicitly say: “Plan only — no code”).
2. AI reads relevant slices of `PRD.md` + `SYSTEM_DESIGN.md` (cite sections in the plan).
3. AI writes `plans/[feature]-plan.md` using the template below.
4. **Human approves** the plan (edit freely). No implementation until approval.

### Plan file requirements

Path: `plans/[feature]-plan.md`  
Examples: `plans/01-project-scaffold-plan.md`, `plans/03-booking-transaction-plan.md`

Must include:

| Section | Content |
| --- | --- |
| **Goal** | One paragraph: what ships and why (link PRD FRs / Design ADRs) |
| **Acceptance Criteria (AC)** | Checkbox list; measurable; aligned to PRD ACs |
| **Task list** | Ordered, small tasks; file/module targets; explicit “out of scope” |
| **Validation Strategy** | Commands (e.g. `npm test`, targeted specs), manual Swagger checks, concurrency proof if relevant |
| **Design references** | Exact pointers: `SYSTEM_DESIGN.md` §…, `PRD.md` §… |
| **Risks / edge cases** | Especially locking, timezone, half-open intervals |

### Plan skill

Use project skill: [`.cursor/skills/piv-plan/SKILL.md`](./.cursor/skills/piv-plan/SKILL.md)

---

## 3. [Context Clearing] — HARD GATE

After the plan is **approved**:

1. **End the planning chat.** Do not continue implementation in the same long context.
2. Start a **fresh agent session** for implementation.
3. The implementation session may load **only:**
   - The approved `plans/[feature]-plan.md`
   - Automatically / explicitly triggered `.cursor/rules/*.mdc`
   - PRD/Design **only** when the plan cites a section that must be re-read (prefer excerpts over whole-doc dumps)
4. **Forbidden in the implement session:** re-debating stack, re-opening optimistic vs pessimistic, expanding scope beyond the plan.
5. If the plan is wrong → **return to [P]** (new plan revision), do not “quietly” change product behavior in code.

**Rationale:** Planning context pollutes implementation with discarded alternatives. A thin, approved plan + rules keeps the agent aligned with locked decisions (especially pessimistic locking and timezone rules).

---

## 4. [I] Implementation

### Rules of engagement

1. Execute tasks **in plan order**; check them off in the plan file as you go (or mirror progress in the reply).
2. Follow `.cursor/rules/` strictly — architecture boundaries, Prisma/locking, timezone, API errors.
3. Prefer small diffs; no drive-by refactors outside the plan.
4. Do not add cancel API, Redis, auth, or other PRD non-goals “for completeness.”
5. For `POST /appointments`: implement the Design critical path exactly (txn + `FOR UPDATE` on **vehicle + candidate bays + candidate techs**).

### Done means

- Code matches plan tasks  
- Types compile  
- New/changed tests exist when Validation Strategy requires them  

---

## 5. [V] Validation & System Evolution

### 5.1 Self-audit (required)

After coding, invoke the Review Skill:

[`.cursor/skills/implementation-review/SKILL.md`](./.cursor/skills/implementation-review/SKILL.md)

Audit against:

- Plan AC  
- PRD error codes / flows (if in scope)  
- Design locking & timezone invariants  
- Triggered `.mdc` rules  

### 5.2 Validation Strategy (from plan)

Run what the plan promised, e.g.:

- Unit/integration tests for overlap, hours, qualification, `VEHICLE_ALREADY_BOOKED`, duplicate natural key  
- Parallel create test for double-book prevention  
- Swagger smoke: create → get → list-by-day  

### 5.3 Evolution loop (when audit/tests **or human manual checks** fail)

```text
Bug Found (AI Review Skill FAIL —or— human report during manual testing)
   → Fix Bug (minimal correct change)
   → Update existing .mdc OR create a new focused .mdc
        (encode the invariant so the class of bug cannot recur silently)
   → Log entry in ai-log.md (what went wrong, prompt pivot)
   → AI Audit again (re-run Review Skill + failed tests)
   → On PASS: emit a fresh manual checklist → wait for human approve
   → Repeat until human approves
```

**Examples of rule evolution**

| Bug | Rule evolution |
| --- | --- |
| Forgot to lock vehicle | Strengthen `booking-concurrency.mdc` |
| Used DB session TZ instead of app layer | Strengthen `timezone-hours.mdc` |
| Controller called Prisma directly | Strengthen `architecture-boundaries.mdc` |
| Wrong HTTP for conflict | Strengthen `api-errors.mdc` |
| Human found env/port/connectivity footgun in manual check | Strengthen setup docs + relevant `.mdc` if it is a recurring agent mistake |

### 5.4 Manual testing gate (required after Review Skill PASS)

1. AI outputs a **numbered step-by-step manual checklist** (plan Validation Strategy + AC; PowerShell notes where needed).
2. AI **waits** for human confirmation that checks passed.
3. Until approval: no commit-command handoff.

See always-on rule: [`.cursor/rules/piv-validate-handoff.mdc`](./.cursor/rules/piv-validate-handoff.mdc).

### 5.5 Commit-command handoff (after human approve)

1. Analyze `git status` / `git diff` / `git log`.
2. Propose **atomic** Conventional Commits.
3. Output **PowerShell** `git add` + `git commit -m "..."` blocks only.
4. **Never execute** `git commit` — see [`.cursor/rules/git-commit-standards.mdc`](./.cursor/rules/git-commit-standards.mdc).

---

## 6. Suggested feature slicing order

Use one plan per row (names indicative):

| # | Feature plan | Focus |
| --- | --- | --- |
| 01 | Project scaffold | NestJS app, Prisma, Docker Compose, config |
| 02 | Schema + seed | ERD, unique constraint, seed catalog |
| 03 | Clock / hours | `Asia/Ho_Chi_Minh`, entire interval fit |
| 04 | Booking transaction | Pessimistic lock path + errors |
| 05 | Availability + get + list | Read APIs + pagination |
| 06 | Observability + OpenAPI polish | request id, logs, Swagger demos |
| 07 | Concurrency & domain tests | Parallel creates, AC coverage |

Plans **08–10** ([`plans/SUBMISSION_ROADMAP.md`](./plans/SUBMISSION_ROADMAP.md)) are submission packaging (docs, video, ship/email), not product APIs.

---

## 7. Session prompt cheatsheet

**Planning session**

> Read PRD + SYSTEM_DESIGN. Using the piv-plan skill, write `plans/[feature]-plan.md` only. No code.

**After approval — new chat**

> Implement `plans/[feature]-plan.md` only. Follow .cursor/rules. No scope changes.

**After implementation**

> Run the implementation-review skill against `plans/[feature]-plan.md`. Report PASS/FAIL with checklist. If PASS, give manual test steps and wait for my approve.

**Manual checks passed**

> Manual checks passed for `plans/[feature]-plan.md`. Give PowerShell git add/commit commands only (do not run commit).

**Bug found in manual testing**

> Manual bug: \<symptoms\>. Treat as evolution: fix → update/create `.mdc` → ai-log → re-audit → new manual checklist.

---

## 8. File map

| Artifact | Role |
| --- | --- |
| `AI_WORKFLOW.md` | This manual |
| `plans/*-plan.md` | Per-feature contracts for [I] |
| `plans/_TEMPLATE.md` | Plan skeleton |
| `.cursor/rules/*.mdc` | Always-on / glob-triggered constraints |
| `.cursor/rules/piv-validate-handoff.mdc` | Manual checklist → approve → commit commands; manual bugs → evolution |
| `.cursor/rules/git-commit-standards.mdc` | PowerShell commit command handoff only (no auto-commit) |
| `.cursor/skills/piv-plan/` | How to write plans |
| `.cursor/skills/implementation-review/` | How to self-audit + post-PASS handoffs |
| `ai-log.md` | Human log of AI mistakes / pivots |
| `README.md` | Submission runbook + AI narrative |

---

## 9. Definition of Done (project)

- [x] All PRD Must ACs covered by tests or demo script  
- [x] Design locking path implemented and tested under concurrency  
- [x] Swagger documents the four APIs  
- [x] README setup/test/AI narrative complete  
- [x] `ai-log.md` has enough entries for the Keyloop video story  
- [ ] Video walkthrough (5–10 min) recorded and linked — plan **09**  
