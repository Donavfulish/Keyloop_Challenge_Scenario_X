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

<!-- Add new entries below -->
