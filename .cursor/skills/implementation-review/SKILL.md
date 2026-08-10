---
name: implementation-review
description: >-
  Self-audits Unified Service Scheduler implementation against the approved
  feature plan, PRD/Design invariants, and .cursor/rules. Use after coding
  (PIV Validate), before marking a plan done, or when the user asks for an
  implementation review / audit.
---

# Implementation Review Skill

## When

After [I] Implementation for a feature plan, or on demand (“audit this against the plan”).

## Inputs

- Approved `plans/[feature]-plan.md`
- Diff / files changed in this feature
- Relevant `.cursor/rules/*.mdc`

## Audit checklist

Copy and mark each item:

```text
Review Progress:
- [ ] Plan AC all satisfied (or explicitly deferred with reason)
- [ ] Tasks completed; no silent scope creep
- [ ] Architecture boundaries respected (no Prisma in controllers)
- [ ] If booking path touched: FOR UPDATE on VEHICLE + candidate BAYS + TECHS; lock order OK
- [ ] Half-open overlap; CONFIRMED-only occupancy
- [ ] Timezone/hours: Asia/Ho_Chi_Minh at app layer; entire interval fits
- [ ] Error codes/HTTP match Design §3.4
- [ ] Validation Strategy commands run (or blocked with clear reason)
- [ ] Tests added/updated per plan (esp. concurrency if in scope)
- [ ] No PRD non-goals introduced (cancel/Redis/auth/VIN create)
```

## Output format

```markdown
## Verdict: PASS | FAIL

### Findings
- 🔴 Critical: ...
- 🟡 Suggestion: ...
- 🟢 Note: ...

### Evolution actions (if FAIL)
- Bug fix: ...
- Rule update: create/update `.cursor/rules/<name>.mdc` → ...
- ai-log.md entry: yes/no
- Re-audit required: yes
```

## Evolution loop

On FAIL: fix bug → update/create `.mdc` → suggest `ai-log.md` entry → re-run this skill until PASS.
