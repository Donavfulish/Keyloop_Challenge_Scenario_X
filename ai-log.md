# AI Collaboration Log

Use this file during implementation to capture evidence for the Keyloop **AI Collaboration Narrative** (README + video).

Log entries when:

- The AI produced incorrect code or violated Design/PRD locks
- You rejected an AI suggestion and pivoted the prompt
- A bug led to a new/updated `.cursor/rules/*.mdc`
- Validation ([V]) failed and forced a re-audit

---

## How to write an entry

```markdown
### YYYY-MM-DD — short title
- **Phase:** P | I | V
- **Feature / plan:** `plans/…-plan.md`
- **What went wrong / what AI proposed:**
- **Why it was wrong (rule/ADR/PRD):**
- **Pivot / fix:**
- **Rule evolution:** none | updated `…mdc` | created `…mdc`
- **Re-audit result:** PASS | FAIL
```

---

## Entries

### 2026-08-10 — Workflow bootstrap
- **Phase:** P (meta)
- **Feature / plan:** n/a — established `AI_WORKFLOW.md`, rules, skills
- **What went wrong / what AI proposed:** n/a
- **Why it was wrong:** n/a
- **Pivot / fix:** Locked PIV + context-clear gate before coding
- **Rule evolution:** created core `.cursor/rules/*` and review/plan skills
- **Re-audit result:** n/a

### 2026-08-11 — Post-validate human gates (manual check → approve → commit cmds)
- **Phase:** V (meta / process)
- **Feature / plan:** learned after `plans/01-project-scaffold-plan.md` review handoff
- **What went wrong / what AI proposed:** PIV ended at Review Skill PASS; no forced wait for human manual verification, no standard PowerShell commit handoff, and manual-test defects were not explicitly wired into the same evolution loop as audit FAIL.
- **Why it was wrong (rule/ADR/PRD):** Process SSOT (`AI_WORKFLOW.md`) under-specified the human-in-the-loop after [V]; risk of “done” without hands-on proof and of AI-authored commits against `git-commit-standards.mdc`.
- **Pivot / fix:** Require numbered manual checklist + wait for approve; only then emit PowerShell `git add`/`git commit` (never execute); treat manual bugs as Bug → Fix → `.mdc` → ai-log → re-audit → new checklist.
- **Rule evolution:** created `piv-validate-handoff.mdc`; updated `project-core.mdc`, `git-commit-standards.mdc`, `implementation-review` skill, `AI_WORKFLOW.md` §1/§5/§7/§8
- **Re-audit result:** n/a (process change)

### 2026-08-11 — Seed UUID mnemonic broke `@db.Uuid`
- **Phase:** I / V
- **Feature / plan:** `plans/02-schema-seed-plan.md`
- **What went wrong / what AI proposed:** Stable vehicle id `v0000000-…` used a non-hex prefix for readability.
- **Why it was wrong (rule/ADR/PRD):** Design §4.1 uses `uuid` PKs; PostgreSQL/Prisma reject non-hex UUID strings (`P2023`).
- **Pivot / fix:** Replaced with hex-valid `c1000000-…`; documented in README; seed re-run idempotent.
- **Rule evolution:** updated `prisma-database.mdc` (hex-valid fixed seed UUIDs)
- **Re-audit result:** PASS (human manual checklist approved)

### 2026-08-11 — Prisma `FOR UPDATE` IN-list bound UUIDs as text
- **Phase:** I / V
- **Feature / plan:** `plans/04-booking-transaction-plan.md`
- **What went wrong / what AI proposed:** Raw lock SQL used `WHERE id IN (${Prisma.join(bayIds)})` with bare string ids.
- **Why it was wrong (rule/ADR/PRD):** PostgreSQL typed PKs as `uuid`; Prisma joined params as `text` → `operator does not exist: uuid = text` (P2010); booking txn aborted.
- **Pivot / fix:** Cast each id: `Prisma.sql\`${id}::uuid\`` inside `Prisma.join` for bay/tech lock queries.
- **Rule evolution:** updated `prisma-database.mdc` (cast UUID params for multi-row `FOR UPDATE`)
- **Re-audit result:** PASS (`npm test` 24/24; `npm run build` ok)

### 2026-08-11 — Parallel Jest workers raced shared Postgres fixtures
- **Phase:** V
- **Feature / plan:** `plans/05-availability-get-list-plan.md`
- **What went wrong / what AI proposed:** Default parallel Jest ran booking + availability + get/list integration suites concurrently against one Compose DB.
- **Why it was wrong (rule/ADR/PRD):** Shared `deleteMany` / seed mutations produced false `DUPLICATE_APPOINTMENT`, lock `CONFLICT`, and wrong availability reason codes — flaky validate against plan AC.
- **Pivot / fix:** `npm test` → `jest --runInBand` (watch/cov too).
- **Rule evolution:** updated `testing-standards.mdc` (serial integration runs for shared Postgres)
- **Re-audit result:** PASS (`npm test` 37/37; `npm run build` ok)

<!-- Add new entries below -->
