# Product Requirements Document (PRD)

**Product:** Unified Service Scheduler  
**Scenario:** Keyloop Technical Assessment — Scenario A (Ownership)  
**Document status:** Decisions locked — ready for System Design  
**Related docs:**
- Challenge context: [`CONTEXT.md`](./CONTEXT.md)
- Locked research decisions: [`SCENARIO_A_RESEARCH.md`](./SCENARIO_A_RESEARCH.md)
- Technical how (architecture, stack, schema, data flow): [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md) *(next)*

---

## 1. Document purpose & separation of concerns

This PRD defines **what** we are building, **why**, **for whom**, and **how we know it is done**.

It does **not** define **how** the system is engineered internally. That belongs in [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md).

| Concern | Document |
| --- | --- |
| Problem, goals, scope, requirements, acceptance | **This PRD** |
| Technical solution (per Keyloop Part 1) | **System Design** |

### What `SYSTEM_DESIGN.md` must contain (exact Keyloop brief)

Per [`CONTEXT.md`](./CONTEXT.md) §6 Part 1 — System Design Document, the design doc **must** include:

1. An **architecture diagram**
2. A **brief description of each component’s role**
3. An **explanation of the data flow**
4. A list of **chosen technologies with justifications**
5. A **strategy for observability** (e.g. logging, metrics, tracing)
6. A **dedicated section** describing how GenAI assisted in the **design** phase

Additional engineering detail useful for this project (schema, concurrency BE→DB flow, API contracts) may be included in System Design as supporting sections, but the six items above are the **mandatory** challenge outline.

**Why separate PRD and System Design?** Best practice: PRD owns product intent and acceptance; System Design owns technical solutioning. The PRD **refers** to System Design for implementation detail rather than duplicating it.

---

## 2. Executive summary

Dealership service booking is often capacity-blind: advisors book a clock time and hope a bay and the right technician are free later. That causes double-booking, mis-skilled assignments, and poor handoff.

This product is a **backend Appointment Scheduler** that accepts a booking only when it can assign **both** an eligible **ServiceBay** and a **qualified Technician** for the **full planned duration** of the service, then persists a **Confirmed Appointment** linking customer, vehicle, technician, and bay.

Primary consumers for this challenge: API clients demonstrated via **OpenAPI / Swagger UI / Postman** (no production frontend).

---

## 3. Background & problem statement

### 3.1 Current state (manual / fragmented booking)

- Customers book mainly by phone or walk-in.
- Advisors estimate duration and skill from experience.
- Capacity is checked loosely against calendars/boards—not as an atomic bay + qualified-tech reservation for a full interval.
- Bay/tech assignment is often deferred until day-of.
- Multiple channels can oversell the same capacity.

### 3.2 Desired state

A single backend source of truth where confirmation means:

> For dealership `D`, service type `S`, desired start `T`: there exist an eligible bay and qualified tech both free for `[T, T + duration(S))`, and that pair is reserved in one confirmed appointment record.

### 3.3 Why this matters

| Stakeholder pain | Product outcome |
| --- | --- |
| Customer arrives to a conflicted slot | Only capacity-feasible bookings are confirmed |
| Wrong technician for specialized work | Qualification gate before confirm |
| Job blocked waiting on wrong bay/equipment | Bay-type eligibility before confirm |
| No durable record of what was promised | Persistent appointment associations |

---

## 4. Goals & non-goals

### 4.1 Goals

1. Replace capacity-blind booking with **resource-constrained confirmation** (bay + qualified tech).
2. Expose a clear **REST API** that fulfills Scenario A acceptance criteria.
3. Persist a complete **Appointment** aggregate (customer, vehicle, technician, service bay).
4. Demonstrate **safe concurrent booking** behavior (no silent double-booking).
5. Ship with **seed data + tests** suitable for a Swagger/Postman walkthrough within a ~2-day implementation window.

### 4.2 Non-goals (explicit out of scope for v1)

- Production frontend / booking UI wizard  
- **Cancel / reschedule** appointment flows  
- Parts inventory, payments, SMS/email notifications, DMS sync  
- External ASE/certification providers or third-party bay calendars  
- Soft-hold / provisional reservation workflow  
- `Idempotency-Key` header / Redis-based idempotency store  
- Advanced schedule optimization (OR-tools, gap minimization, load balancing beyond first-fit)  
- Full shop-floor lifecycle after check-in (`CHECKED_IN`, `IN_PROGRESS`, `COMPLETED`, etc.)  
- Real authentication/authorization  
- Live third-party VIN decode APIs (e.g. NHTSA) for core booking  

Future / advanced ideas (Redis locks, soft holds, cancel, auth, etc.) are **not** a separate deliverable doc for this challenge; they belong in a short **Future considerations** subsection inside [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md) (see §18).

---

## 5. Users & personas

| Persona | Need from this system |
| --- | --- |
| **Service Advisor / BDC** (primary logical user) | Submit a booking request that only succeeds if shop capacity is real |
| **Service Manager** | Trust that confirmed appointments reflect actual bay/tech commitments; list a day of bookings |
| **API consumer / reviewer** (challenge reality) | Exercise flows via Swagger/Postman; inspect OpenAPI contract |
| **Customer** (indirect) | Benefits from feasible appointments; not a direct API actor in v1 |

---

## 6. Product scope (v1)

### 6.1 In scope

- Backend service layer only; client mocked via OpenAPI/Swagger/Postman  
- Atomic create-appointment (check + book in one operation)  
- Availability preview endpoint (read-only; no holds)  
- Get appointment by id  
- **List appointments by dealership + day** (demo-friendly)  
- Seeded domain data: dealerships, bays, technicians/skills, service types, customers, vehicles  
- Capacity rules: operating hours (`Asia/Ho_Chi_Minh`), qualification, bay type eligibility, interval overlap, first-fit allocation, **entire interval must fit** operating hours  
- Concurrent-safe confirmation using PostgreSQL transactions + conflict detection  
- Idempotent create via **DB unique constraint** on `(customerId, vehicleId, startTime)` only  

### 6.2 Delivery boundary

| Layer | Approach |
| --- | --- |
| Backend | Fully implemented |
| Frontend | Mocked / not built; Swagger UI + Postman are the presentation client |

---

## 7. Locked product decisions

These decisions are **requirements inputs**. Engineering detail for how they are implemented belongs in System Design.

| # | Topic | Locked decision |
| --- | --- | --- |
| 1 | Vehicle on create | Create payload uses **`vehicleId`** (not VIN). Vehicle records may still store a synthetic VIN for seed/demo believability. |
| 2 | Customer on create | Request requires **`customerId`**. Customers are seeded. Appointment references Customer + Vehicle. |
| 3 | Service types | Seeded DB table; each type has **`requiredSkill`** and **`requiredBayType`**. Exactly **3** types — see §10 (accepted). |
| 4 | Qualification | Technician is qualified iff `requiredSkill(serviceType) ∈ technician.skills`, same dealership, active. Single required skill per service type. |
| 5 | Bay model | **Typed bays** (bay type + service-type `requiredBayType`). |
| 6 | Timezone | Dealership local timezone = **`Asia/Ho_Chi_Minh`**. |
| 7 | Operating hours | **Mon–Fri 08:00–17:00** local. Reject past starts. **Entire** `[start, end)` must fit inside operating hours (must finish by 17:00). Duration from service type. |
| 8 | Availability | Half-open intervals `[start, end)`; only **`CONFIRMED`** appointments block capacity. |
| 9 | Allocation | Deterministic **first-fit** (ascending resource id). Load-balancing = future work. |
| 10 | API shape | Atomic **`POST /appointments`**; **`GET /availability`** (preview); **`GET /appointments/{id}`**; **`GET` list-by-day**. **No cancel API.** |
| 11 | Resources location | ServiceBay and Technician are **internal DB resources**. |
| 12 | Concurrency | **PostgreSQL transaction + conflict detection**; reliable end-to-end; explicit BE→DB flow in System Design. |
| 13 | Failure behavior | Single attempt; **no partial side effects**; structured error codes + messages (includes `VEHICLE_ALREADY_BOOKED`). |
| 14 | Idempotency | **Natural uniqueness only:** `(customerId, vehicleId, startTime)` enforced by **database unique constraint**. No `Idempotency-Key` header; no Redis. |
| 15 | Appointment status | Create produces **`CONFIRMED`** only. Cancel skipped. |
| 16 | Seed data | In-repo mock/seed data only for core booking path. |

---

## 8. Domain glossary (product definitions)

| Term | Definition |
| --- | --- |
| **Dealership** | Location/shop where bays and technicians belong |
| **Customer** | Person associated with the appointment (`customerId`) |
| **Vehicle** | Serviced asset referenced by **`vehicleId`** on create; may include synthetic VIN on the record for demo data |
| **Service Type** | Catalogued job with planned duration, required skill, required bay type |
| **Service Bay** | Physical stall with a **bay type**, owned by a dealership |
| **Technician** | Shop worker with one or more **skills**, owned by a dealership |
| **Qualified Technician** | Active tech at the dealership who has the service type’s required skill |
| **Eligible Bay** | Active bay at the dealership whose bay type matches the service type’s required bay type |
| **Appointment** | Confirmed reservation associating customer, vehicle, service type, dealership, technician, bay, and time interval |
| **Availability** | Existence of at least one eligible bay **and** one qualified tech both free for the full interval |
| **Vehicle already booked** | Vehicle already has a **CONFIRMED** appointment whose interval overlaps the requested `[start, end)` |

---

## 9. Functional requirements

### 9.1 Core booking flow (maps to challenge)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-1 | System shall accept a booking request specifying **dealershipId**, **vehicleId**, **service type**, **desired start time**, and **customerId**. | Must |
| FR-2 | System shall resolve planned **duration** from the service type and compute `end = start + duration`. | Must |
| FR-3 | Before confirming, system shall verify existence of an **eligible bay** and **qualified technician** both free for the entire `[start, end)`. | Must |
| FR-4 | On success, system shall persist a **CONFIRMED** appointment associating customer, vehicle, technician, and service bay (plus dealership, service type, interval). | Must |
| FR-5 | System shall not partially reserve bay without tech (or vice versa). Confirmation is all-or-nothing. | Must |

### 9.2 Validation & time rules

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-6 | Reject requests where the **entire** `[start, end)` is not inside Mon–Fri **08:00–17:00** in `Asia/Ho_Chi_Minh` (appointment must finish by 17:00). | Must |
| FR-7 | Reject starts in the past (relative to booking time). | Must |
| FR-8 | Reject unknown `customerId`, `vehicleId`, service type, or dealership with clear not-found/validation semantics. | Must |
| FR-9 | Reject booking when the vehicle already has a CONFIRMED appointment overlapping the requested interval (`VEHICLE_ALREADY_BOOKED`). | Must |

### 9.3 Capacity, allocation, concurrency

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-10 | Overlap uses half-open intervals so adjacent bookings (`10:00–11:00`, `11:00–12:00`) do not conflict. | Must |
| FR-11 | Only `CONFIRMED` appointments occupy bay/tech capacity. | Must |
| FR-12 | When multiple bay/tech pairs are free, assign using **first-fit by ascending id**. | Must |
| FR-13 | Concurrent booking attempts for conflicting resources shall yield at most one success; loser receives a capacity conflict response (no silent overwrite). | Must |
| FR-14 | Failed capacity checks leave no appointment side effects. | Must |

### 9.4 API capabilities (product contract — not transport design)

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-15 | Provide atomic create-appointment operation (`POST /appointments`). | Must |
| FR-16 | Provide availability preview (`GET /availability`) using the same rules without writing. Preview is informational; create must re-check. | Must |
| FR-17 | Provide get-appointment-by-id. | Must |
| FR-18 | Provide **list appointments by dealership and calendar day** (dealership local day in `Asia/Ho_Chi_Minh`) for demo/walkthrough. | Must |
| FR-19 | Create shall be idempotent via DB uniqueness on `(customerId, vehicleId, startTime)`. | Must |
| FR-20 | Errors shall include stable machine-readable codes (see §14), including `VEHICLE_ALREADY_BOOKED`. | Must |
| FR-21 | **No** cancel/reschedule endpoint in v1. | Must |

### 9.5 Data / catalog expectations

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-22 | Persist and seed **3 service types** per §10, each with duration, required skill, required bay type. | Must |
| FR-23 | Seed at least one dealership with multiple bays (varied types) and technicians (varied skills) sufficient to demo success and conflict cases. | Must |

> Endpoint paths, payload schemas, DB tables, and transaction steps: see [`SYSTEM_DESIGN.md`](./SYSTEM_DESIGN.md).

---

## 10. v1 service catalog (accepted)

| Code | Name | Duration | Required skill | Required bay type | Why included |
| --- | --- | ---: | --- | --- | --- |
| `OIL_CHANGE` | Oil & filter change | 60 min | `LUBE` | `GENERAL` | Common happy path |
| `BRAKE_INSPECT` | Brake inspection | 60 min | `BRAKES` | `GENERAL` | Qualification bottleneck demo |
| `ALIGNMENT` | Wheel alignment | 90 min | `ALIGNMENT` | `ALIGNMENT` | Bay-type constraint demo |

---

## 11. User journeys / use cases

### UC-1 — Confirm feasible appointment (happy path)

1. Client sends create with `customerId`, `vehicleId`, service type, dealership, start.  
2. System validates inputs and time rules (full interval inside hours).  
3. System finds first-fit eligible bay + qualified tech free for full duration.  
4. System persists CONFIRMED appointment.  
5. Client receives appointment with assigned bay and technician.

### UC-2 — Capacity conflict

1. Client requests a slot where no bay+tech combination is free.  
2. System returns conflict with structured code.  
3. No appointment row is created.

### UC-3 — Vehicle already booked

1. Client requests a slot that overlaps an existing CONFIRMED appointment for the same `vehicleId`.  
2. System returns `VEHICLE_ALREADY_BOOKED`.  
3. No new appointment is created.

### UC-4 — Preview then book

1. Client calls availability preview for a proposed slot.  
2. Client receives feasible/infeasible result.  
3. Client calls create; system re-validates capacity under concurrency controls.

### UC-5 — Idempotent retry (natural key)

1. Client retries create with the same `(customerId, vehicleId, startTime)`.  
2. DB unique constraint prevents a second row; API returns a documented duplicate/idempotent response (exact HTTP mapping in System Design).

### UC-6 — Fetch confirmation

1. Client retrieves appointment by id.  
2. Response shows customer, vehicle, tech, bay, service type, interval, status.

### UC-7 — List by day (demo)

1. Client lists appointments for a dealership on a given local calendar day.  
2. Response returns that day’s appointments for walkthrough/demo.

---

## 12. Acceptance criteria (challenge-aligned)

### AC — Scenario requirement 1 (resource-constrained booking)

- [x] API accepts booking for specific **vehicleId**, service type, dealership, desired time (plus customerId).  
- [x] Invalid catalog/time/customer/vehicle inputs are rejected clearly.

### AC — Scenario requirement 2 (real-time availability)

- [x] Confirmation requires eligible bay **and** qualified tech free for entire duration.  
- [x] Overlap/back-to-back behavior matches half-open interval rules.  
- [x] Entire interval outside Mon–Fri 08:00–17:00 `Asia/Ho_Chi_Minh` is rejected.  
- [x] Concurrent conflicting creates do not both succeed.  
- [x] Overlapping booking for same vehicle returns `VEHICLE_ALREADY_BOOKED`.

### AC — Scenario requirement 3 (confirmed record)

- [x] Successful booking persists appointment linking customer, vehicle, technician, service bay.  
- [x] Appointment is retrievable after create.  
- [x] List-by-day returns appointments for demo.

### AC — Challenge delivery bar

- [x] Backend runnable from README instructions.  
- [x] Tests cover core business logic (qualification, bay type, overlap, vehicle conflict, concurrency/conflict, happy path).  
- [x] OpenAPI/Swagger (or equivalent) suitable for demo video.  
- [x] Assumptions documented; PRD ↔ System Design cross-linked.  
- [x] System Design includes all six Keyloop-required sections (incl. dedicated GenAI design section).

---

## 13. Non-functional requirements (product-level)

Detailed mechanisms live in System Design; product expectations:

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-1 | Correctness | No double-booking of the same bay or tech for overlapping CONFIRMED intervals |
| NFR-2 | Reliability | Create is atomic; failures leave no partial appointment |
| NFR-3 | Consistency | Availability preview and create share the same business rules |
| NFR-4 | Observability | Booking attempts (success/conflict/validation) are traceable — strategy in System Design per Keyloop brief |
| NFR-5 | Maintainability | Domain rules (hours, skills, bay types, durations) are data-driven via seeded catalog where practical |
| NFR-6 | Performance (challenge) | Single-dealership demo load is sufficient; no claim of global scale required |
| NFR-7 | Security (challenge) | No real PII; synthetic seed data only; auth out of scope |

---

## 14. Error catalog (product codes)

| Code | Meaning (product) | Typical client expectation |
| --- | --- | --- |
| `OUTSIDE_OPERATING_HOURS` | Entire `[start, end)` not within Mon–Fri 08:00–17:00 `Asia/Ho_Chi_Minh` | Fix time |
| `NO_QUALIFIED_TECH` | No active tech with required skill free | Pick another time/type |
| `NO_BAY_AVAILABLE` | No eligible bay free | Pick another time/type |
| `NO_BAY_TECH_COMBINATION` | Resources exist individually but no free pair together | Pick another time |
| `VEHICLE_ALREADY_BOOKED` | Same vehicle already has a CONFIRMED overlapping appointment | Pick another time / different vehicle |
| `VEHICLE_NOT_FOUND` | Unknown `vehicleId` | Fix vehicle input |
| `CUSTOMER_NOT_FOUND` | Unknown `customerId` | Fix customer |
| `DEALERSHIP_NOT_FOUND` / `SERVICE_TYPE_NOT_FOUND` | Unknown catalog refs | Fix refs |
| `CONFLICT` | Concurrent bay/tech booking lost the race / blocked | Retry different slot or retry later |
| `DUPLICATE_APPOINTMENT` | Same `(customerId, vehicleId, startTime)` already exists (natural key) | Treat as idempotent/duplicate per System Design mapping |

HTTP status mapping (400 vs 404 vs 409, etc.) is finalized in System Design; PRD requires **consistent, documented mapping**.

---

## 15. Assumptions & constraints

1. Backend-only implementation satisfies the Keyloop “choose one layer” rule; Swagger/Postman is the client.  
2. One primary dealership in seed is enough; API still requires `dealershipId` for correctness.  
3. Create uses **`vehicleId`**; any VIN on vehicle rows is seed/demo metadata only (synthetic, not live-validated via third parties).  
4. Planned duration is fixed per service type (no advisor override in v1).  
5. Appointment status in v1 is **`CONFIRMED`** only; **cancel is out of scope**.  
6. PostgreSQL is the system of record for capacity, concurrency, and natural-key idempotency.  
7. Ambiguities in the challenge brief are resolved by this PRD + research decisions.

---

## 16. Success metrics (for this assessment)

| Metric | Target |
| --- | --- |
| Scenario A core requirements covered | 3/3 |
| Demo paths | Happy path + conflict + vehicle-already-booked + back-to-back + get-by-id + list-by-day |
| Test confidence | Automated tests for qualification, bay type, overlap, vehicle conflict, concurrency/conflict |
| Reviewer clarity | PRD and System Design separate; System Design matches Keyloop’s six required sections |

---

## 17. Milestones (product process)

| Phase | Output | Status |
| --- | --- | --- |
| Research & decisions | `SCENARIO_A_RESEARCH.md` | Done |
| PRD | `PRD.md` (this doc) | **Locked** |
| System Design | `SYSTEM_DESIGN.md` (Keyloop Part 1 sections) | **Done** |
| Implementation | Backend + tests + OpenAPI | **Done** |
| Submission artifacts | README AI narrative + video | **In progress** (narrative: plan **08**; video: plan **09**; ship/email: plan **10**) |

---

## 18. Future vision — do we need a separate doc?

**Recommendation: No separate `FUTURE.md` for this challenge.**

| Option | Verdict |
| --- | --- |
| New standalone future-vision doc | Extra maintenance; **not** required by Keyloop; easy to look padded |
| Short **“Future considerations / out-of-scope evolution”** section in `SYSTEM_DESIGN.md` | **Preferred** — shows foresight without splitting source of truth |
| Mentions only in PRD non-goals | Good for product boundary; less space for technical evolution (Redis locks, EXCLUDE constraints, soft holds, cancel, auth) |

Put advanced ideas (Redis distributed locks, `Idempotency-Key`, soft holds, cancel/reschedule, load-balanced allocation, auth, DMS sync, etc.) in System Design as **explicitly deferred**, so interviewers see judgment: you know the upgrades, you chose not to inflate v1.

---

## 19. Resolved open items

| # | Item | Decision |
| --- | --- | --- |
| 1 | 3 service types (§10) | **Accepted** as proposed |
| 2 | Timezone | **`Asia/Ho_Chi_Minh`** |
| 3 | Operating-hours edge | **Entire** `[start, end)` must fit (finish by 17:00) |
| 4 | Vehicle on create | **`vehicleId`** (not VIN in payload) |
| 5 | Cancel API | **Skip** |
| 6 | List-by-day | **Include** |
| 7 | Idempotency | **DB unique constraint** on `(customerId, vehicleId, startTime)` only — no Redis / no Idempotency-Key header |
| 8 | Error catalog | Include **`VEHICLE_ALREADY_BOOKED`** |
| 9 | System Design outline | Follow **exactly** Keyloop/`CONTEXT.md` Part 1 mandatory sections (incl. dedicated GenAI design section) |

---

## 20. Traceability

| Challenge requirement | PRD coverage |
| --- | --- |
| Resource-constrained booking | §9 FR-1..FR-5, UC-1 |
| Real-time availability (bay + qualified tech, full duration) | §9 FR-3, FR-9..FR-14, UC-2, UC-3 |
| Confirmed appointment record with associations | §9 FR-4, FR-17, FR-18, UC-6, UC-7 |

---

## 21. Approval

| Role | Name | Decision | Date |
| --- | --- | --- | --- |
| Product owner (candidate) | Do | Decisions locked (this revision) | 2026-08-10 |
| Design follow-up | — | Proceed to `SYSTEM_DESIGN.md` | |
