# 08 Submission Docs & AI Narrative Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-12  
**References:** CONTEXT.md §4, §7.2, §9 · SYSTEM_DESIGN.md §9 · AI_WORKFLOW.md §9 · PRD.md §12, §17 · `ai-log.md` · README AI Collaboration Narrative placeholder

---

## Goal

Make the **written submission docs** honest and complete: fill the mandatory README **AI Collaboration Narrative**, and sync tracker docs (CONTEXT decisions, PRD/AI_WORKFLOW checkboxes, plans 01–07 Status → Done) so the repo reads as finished engineering + clear AI ownership. No product/API code changes.

---

## Acceptance Criteria

### AI Collaboration Narrative (mandatory)

- [ ] README section is no longer a placeholder; four subsections filled:
  1. High-level strategy for guiding the AI  
  2. Process for verifying and refining output  
  3. How final code quality was ensured  
  4. Design-phase summary (link `SYSTEM_DESIGN.md` §9)
- [ ] Cites **≥3** real pivots from `ai-log.md` (e.g. seed UUID hex, Prisma `FOR UPDATE` uuid cast, Jest `--runInBand`, PIV manual gate).
- [ ] States candidate overrides (pessimistic locks vs optimistic; no Redis/cancel/auth in v1) and names **PIV**.
- [ ] ~400–800 words; first-person ownership; no invented features/secrets.

### Docs sync

- [ ] `CONTEXT.md` §9 filled: Scenario A, backend, Nest/Prisma/PG, assumptions documented, GitHub URL; video URL may stay `Pending` until plan **09**.
- [ ] `PRD.md` §12 ACs checked where tests/demo prove them; §17 milestones updated (Design + Implementation Done; submission in progress).
- [ ] `AI_WORKFLOW.md` §9: check engineering DoD items that are true; leave video unchecked until **09**.
- [ ] Plans `01`–`07` **Status:** **Done**.
- [ ] Optional: one line in `AI_WORKFLOW.md` §6 that **08–10** are submission plans (not product APIs).
- [ ] **`ai-log.md` is reviewable on GitHub:** it is **not** listed in `.gitignore`, **is tracked** (`git ls-files ai-log.md` non-empty), and will be on the default branch so reviewers can read the raw log (not only the README summary).

---

## Task List

1. [ ] Inventory `ai-log.md`; pick 3–5 pivot stories.
2. [ ] Write the four README narrative subsections; cross-link Design §9 + `ai-log.md` + `AI_WORKFLOW.md`.
3. [ ] Update `CONTEXT.md` §9 (video URL pending OK).
4. [ ] Tick `PRD.md` §12 / update §17; tick `AI_WORKFLOW.md` §9 engineering items; set plans 01–07 Status → Done.
5. [ ] Verify `ai-log.md` is **not** in `.gitignore` and **is** git-tracked (`git check-ignore -v ai-log.md` should not ignore it; `git ls-files ai-log.md` should list the file).
6. [ ] Proofread: narrative readable aloud in ~2 minutes (feeds video AI segment later).

**Out of scope:** video recording/upload, email to Kuldeep, API/test changes, adding `/metrics` to Swagger.

---

## Materials

| Material | Use |
| --- | --- |
| `ai-log.md` | Pivot evidence |
| `SYSTEM_DESIGN.md` §9 | Design-phase GenAI summary |
| `AI_WORKFLOW.md` | Name PIV / validate loop accurately |
| README placeholder headings | Keep Keyloop-required structure |

---

## Validation Strategy

- Manual: narrative claims match `ai-log.md`; CONTEXT §9 has no TBD except video; PRD ACs only checked if true.
- Commands: `git diff` review of markdown only.
- Tests: N/A.

---

## Design / PRD References

- `CONTEXT.md` §4, §7.2, §9  
- `SYSTEM_DESIGN.md` §9  
- `PRD.md` §12, §17  
- `AI_WORKFLOW.md` §0–§1, §5, §9  

---

## Risks / Edge Cases

- Generic AI essay without pivots → weak Keyloop “AI engineering” score.  
- Checking PRD boxes you didn’t verify.  
- Scope creep into video script (belongs in **09**).

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
