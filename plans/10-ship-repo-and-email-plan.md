# 10 Ship Repo & Email Submit Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-12  
**References:** CONTEXT.md §2, §7 · plans 08–09 outputs · git-commit-standards.mdc

---

## Goal

Final **GitHub hygiene** and the **official email** to Kuldeep with repository + video links — closing the challenge at 100% package completion.

---

## Acceptance Criteria

### Repo hygiene

- [ ] Default branch has: runnable app, tests, PRD, SYSTEM_DESIGN, filled AI narrative (08), video URL (09), **`ai-log.md` present and readable on the pushed default branch** (not gitignored; reviewers must open the raw log on GitHub), clean tree.
- [ ] `.env` not tracked; `.env.example` present; `dist/` / `node_modules/` / raw videos gitignored.
- [ ] `origin` pushed; GitHub README renders; stranger can follow Setup.
- [ ] README includes video link (from 09).
- [ ] No secret leak on last push.

### Email package

- [ ] Reply to challenge thread with **both** links (GitHub + video), each clearly labeled.
- [ ] Links verified Incognito immediately before send.
- [ ] States Scenario A + backend in one sentence; confirms you are **happy with the process**.
- [ ] Concise professional tone (~80–180 words).
- [ ] After send: note date in `CONTEXT.md` §9 (submission sent).

---

## Task List

1. [ ] Confirm 08 + 09 done (narrative + live video URL on CONTEXT/README).
2. [ ] `git status` hygiene; stage docs only as needed; **you** run PowerShell `git add` / `git commit` / `push` (AI does not execute commit).
3. [ ] Browser-check GitHub README + video link.
4. [ ] Draft email in `plans/submission-email-draft.md` (optional to commit); send.
5. [ ] Mark CONTEXT §9 submitted; keep Sent copy for records.

**Out of scope:** new features, history rewrite/force-push unless you explicitly order later, re-recording video (return to 09).

---

## Materials

| Material | Purpose |
| --- | --- |
| GitHub URL | Link 1 |
| Video URL | Link 2 |
| Email draft template (below) | Send body |

### Email template

```text
Subject: Re: <original challenge subject> — Submission (Scenario A)

Hi Kuldeep,

Thank you for the Keyloop Software Engineer technical challenge. I am happy with the process.

I chose Scenario A (Unified Service Scheduler) and implemented the backend (NestJS + Prisma + PostgreSQL), with Swagger as the mocked client.

Please find my submission:
- GitHub repository: https://github.com/Donavfulish/Keyloop_Challenge_Scenario_X
- Video walkthrough (5–10 min): <VIDEO_URL>

The repo includes the System Design document, PRD, runnable API, tests (including concurrency), and an AI Collaboration Narrative.

I look forward to the technical interview.

Kind regards,
Do Donovan
```

---

## Validation Strategy

- Pre-send checklist: repo opens, video plays logged-out, both links in email, process-happiness sentence present.
- Commands: `git status`, optional `git check-ignore -v .env`.

---

## Design / PRD References

- `CONTEXT.md` §2, §7 (email package)  
- Evaluation dimensions 1–4 evidenced by repo + video  

---

## Risks / Edge Cases

- Private repo / request-access video → fix before send.  
- Sending before narrative or video ready → wait for 08/09.

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
