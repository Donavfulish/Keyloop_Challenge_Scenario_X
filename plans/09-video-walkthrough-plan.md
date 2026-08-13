# 09 Video Walkthrough Plan

> PIV [P] artifact. **Do not implement until approved.** After approval: clear context; implement in a new session using only this plan + `.cursor/rules`.

**Status:** Approved  
**Owner:** Do  
**Date:** 2026-08-12  
**References:** CONTEXT.md §7.3, §8 · SYSTEM_DESIGN.md §1–§3, §7, §9 · README demo script · plan 08 narrative · `ai-log.md`

---

## Goal

Produce a **5–10 minute** walkthrough video that hits every Keyloop required talk-track, with a rehearsable script, a frozen demo environment, quality recording, and a **viewable** published link. End state: video URL ready for CONTEXT/README and the submission email (plan **10**).

---

## Acceptance Criteria

### A. Demo environment freeze (before camera)

- [ ] Compose + migrate + seed + `start:dev` works from README.
- [ ] `npm test`, `npm run test:e2e`, `npm run build` green.
- [ ] Smoke: `/health`, Swagger `/api` (four APIs), `/metrics` (Prometheus text OK even if not in Swagger).
- [ ] **Demo Day Card** exists (`plans/demo-day-card.md`): ports, reset commands, **future Mon–Fri ICT `startTime`**, seed UUIDs, “wipe appointments between takes” note.

### B. Script & materials

- [ ] `plans/video-script.md` exists with timed segments totaling **7–9 min** target (hard window **5–10**):

| # | Segment | Target | Must include |
| --- | --- | ---: | --- |
| 1 | Intro | 45–60s | Name, Scenario A, backend-only + why |
| 2 | Design / impl highlights | 2–2.5 min | Monolith+PG, `FOR UPDATE` order, first-fit, **Timezone handling (`Asia/Ho_Chi_Minh` using Luxon + `timestamptz`)**, four APIs |
| 3 | AI collaboration | **1–2 min** | Strategy + ≥2 ai-log pivots + ownership |
| 4 | Live demo | 2.5–3.5 min | **201 create** + **409 with visible `code`**; get or list or availability |
| 5 | Learnings | 45–75s | Hard parts + Design §8 deferrals (not building them) |

- [ ] Script includes storyboard cues: `face` / `screen` / `split`, assets, backup B-roll if live demo fails.
- [ ] Demo click-flow written (Swagger preferred) using Demo Day Card payloads.

### C. Recording quality

- [ ] **Face on camera** for intro and closing.
- [ ] **Clear intelligible audio** (playback test); no clipping; notifications silenced.
- [ ] Screen **≥720p** (1080p preferred); Swagger / error `code` readable; no `.env`/secrets/PII on screen.
- [ ] **Before hitting record:** zoom **browser (Swagger UI) and Terminal to 125%–150%** so JSON, error `code`s, and CLI text are easily readable on a 1080p playback. Do not record at 100% zoom.
- [ ] Framing: head-and-shoulders, decent lighting (no strong backlight).
- [ ] AI segment usable footage **60–120s**; demo shows 201 + 409.

### D. Edit & publish

- [ ] Final cut **5:00–10:00**; all five topics kept; dead air/mistakes/secrets removed.
- [ ] Uploaded **YouTube Unlisted** (preferred) or Drive “anyone with link can view”; verified in Incognito.
- [ ] Description: scenario, stack, GitHub URL, optional chapter timestamps.
- [ ] `CONTEXT.md` §9 video URL set; optional README one-liner with same link.
- [ ] No multi‑hundred‑MB video binaries committed to git.

---

## Task List

1. [ ] Run freeze smoke + write `plans/demo-day-card.md` (pick camera-day `startTime`).
2. [ ] Write `plans/video-script.md` (script + storyboard + demo flow + AI bullets from plan 08 / ai-log).
3. [ ] Dry-read with timer; trim to ≤9:30 spoken estimate.
4. [ ] Zoom Swagger UI **and** Terminal to **125%–150%** → A/V sample → rehearse once → reset DB/appointments → record final take(s). Do not start the take until zoom is applied.
5. [ ] Edit, export 1080p H.264, upload, Incognito-verify link.
6. [ ] Paste URL into CONTEXT (and README if desired).

**Out of scope:** rewriting product code (unless demo blocker → minimal fix + ai-log + rule), email send (→ **10**), fancy motion graphics.

---

## Materials

| Material | Suggested path | Purpose |
| --- | --- | --- |
| Demo Day Card | `plans/demo-day-card.md` | Env + payloads |
| Presentation script + storyboard | `plans/video-script.md` | Words + camera mode |
| Step-by-step demo flow | Inside script | Swagger clicks + bodies |
| Architecture visual | SYSTEM_DESIGN §1 (or PNG export) | Design segment |
| AI pivot bullets | From `ai-log.md` / plan 08 | AI segment |
| Optional 3–5 slides | local only | Title / architecture / thanks |
| B-roll screenshots | local / optional `docs/` | Fallback if live demo dies |
| Recording tool | OBS / Loom / etc. | Face + screen |

### Presentation flow (skeleton)

1. Face — intro  
2. Screen — architecture / lock story  
3. Face or split — AI 1–2 min  
4. Screen — Swagger demo (create → conflict → get/list or availability; optional `/metrics`)  
5. Face — learnings + thank you  

---

## Validation Strategy

- Commands: setup + `npm test` / `test:e2e` / `build` before record.
- Manual: full video watch once; timing; five segments; logged-out link works; codes readable.
- Concurrency: covered by existing e2e; no need to film parallel clients unless you want.

---

## Design / PRD References

- `CONTEXT.md` §7.3 (video outline), §8 dimension 4  
- `SYSTEM_DESIGN.md` §1–§3, §7, §9  
- `PRD.md` §11 UC-1 / UC-2 (demo story)  
- README demo + observability sections  

---

## Risks / Edge Cases

- Past `startTime` on record day → refresh Demo Day Card.  
- Natural-key collision mid-take → wipe appointments / reset.  
- Over 10 min → cut design before cutting AI or demo proof.  
- Drive “request access” → fix sharing before calling publish done.

---

## Approval

- [x] Human approved — proceed to Context Clear → [I]
