---
name: piv-plan
description: >-
  Generates a strict PIV feature plan (`plans/[feature]-plan.md`) from PRD and
  SYSTEM_DESIGN for the Unified Service Scheduler. Use when planning a feature,
  starting the P phase, or when the user asks for a *-plan.md before coding.
---

# PIV Plan Skill

## When

User asks to plan a feature / start PIV [P]. **Do not write application code** in this session.

## Steps

1. Read `AI_WORKFLOW.md` §2 and `plans/_TEMPLATE.md`.
2. Read cited sections of `PRD.md` and `SYSTEM_DESIGN.md` only (not the whole chat history of discarded options).
3. Write `plans/[feature]-plan.md` with **all** required sections:
   - Goal
   - Acceptance Criteria (checkboxes)
   - Task list (ordered, file-level where possible, explicit out of scope)
   - Validation Strategy (commands + Swagger/manual + concurrency if relevant)
   - Design / PRD references (§ numbers)
   - Risks / edge cases
4. Stop and ask for **human approval**. Remind them to **clear context** before [I].

## Constraints

- No implementation, no “quick scaffold” unless the user explicitly overrides.
- Scope must fit one feature slice from `AI_WORKFLOW.md` §6 unless user specifies otherwise.
- Encode Design locks: pessimistic `FOR UPDATE` on vehicle+bays+techs, app-layer `Asia/Ho_Chi_Minh`, no Redis/cancel/auth.
