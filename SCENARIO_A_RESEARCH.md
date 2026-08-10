# Scenario A — Research, Concerns & Decision Workbook

> Purpose: clear **domain understanding** before writing the System Design Document.  
> Scope assumed for this challenge: **backend-focused** Unified Service Scheduler; client mocked via OpenAPI / Swagger / Postman.  
> How to use: read each section → use **My decision** slots to lock choices → feed locked decisions into the System Design Doc.

---

## 0. Challenge requirements (ground truth)

From Keyloop Scenario A — *The Unified Service Scheduler* (Ownership):

1. **Resource-constrained booking:** request a service appointment for a specific **vehicle**, **service type**, and **dealership** at a **desired time**.
2. **Real-time availability check:** before confirming, check availability of both a **ServiceBay** and a **qualified Technician** for the **entire service duration**.
3. **Confirmed appointment record:** on success, persist an **Appointment** associating **customer**, **vehicle**, **technician**, and **service bay**.

Anything beyond this is optional unless you choose to include it as a documented assumption.

---

## 1. How manual booking works today (traditional solution)

### 1.1 Actors in a typical dealership service lane


| Actor                        | Role in booking                                                                  |
| ---------------------------- | -------------------------------------------------------------------------------- |
| **Customer**                 | Calls, walks in, or (sometimes) books online; wants a convenient time.           |
| **Service Advisor / BDC**    | Takes the request, asks vehicle + concern, offers times, writes the appointment. |
| **Service Manager**          | Watches capacity, rebalances when the board is overloaded.                       |
| **Technician**               | Performs the work; has skills/certifications and a daily load.                   |
| **Service Bay**              | Physical stall (sometimes with equipment: lift, alignment rack, EV charger).     |
| **DMS / paper / whiteboard** | Where the booking is recorded — often imperfectly synced across channels.        |


### 1.2 Typical manual / semi-manual flow (customer + ops)

```text
Customer calls / walks in
        │
        ▼
Advisor captures: who, contact, vehicle (plate/VIN/year-make-model), concern
        │
        ▼
Advisor estimates service type + duration (experience / OP codes / labor guide)
        │
        ▼
Advisor looks at a calendar board / DMS screen / spreadsheet
  - “Is Tuesday morning free?”
  - Mentally checks: do we have a tech who can do this?
  - Mentally checks: do we have a free stall / right equipment?
        │
        ▼
Advisor offers 1–2 specific times (common sales technique)
        │
        ▼
Books appointment (sometimes only advisor name + time — bay/tech assigned later)
        │
        ▼
Confirmation text/email (if process is followed)
        │
        ▼
Day-of: assign bay + tech when the car arrives (or reshuffle the board)
```

### 1.3 What “manual” really means in practice

It is rarely a pure paper book today. More often it is:

- Phone-first booking handled by humans
- Time slotted roughly (“Tue 9:00”) without locking **both** bay and qualified tech for the full duration
- Tech/bay assignment deferred until the morning (“we’ll put you with whoever is free”)
- Multiple entry points (phone, walk-in, website) that **do not share one real-time capacity check** → double-booking and overselling shop hours

**Key insight for this challenge:** Keyloop’s Scenario A is specifically about moving from “book a time and hope capacity exists” to **capacity-aware booking** where confirming a slot requires **ServiceBay + qualified Technician free for the whole duration**.

---

## 2. Pain points of manual booking → what a scheduler improves


| Pain point (manual / fragmented)                | Business impact                                | How an Appointment Scheduler helps                            |
| ----------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------- |
| Availability is guessed, not checked atomically | Double-booking, angry customers at the counter | Real-time check against shared bay + tech calendars           |
| Wrong tech skill for the job                    | Rework, delays, unfinished jobs                | Qualified-tech matching by service type / skill               |
| Duration underestimated                         | Cascade delays all afternoon                   | Service type → planned duration drives the reservation window |
| Bay/equipment ignored                           | Job sits waiting for a lift / rack             | Bay treated as a first-class resource                         |
| Multiple channels out of sync                   | Oversold mornings, empty afternoons            | Single source of truth for capacity                           |
| Advisor time wasted on “calendar Tetris”        | Less time advising / selling work              | System proposes or validates slots                            |
| Little audit trail of what was promised         | Disputes, poor handoff                         | Persistent Appointment with customer/vehicle/tech/bay         |


### Value proposition (one sentence)

Replace human guesswork booking with a **capacity-constrained confirmation**: a requested `(dealership, vehicle, service type, start time)` becomes an appointment only if a **matching bay + qualified tech** can be reserved for the full interval.

---

## 3. Your three-step flow — review & naming

Your breakdown is correct for the **happy path**. Slight naming clarity for design docs:


| Your name          | Suggested design name             | Challenge mapping |
| ------------------ | --------------------------------- | ----------------- |
| Booking step       | **Request / Intake**              | Requirement 1     |
| Real-time checking | **Availability & Allocation**     | Requirement 2     |
| Return step        | **Confirm / Persist Appointment** | Requirement 3     |


Recommended API-shaped flow (backend demo):

```text
[Client / Postman]
    │  POST /appointments  (or check + confirm)
    ▼
┌──────────────────┐
│ 1. Validate request │  vehicle, service type, dealership, desired start
└─────────┬────────┘
          ▼
┌──────────────────┐
│ 2. Resolve duration │  from service type (and rules)
└─────────┬────────┘
          ▼
┌──────────────────┐
│ 3. Find candidates │  bays eligible + techs qualified at that dealership
└─────────┬────────┘
          ▼
┌──────────────────┐
│ 4. Availability    │  none of selected bay/tech overlap [start, end)
│    + pick pair     │
└─────────┬────────┘
          ▼
┌──────────────────┐
│ 5. Persist under   │  transaction / lock → Appointment CONFIRMED
│    concurrency ctl │  else 409 Conflict
└─────────┬────────┘
          ▼
   Return appointment DTO (customer, vehicle, tech, bay, interval, status)
```

**Correction to your mental model:** “Return step” is not only an HTTP response. It is **commit + durable association**. The HTTP body is the delivery of that commit.

---

## 4. Step 1 — Booking / Intake: concerns answered + decisions

### 4.1 What is a “vehicle”?

**Answer:** In dealership ops, a vehicle is usually identified by:

- **VIN** (17-char Vehicle Identification Number) — strongest unique ID
- Plus denormalized fields for display: year, make, model, plate, mileage (optional)

For Scenario A, “specific vehicle” means the request must point to a vehicle record (or VIN that you resolve/create), and the Appointment must store that association.

**Common approaches for this challenge:**


| Approach                                     | Pros                           | Cons                             |
| -------------------------------------------- | ------------------------------ | -------------------------------- |
| Pre-seed vehicles; client passes `vehicleId` | Simple, stable FKs, easy tests | Less “VIN search” realism        |
| Client passes VIN; upsert vehicle            | Feels real                     | Need VIN validation rules        |
| Client passes full vehicle payload each time | Flexible                       | Duplication / inconsistency risk |


**Sample / mock data sources (suitable for challenge):**


| Source                                                       | Use for                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| **Your own seed JSON/SQL** (recommended)                     | Full control; deterministic tests                                               |
| Realistic *fake* VINs following format (not random 17 chars) | Believable demos — do **not** scrape private customer data                      |
| NHTSA vPIC API (optional later)                              | Decode year/make/model from VIN — **out of scope unless you want extra credit** |
| Public catalogues of makes/models                            | Seed makes/models lists                                                         |


**Should we mock data?**  
**Yes.** For a coding challenge you should **own seed data** in-repo (dealerships, bays, techs, skills, service types, customers, vehicles, sample appointments). Live third-party APIs for core booking are unnecessary and make demos flaky.

#### Decision — Vehicle model

- **Options:** (A) `vehicleId` only · (B) VIN resolve/upsert · (C) hybrid  
- **Suggestion:** **(A) or (B)** with seed data; prefer **(A)** for 2-day speed.  
- **My decision and assumptions to document:** 
  ```markdown
  Using VIN for believable demos, the rules of VIN validation should follow realworld rules if we can, however they may lead to accidentally using real-users information, so let make an assumptions about the validation rules (make-up the rule for VIN)
  ```
- **Assumptions to document:** `_ _______________________________ _`

---

### 4.2 What is a “service type”?

**Answer:** A catalogued work package the shop sells/schedules, e.g.:


| Code            | Name                      | Typical planned duration | Typical skill             |
| --------------- | ------------------------- | ------------------------ | ------------------------- |
| `OIL_CHANGE`    | Oil & filter change       | 30–60 min                | LUBE / GENERAL            |
| `BRAKE_INSPECT` | Brake inspection          | 45–60 min                | BRAKES                    |
| `TIRE_ROTATION` | Tire rotation             | 30–45 min                | GENERAL                   |
| `MULTI_POINT`   | Multi-point inspection    | 60 min                   | GENERAL                   |
| `DIAGNOSTIC`    | Diagnostic / check engine | 60–90 min                | DIAGNOSTIC                |
| `ALIGNMENT`     | Wheel alignment           | 60–90 min                | ALIGNMENT (+ special bay) |


In real DMS systems these often map to **OP codes** / labor operations. Duration usually comes from a **labor time guide**, then advisors adjust.

**For this challenge:** treat ServiceType as a first-class table/config with at least: `id/code`, `name`, `durationMinutes`, `requiredSkill(s)`, optional `requiredBayType`.

#### Decision — Service type source of truth

- **Options:** (A) DB table seeded · (B) in-code enum/config · (C) external catalog  
- **Suggestion:** **(A) DB seed** — queryable, testable, demoable.  
- **My decision:** `A,and servicetype should have requiredbaytype` 
- **Which types / durations will you support?** `Pick 3 most significants types to be service type`

---

### 4.3 Dealership + desired time

**Missing pieces you should decide (vital SK / gaps):**

1. **Operating hours** — can someone book Sunday 3am?
2. **Time zone** — store UTC? dealership local?
3. **Slot granularity** — any timestamp vs 15/30-min slots?
4. **Past times** — reject booking in the past?
5. **Lead time** — minimum hours ahead?

#### Decision — Time rules

- **Suggestion:** one dealership local timezone; business hours Mon–Fri 08:00–17:00; reject past starts; accept exact start timestamps but validate against hours; duration from service type.  
- **My decision:** `Accept your suggestion`

---

### 4.4 Who is the “customer”?

Requirement 3 requires associating a **customer**. You did not list this — **vital gap**.

#### Decision — Customer on booking request

- **Options:** (A) `customerId` required · (B) embedded customer payload · (C) derive from vehicle ownership  
- **Suggestion:** **(A)** with seeded customers; Appointment FK to Customer + Vehicle.  
- **My decision:** `Accept your suggestion`

---

## 5. Step 2 — Real-time checking: concerns answered + decisions

### 5.1 What is a Service Bay?

**Answer:** A **ServiceBay** is a physical work stall in the dealership shop where a vehicle sits while work is performed. It is **not** a third-party SaaS by default — in your system it is a **resource entity you own** (table row), belonging to a dealership.

Attributes worth modeling (minimal → richer):


| Field                                 | Why                         |
| ------------------------------------- | --------------------------- |
| `id`, `dealershipId`, `name/code`     | Identity                    |
| `bayType` (GENERAL, ALIGNMENT, EV, …) | Some jobs need special bays |
| `isActive`                            | Soft-disable a bay          |


**Is bay availability third-party or DB?**  
For this challenge: **your database**. Availability = no overlapping appointments (and optionally no out-of-service windows) for that bay in `[start, end)`.

#### Decision — Bay model complexity

- **Options:** (A) all bays interchangeable · (B) bay types + service-type requirements  
- **Suggestion:** **(A)** for speed, or light **(B)** if you want extra design points (e.g. ALIGNMENT needs ALIGNMENT bay).  
- **My decision:** `B for extra credits`

---

### 5.2 How to define a technician as “qualified”?

**Answer:** In real shops: ASE certifications, OEM training, skill tags, skill level. Advisors mentally route “brakes → brake tech.”

**Challenge-friendly definition (recommended):**

```text
Technician is qualified for ServiceType S
  iff requiredSkill(S) ∈ technician.skills
  (and technician.dealershipId matches, and technician.isActive)
```

Example:

- Tech Anna skills: `{GENERAL, LUBE}`
- Tech Ben skills: `{BRAKES, GENERAL}`
- Service `BRAKE_INSPECT` requires `BRAKES` → only Ben

You do **not** need a third-party qualification API.

#### Decision — Qualification model

- **Options:** (A) single required skill per service type · (B) multiple skills · (C) skill + level · (D) ignore skills (any tech) — weak for Scenario A  
- **Suggestion:** **(A)** many-to-many `technician_skills` + `service_types.required_skill`.  
- **My decision:** `Accept your suggestion`

---

### 5.3 How to define “availability” for bay and tech?

**Answer:** For interval `[start, end)` where `end = start + duration(serviceType)`:

A resource is **available** if it has **no overlapping appointments** in CONFIRMED (and optionally HELD) status.

Overlap rule (standard):

```text
existing.start < requested.end  AND  existing.end > requested.start
```

Use **half-open intervals** `[start, end)` so back-to-back appointments (10:00–11:00 and 11:00–12:00) do **not** conflict.

Also typically require:

- Resource belongs to the same dealership
- Resource active
- Tech qualified; bay eligible
- Requested interval inside operating hours (your rule)

#### Decision — Availability definition

- **Suggestion:** half-open intervals; only `CONFIRMED` blocks capacity (unless you add holds).  
- **My decision:** `Accept your suggestion`

---

### 5.4 What if bay check OR tech check fails?

**Answer:** Treat availability as **AND**, not OR:

```text
confirm only if ∃ bay ∈ eligibleBays AND ∃ tech ∈ qualifiedTechs
such that both free for full duration
(and preferably assign one concrete pair)
```

If none:

- Return **409 Conflict** or **422** with a clear machine-readable reason, e.g.:
  - `NO_QUALIFIED_TECH`
  - `NO_BAY_AVAILABLE`
  - `NO_BAY_TECH_COMBINATION`
  - `OUTSIDE_OPERATING_HOURS`
  - `VEHICLE_OR_CUSTOMER_NOT_FOUND`

Do **not** partially reserve one resource without the other.

#### Decision — Failure API behavior

- **Suggestion:** single transactional attempt; on failure no side effects; structured error code + message. Optional: `GET /availability` to preview before confirm.  
- **My decision:** `Accept your suggestion`

---

### 5.5 What if many requests hit the same bay/tech at once? (concurrency)

**This is the main backend “impressive” concern.** Classic TOCTOU:

```text
Request A checks free → Request B checks free → both write → double booking
```

**Approaches (pick one and document):**


| Strategy                                | How                                                                                | Fit for 2 days                     |
| --------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| **DB transaction + conflict detection** | `SELECT … FOR UPDATE` on candidate resources or appointment ranges; insert; commit | Strong & honest                    |
| **Exclusion / uniqueness constraints**  | PostgreSQL `tstzrange` + `EXCLUDE USING gist` per bay/tech                         | Very impressive if you know PG     |
| **Application lock**                    | Redis lock per dealership/slot                                                     | Extra infra; usually overkill here |
| **Check then insert without lock**      | Fragile                                                                            | Avoid for demo                     |


Minimum bar that still looks strong: **one DB transaction** that (1) picks bay+tech, (2) re-checks overlaps inside the txn, (3) inserts appointment, (4) relies on constraints or row locks so a concurrent txn fails cleanly → API returns 409.

#### Decision — Concurrency strategy

- **Suggestion:** PostgreSQL + transactional recheck; add unique/EXCLUDE if time allows. SQLite/H2 only if you accept weaker concurrency demo and document it.  
- **My decision:** `Using DB Transaction + Conflict detection with postgre sql, the flow must be reliable through every layer, and must describe an explicit flow from be to db to inform the strong concurrency handle here (in system design.md)`

---

### 5.6 What if a check “fails with timeout”?

**Clarification:** In **your** design, bay/tech are **local DB resources**, not remote third parties — so classic HTTP timeouts on bay/tech don’t apply unless you invent external calendars.

Interpretations:


| Interpretation                           | What to do                                                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| DB slow / request timeout                | Standard API timeout, retries at gateway, fail the request, no partial write                                          |
| You mocked bay/tech as external services | Then Circuit breaker / parallel calls / partial failure policy — **usually out of scope** for A (more Scenario D-ish) |
| Long lock wait under contention          | Bound lock wait; return 409/503 “capacity busy, retry”                                                                |


**Recommendation:** keep bay/tech **in-process DB**. Mention timeouts only as HTTP client / server timeouts and transactional fail-fast — don’t invent distributed bay microservices for this challenge.

#### Decision — Are bay/tech internal or external?

- **Suggestion:** **Internal tables**.  
- **My decision:** `Accept your suggestion`

---

### 5.7 Allocation policy when multiple bay+tech pairs are free (you didn’t mention — vital)

If 3 bays and 2 techs are free, **which pair do you pick?**


| Policy             | Behavior                                  |
| ------------------ | ----------------------------------------- |
| First-fit          | Lowest id / arbitrary deterministic order |
| Load balance       | Least appointments that day               |
| Skill preference   | Prefer higher skill match                 |
| Minimize idle gaps | Harder; skip for challenge                |


#### Decision — Allocation policy

- **Suggestion:** **deterministic first-fit** (ordered by id) for predictable tests; mention load-balancing as future work.  
- **My decision:** `Accept your suggestion`

---

## 6. Step 3 — Confirm / Return: concerns you hadn’t listed yet

You were right that this looks “simpler,” but these are the design points interviewers often probe:

### 6.1 Appointment record shape (required by brief)

Minimum associations:

- Customer
- Vehicle
- Technician
- ServiceBay
- (+ Dealership, ServiceType, start/end, status, createdAt)

### 6.2 Status lifecycle

Suggested minimal:

```text
CONFIRMED  →  (optional later: CHECKED_IN → IN_PROGRESS → COMPLETED)
           ↘ CANCELLED
```

For 2 days: create as **CONFIRMED** only; cancellation optional.

### 6.3 Check vs Book API shape


| Pattern                                             | Pros                                                             | Cons                                             |
| --------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------ |
| **Single `POST /appointments`** (check+book atomic) | Matches “before confirming, check…” in one call; no orphan holds | Client can’t browse slots as easily              |
| `**GET /availability` + `POST /appointments**`      | Nice UX for a future UI                                          | Race between get and post — must recheck on post |
| **Hold then confirm**                               | Real systems do soft-holds                                       | More states; usually too heavy for 2 days        |


#### Decision — API pattern

- **Suggestion:** `**POST /appointments` atomic**; optional `GET /availability` for demos without holding.  
- **My decision:** `Accept your suggestion`

### 6.4 Idempotency

What if Postman retries the same create?

#### Decision — Idempotency

- **Options:** (A) none (document risk) · (B) `Idempotency-Key` header · (C) natural unique key (customer+vehicle+start)  
- **Suggestion:** **(C)** unique constraint + **(B)** if time allows.  
- **My decision:** `(C) + (B)`

### 6.5 Response contract

Return enough for Swagger demo:

- appointment id, status
- interval (start/end, timezone)
- customer, vehicle summary
- assigned technician + bay
- service type + duration
- dealership

On failure: stable error code + human message + optional next available hint (hint = extra credit).

#### Decision — Error / success payload conventions

- **My decision:** `Accept your suggestion`

---

## 7. Vital gaps / bottlenecks you did not mention (checklist)

Treat these as “acknowledge + include or explicitly out-of-scope.”


| #   | Topic                                    | Why it matters                                | 2-day recommendation                       |
| --- | ---------------------------------------- | --------------------------------------------- | ------------------------------------------ |
| 1   | **Customer association**                 | Explicitly required in req #3                 | Include                                    |
| 2   | **Duration derivation**                  | Availability is for “entire service duration” | From ServiceType field                     |
| 3   | **Operating hours / timezone**           | Otherwise absurd bookings                     | Simple rules + document                    |
| 4   | **Overlap definition**                   | Core correctness                              | Half-open intervals                        |
| 5   | **Allocation among candidates**          | Determinism for tests                         | First-fit                                  |
| 6   | **Concurrency / TOCTOU**                 | Double-booking under load                     | Transactional recheck                      |
| 7   | **Atomic check+book**                    | Partial success is a design smell             | One transaction                            |
| 8   | **Appointment status**                   | Future cancel/no-show                         | `CONFIRMED` (+ optional cancel)            |
| 9   | **Idempotent create**                    | Demo retries                                  | Unique constraint                          |
| 10  | **Validation errors vs capacity errors** | Clean API                                     | 400 vs 409                                 |
| 11  | **Parts / loaner / advisor**             | Real shops care                               | **Out of scope**                           |
| 12  | **Walk-in capacity buffer**              | Real capacity planning                        | **Out of scope**                           |
| 13  | **Reschedule / cancel flows**            | Nice but expands scope                        | Optional thin cancel                       |
| 14  | **Multi-dealership routing**             | Complexity explosion                          | Seed 1–2 dealerships; require dealershipId |
| 15  | **Observability**                        | Challenge asks for strategy                   | Structured logs + request id + key metrics |
| 16  | **AuthN/AuthZ**                          | Real systems need it                          | **Out of scope** or fake API key           |
| 17  | **Soft hold / provisional booking**      | Prevents race in UI flows                     | Skip unless you choose hold pattern        |


---

## 8. Complete picture — target solution (for System Design → Implementation)

### 8.1 Problem statement (for design doc)

Build a **backend Appointment Scheduler** that replaces capacity-blind manual booking. A booking request is accepted only when the system can assign a **ServiceBay** and a **qualified Technician** at the given dealership for the **full planned duration** of the service type, then persist a **Confirmed Appointment** linking customer, vehicle, tech, and bay.

### 8.2 Domain model (minimal ER sketch)

```text
Dealership 1──* ServiceBay
Dealership 1──* Technician
Technician *──* Skill
ServiceType ──> Skill (required)
Customer 1──* Vehicle
Dealership 1──* Appointment
Appointment ──> Customer, Vehicle, ServiceType, Technician, ServiceBay
Appointment fields: startAt, endAt, status, …
```

### 8.3 Core use cases to implement (acceptance mapping)

1. **Create appointment (atomic)** — validates input → resolves duration → finds eligible bay+qualified tech → concurrency-safe persist → returns confirmation.
2. **(Optional) Check availability** — same rules, no write.
3. **Get appointment by id** — proves persistence/associations.
4. **(Optional) List appointments by dealership/day** — great for Swagger walkthrough.

### 8.4 Non-goals (recommended explicit out-of-scope)

- Real UI booking wizard  
- Parts inventory, payments, SMS, DMS sync  
- ASE certification providers / third-party bay systems  
- Optimization algorithms (OR-tools, genetic scheduling)  
- Full shop floor workflow after check-in

### 8.5 Demo story (video / Postman)

1. Seed: dealership with 2–3 bays, 2–3 techs with different skills, service types, customers/vehicles.
2. Book oil change at 10:00 → 201 Created with bay+tech.
3. Book overlapping job needing same sole qualified brake tech → 409.
4. Book non-overlapping back-to-back at 11:00 → success.
5. Fetch appointment → shows associations.
6. Mention concurrent test or explain transactional protection.

### 8.6 Complexity you can honestly claim

- Dual-resource constraint scheduling  
- Skill-based qualification  
- Interval conflict detection  
- Concurrency-safe confirmation  
- Persistent appointment aggregate

That is already **more domain-impressive than Scenario D**, while remaining implementable in ~2 days if decisions stay frozen.

---

## 9. Decision summary board (fill this — then start System Design)


| #   | Topic                                         | My final decision                                                                                                                                                                                             |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Vehicle identity (`vehicleId` / VIN / hybrid) | Using VIN for believable demos, the rules of VIN validation should follow realworld rules if we can, however they may lead to accidentally using real-users information, so let make an assumptions about the |
| 2   | Customer on create                            |                                                                                                                                                                                                               |
| 3   | Service types list + durations                |                                                                                                                                                                                                               |
| 4   | Qualification rule                            |                                                                                                                                                                                                               |
| 5   | Bay model (plain vs typed)                    |                                                                                                                                                                                                               |
| 6   | Operating hours + timezone                    |                                                                                                                                                                                                               |
| 7   | Availability interval rule                    |                                                                                                                                                                                                               |
| 8   | Allocation policy                             |                                                                                                                                                                                                               |
| 9   | API shape (atomic POST ± GET availability)    |                                                                                                                                                                                                               |
| 10  | Concurrency strategy                          |                                                                                                                                                                                                               |
| 11  | Failure codes / HTTP mapping                  |                                                                                                                                                                                                               |
| 12  | Appointment statuses                          |                                                                                                                                                                                                               |
| 13  | Idempotency                                   |                                                                                                                                                                                                               |
| 14  | Explicit out-of-scope list                    |                                                                                                                                                                                                               |
| 15  | DB / language stack (if already chosen)       |                                                                                                                                                                                                               |
| 16  | Seed data strategy                            |                                                                                                                                                                                                               |


---

## 10. Suggested answers if you want a “default locked scope” (optional starter pack)

Use only if you want a ready-made opinionated baseline:

1. Seeded `vehicleId` + `customerId` (no live VIN API).
2. 5 service types with fixed `durationMinutes` + one `requiredSkill`.
3. Bays: all GENERAL (no special equipment).
4. Hours: Mon–Fri 08:00–17:00 in dealership TZ (`Europe/London` or `UTC` — pick one).
5. Half-open overlap; first-fit bay/tech by ascending id.
6. Atomic `POST /appointments`; optional `GET /availability`.
7. PostgreSQL transaction + overlap recheck; unique protection where practical.
8. Status: `CONFIRMED` only (+ optional `CANCELLED`).
9. Out of scope: UI, parts, SMS, holds, auth, multi-step shop workflow.
10. All mock/seed data in-repo; no third-party dependency for booking core.

---

## 11. Sources informing this research (industry context)

- Dealership service scheduling treated as capacity (tech hours, bays, skills), not just a calendar: Digital Dealer / Affinitiv-style capacity planning discussions.  
- Double-booking from multi-channel entry without shared real-time checks.  
- Advisor phone flows: capture vehicle + offer specific times + confirm.  
- DMS schedulers assign customer/vehicle/OP codes/time; tech columns often used in shop calendars.  
- Labor time guides as the usual basis for planned duration.  
- Technician specialization / certifications influencing who can take which work.

These support **assumptions**; they are not Keyloop product requirements. Always prefer the three Core Requirements in the PDF when conflicting.