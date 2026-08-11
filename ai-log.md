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

<!-- Add new entries below -->
