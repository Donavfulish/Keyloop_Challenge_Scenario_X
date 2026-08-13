# Keyloop Software Engineer Technical Challenge — Context

> Source: recruitment email from Kuldeep Singh (TA Partner | Keyloop) + `KeyloopCodingChallange.pdf` (V1.0, 01/01/25).  
> Candidate: Do  
> Deadline: submit within **one week** of receiving the challenge.

---

## 1. Purpose of this document

This file is the working brief for the Keyloop coding challenge. It consolidates the email instructions and the official challenge PDF so design, implementation, docs, and video stay aligned with what Keyloop evaluates.

---

## 2. Application context (from email)

- **Company:** Keyloop — automotive technology company.
- **Role:** Software Engineer.
- **Next step after submission:** technical interview to discuss the approach in more detail.
- **What to reply with when ready:**
  - Link to the GitHub repository
  - Link to the video walkthrough
- **Ask from recruiter:** confirm you are happy with the process.

---

## 3. What you must do (process overview)

1. Pick **one** of four scenarios from the challenge document.
2. Prepare a brief **system design document**.
3. Implement **either** the backend **or** the frontend service layer (mock/stub the other).
4. Push code to a Git repository (with documentation and tests).
5. Record a **5–10 minute** video walkthrough of the solution.

---

## 4. Philosophy of the challenge

### Real-world simulation

The scenarios mimic ambiguous real-world requirements. If something is unclear:

- Make a **reasonable assumption**.
- **Document that assumption** in the System Design Document.

### Engineering with AI agents (mandatory)

GenAI tools are treated as an essential collaborator. Keyloop evaluates **not only** core technical skills **but more importantly**:

- Ability to strategically **direct** AI
- Ability to **validate** AI output
- Ability to **take ownership** of an AI-generated solution

Your process for guiding and verifying the AI’s work is a **primary evaluation criterion**.

Suggested tools (any preferred tool is fine): OpenCode, Google Antigravity, Gemini CLI, GitHub Copilot, Kiro.

---

## 5. Scenario options (choose exactly one)

### Scenario A — The Unified Service Scheduler

| Field | Detail |
| --- | --- |
| **Domain** | Ownership |
| **Task** | Appointment Scheduler to replace manual booking systems |

**Core requirements**

1. **Resource Constrained Booking:** Allow a user to request a service appointment for a specific vehicle, service type, and dealership at a desired time.
2. **Real-Time Availability Check:** Before confirming, check availability of both a **ServiceBay** and a **qualified Technician** for the entire service duration.
3. **Confirmed Appointment Record:** On success, create a persistent **Appointment** associating customer, vehicle, technician, and service bay.

---

### Scenario B — The Intelligent Inventory Dashboard

| Field | Detail |
| --- | --- |
| **Domain** | Supply |
| **Task** | Intelligent Inventory Dashboard for dealership managers’ real-time stock overview |

**Core requirements**

1. **Inventory Visualization:** Filterable list of vehicles in a dealership’s inventory (e.g. make, model, age).
2. **Aging Stock Identification:** Automatically identify and prominently display “aging stock” (vehicles in inventory **> 90 days**).
3. **Actionable Insights:** Allow a manager to log and persist a status / proposed action for each aging vehicle (e.g. “Price Reduction Planned”).

---

### Scenario C — The Sales Lead Management Tool

| Field | Detail |
| --- | --- |
| **Domain** | Demand |
| **Task** | Lightweight Sales Lead Management Tool for website leads |

**Core requirements**

1. **Lead Inbox:** Display a list of all incoming sales leads.
2. **Lead Details View:** Clicking a lead shows full details and a chronological log of follow-up activities.
3. **Activity Logging:** Interface for a salesperson to log a new follow-up activity (e.g. “Called customer”); must be persisted.

---

### Scenario D — The Unified Document Viewer

| Field | Detail |
| --- | --- |
| **Domain** | Operate |
| **Task** | Unified Document Viewer for all documents related to a vehicle, connecting to two mocked dealership systems |

**Core requirements**

1. **Unified Search:** Single search UI; user enters a Vehicle Identification Number (**VIN**).
2. **Data Aggregation:** Backend makes **parallel** requests to two mocked external APIs — a **Sales System API** and a **Service System API**.
3. **Aggregated View:** UI shows one consolidated list of documents from both sources, clearly indicating the **source system** for each.

---

## 6. Challenge structure

Work must be based on the **single scenario** chosen.

### Part 1 — System Design Document

Free format (Markdown, PDF, diagram, etc.). Must include:

- Architecture diagram
- Brief description of each component’s role
- Explanation of data flow
- Chosen technologies **with justifications**
- Observability strategy (logging, metrics, tracing)
- Dedicated section: how GenAI assisted in the **design** phase

### Part 2 — Service Implementation (choose one layer)

Implement **fully** either backend **or** frontend; mock/stub the other. Fulfil the acceptance criteria of the chosen scenario for the selected layer.

| Choice | Expectations |
| --- | --- |
| **Backend** | Expose a RESTful API; use a **persistent database**. Mock/stub the client with a test harness, cURL examples, or API contract (e.g. OpenAPI). |
| **Frontend** | Web app demonstrating the full UX for the scenario. Mock backend via static data, mock API library, or local JSON server. |

**Build for the future:** design and implementation should consider scalability, performance, reliability, maintainability, and observability.

---

## 7. Deliverables checklist

### 1. System Design Document

Architectural plan covering everything in Part 1.

### 2. Working code (Git repository)

Must include:

- [ ] `README.md` with clear build / run / test instructions
- [ ] Dedicated README section: **AI Collaboration Narrative**
  - High-level strategy for guiding the AI
  - Process for verifying and refining output
  - How final code quality was ensured
- [ ] Test suite validating **core business logic**
- [ ] Chosen service layer implementation (+ mocks for the other side)

### 3. Video submission (5–10 minutes)

Must cover:

1. Brief introduction of yourself and chosen scenario
2. Walkthrough of system design and implementation highlights
3. Summary of AI collaboration story (**1–2 minutes**)
4. Brief demo of the application
5. What you learned and challenges faced

### Email submission package

Reply to Kuldeep with:

- GitHub repository link
- Video walkthrough link

---

## 8. Evaluation framework (four dimensions)

| # | Dimension | What they look for |
| --- | ---: | --- |
| 1 | Problem Solving & System Design | Clarity, logic, foresight of architecture |
| 2 | Technical Execution | Quality, correctness, testing of implementation |
| 3 | AI Engineering & Verification | Strategy for directing AI; verify, debug, own the solution |
| 4 | Communication & Presentation | Clarity and professionalism of docs + video |

---

## 9. Working decisions (to fill in as we go)

| Decision | Status | Notes |
| --- | --- | --- |
| Chosen scenario | **A** | Unified Service Scheduler (Ownership) |
| Layer to implement | **Backend** | REST + persistent PostgreSQL; Swagger/Postman as client |
| Tech stack | **NestJS + Prisma + PostgreSQL** | TypeScript modular monolith; no Redis in v1 |
| Assumptions documented | **Yes** | [`PRD.md`](./PRD.md) §15 · [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md) ADRs / locked assumptions |
| Repo URL | https://github.com/Donavfulish/Keyloop_Challenge_Scenario_X | Default branch `main` |
| Video URL | Pending | 5–10 min walkthrough — plan **09** |
| Submission target date | Within 1 week of challenge email | Written docs in progress (plan **08**); ship/email is plan **10** |

---

## 10. Suggested project workflow

1. Confirm scenario + layer (backend vs frontend).
2. Write System Design first (architecture, data flow, assumptions, AI design usage).
3. Implement the chosen layer with tests for core business logic.
4. Mock/stub the other layer appropriately.
5. Flesh out README (run instructions + AI Collaboration Narrative).
6. Record video covering all required talk tracks.
7. Push to GitHub; reply to Kuldeep with repo + video links.

---

## 11. Source artifacts

- Email: Kuldeep Singh, TA Partner | Keyloop (Software Engineer role challenge invite)
- PDF: `KeyloopCodingChallange.pdf` — Keyloop Technical Assessment, V1.0 (01/01/25), © Keyloop – Public
