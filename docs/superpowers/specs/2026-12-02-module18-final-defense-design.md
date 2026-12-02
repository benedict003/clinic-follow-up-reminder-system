# Module 18 — Final integration review and technical defense

Design document · 2026-12-02
Clinic Follow-Up Reminder System · `benedict003/clinic-follow-up-reminder-system`

## 1. Intent and why

The course brief (PFEBSIT 002, Weeks 13–18) ends with Module 18: the learner
demonstrates the completed integration and defends the decisions behind it. Unlike
Modules 13–17, Module 18 adds no requirement to the product. It asks for a
demonstration, the evidence that the demonstration is repeatable, and the material a
panel needs to interrogate the work — evidence map, demonstration script and recovery
plan, architecture and security defense, viva preparation, contribution record,
reflection, and a bounded handover statement.

The user has completed Modules 13–17 and wants Module 18 built to the same standard and
in the same shape: a feature branch, conventional commits, three generated documents in
`Module18/`, supporting markdown and evidence under `docs/lab/module18/`, an annotated
`module18` tag and a GitHub release.

The three earlier code modules each shipped a runnable artifact that produced its own
evidence (Module 15's collection, Module 16's workload and rollback, Module 17's UAT
harness). Module 18 is a defense, so its runnable artifact is a **demonstration
harness**: one command that walks the defended path end to end on a database of its own
and writes a timestamped record. The defense then rests on something a panel can rerun,
not on prose.

## 2. Goals, non-goals, anti-goals

**Goals**

1. One command — `node --env-file=.env tests/m18-demo.js --label 01-defense` — runs the
   complete defended narrative against a private database, its own API process and its
   own stub gateway, and writes machine-readable plus human-readable evidence.
2. Every claim in the three documents traces to an artifact in the repository. The
   evidence map is the index that makes that checkable, and it names the gaps rather
   than hiding them.
3. The defense materials are usable in the room: a timed demonstration script with a
   recovery path for each dependency, an annotated architecture/security brief, and a
   viva sheet whose answers point at file and line rather than at memory.
4. The release is produced the way the previous five were: branch, commits, annotated
   tag, release notes that state results and limitations.
5. The module leaves the repository cleaner than it found it where that is safe: the
   stale web build is rebuilt so captures match source, and the stray Word owner files
   are removed.

**Non-goals**

- No mobile packaging; the brief explicitly does not require it.
- No claim that a stakeholder accepted the system. The office acceptance block stays
  unsigned, exactly as Module 17 left it.

> **Amended 2026-12-02 (see §8).** The user chose approaches A and C: automatic
> reminders and a student portal. That makes this module carry product change after all,
> so the earlier line "no new product feature" no longer holds. It is replaced by a
> tighter rule: exactly two capabilities, each with its own migration, tests and threat
> model, and nothing else.

**Anti-goals** — the work fails if any of these are true:

- The demo harness proves only that one run succeeded: it must show normal behavior,
  an authorization refusal, a dependency failure, and the recovery, in one record.
- A number in a document cannot be reproduced from the evidence file it cites.
- The harness disturbs the lab database, the running demo, or another module's ports.
- Anything reads as production authorization. Module 17's handover is conditional and
  Module 18 must not quietly upgrade it.

## 3. Constraints

- **Data:** fictional only. The harness creates `clinic_followup_m18` from the three
  schema files, seeds its own users and patients, and drops the database at the start of
  every run. It never reads `clinic_followup_lab`.
- **Isolation:** API on port **3418**, stub gateway on **4798**, partner receiver on
  **4444**, database `clinic_followup_m18`. Module 15 owns 3411/4799 and
  `clinic_followup_m15`; Module 17 owns 3417 and `clinic_followup_m17`; Module 14's
  receiver defaults to 4443. No collisions. The harness starts and stops all four
  processes itself.
- **Secrets:** none in source, evidence, documents or captures. Passwords come from
  `LAB_PASSWORD` with the documented lab default; the `.env` file stays ignored; keys
  stay under `backend/keys/`.
- **Loopback only:** the integration endpoint must remain a loopback address, as
  `config.js` already enforces.
- **Word compatibility:** the repository has been bitten before by docx files that Word
  refused to open. The generator must reuse the established OOXML writer from
  `docs/lab/module17/build-docs.js` (template: `Module17/Module17.docx`) and every
  produced file must pass an archive check and open in Word.
- **Environment:** Node 26, MySQL/MariaDB on 3306, Flutter 3.50.1. Captures need the
  release build served at `http://localhost:3400/app/`, because the build bakes that
  base URL — a fact already recorded in Module 17's README.

## 4. Approaches considered

| | Approach | What it trades |
|---|---|---|
| **A** | **Demonstration harness + documents** (chosen) | Reproducible evidence and nothing new to maintain in the product. The panel watches an API-level narrative and a browser session captured from the same build; there is no new UI surface to defend. |
| B | A, plus a "Final review" screen in the Flutter app showing readiness, module coverage and the evidence map | More impressive live, but it introduces product surface in the last module, which must then be built, tested, documented and defended like every other control. It also invites scope creep at the moment the work should be closing. |
| C | Documents only, assembled from Modules 13–17 | Fastest, but the Week 18 deliverable is a demonstration. With nothing new to run, every claim would rest on older harnesses and the portfolio would not show the integrated path in one record. |

**Chosen: A.** The module's own standard is that a successful demonstration without
preserved evidence is incomplete. A and C both produce documents; only A produces the
evidence. B was declined because it answers a question nobody asked — the app is already
the deliverable.

## 5. The design

### 5.1 The demonstration harness — `backend/tests/m18-demo.js`

Mirrors `tests/m17-uat.js` in structure (own database, own API process, own HTTP helper,
structured result object) and `tests/m15-collection.js` for the controllable stub
gateway (`ok` / `503` / `400` modes on 4798).

Four processes: the API (3418), the stub gateway (4798), the **partner receiver**
(`scripts/partner-receiver.js`, env `.env.receiver`, `SECURE_PARTNER_PORT=4444`), and
itself. The receiver is included deliberately: Module 17 recorded "the receiver was not
run during UAT" as a gap, and a sealed-disclosure act that never reaches a partner
proves half of what its title claims. The API is pointed at
`https://localhost:4444/receive` and the pinning material is unchanged.

Eleven acts, in the order a panel would meet them. Each act records: id, title, role,
expected result **written before the call**, observed result, pass, duration in ms, and
the supporting data (ids, status codes, counts, error codes).

| # | Act | Role | What it proves |
|---|---|---|---|
| 1 | Liveness, readiness, metrics | none | The service answers the three operational questions, and they are separate |
| 2 | Sign in, session, CSRF | doctor | Authentication works and a write without the CSRF token is refused |
| 3 | The board on arrival | doctor | Who is late and who is due today, without being told where to look |
| 4 | Create a follow-up | nurse | Validation at the boundary accepts a valid record and rejects a bad one |
| 5 | Queue a reminder | nurse | The job enters the queue with a bounded attempt budget |
| 6 | Gateway delivers | nurse | Poll to terminal `succeeded`; delivery time recorded |
| 7 | Record the contact | nurse | The audit event names who spoke to whom, with the outcome — and the record is not pushed backwards by it |
| 8 | Close the record | nurse then doctor | `403 FORBIDDEN_ROLE` for the nurse, `200` for the doctor — the role gate is server-side |
| 9 | Sealed disclosure | doctor | The partner **receives** it: outbox `delivered`, an inbox row and a receipt; the API holds no recipient key; the stored row carries no plaintext |
| 10a | **Bounded failure** | nurse | Stub gateway answers `503` (transient): the job retries to the configured budget, then stops at `needs_human` with **exactly one** doctor alert |
| 10b | **Permanent failure** | nurse | Stub gateway answers `400` (permanent): the job escalates on the **first** attempt — the classifier is deliberate, not a default |
| 11 | **Recovery** | doctor | With the stub back to `ok`, a retry with a reason succeeds; the timeline shows both halves; a regression pass of acts 1–3 still holds |

Act 10 and 11 carry the module's adverse-test weight: expected behavior is recorded
before execution, and the record keeps the failure rather than editing it out. `503` is
in the transient set and `400` is not (`classify()` in `service.js`), so 10a exercises
the retry budget and 10b exercises the escalation path — one act would have proved only
one of them.

#### Fixtures

Five records, because three of the acts would otherwise collide with the product's own
rules:

| Record | Prepared as | Used by | Why |
|---|---|---|---|
| R1 thread | due 3 days ago, `scheduled` | 4, 5, 6, 7, 11 | One coherent story: create, queue, deliver, log the call, regression |
| R2 close | due today, `scheduled` | 8 | Closing a delivered record would test the wrong thing |
| R3 disclosure | due today, `scheduled` | 9 | The sender refuses anything not `scheduled` (`FOLLOW_UP_NOT_DISCLOSABLE`) |
| R4 failure | due today, `scheduled` | 10a | Needs its own job and its own alert count |
| R5 permanent | due today, `scheduled` | 10b | A second alert must not be attributed to the wrong job |

A successful delivery already sets the follow-up to `reminded` (`commitOutcome`), so act
7 asserts the **audit event** and the fact that the status is unchanged, not a
transition that cannot happen. Act 4 must back-date: queueing refuses a record not yet
due.

**Output** — `docs/lab/module18/evidence/<label>/`:

- `demo.json` — the full structured record: label, timestamps, environment (Node version,
  platform, database, ports, build id), each act with expected/observed/pass/ms, summary
  counts, and the captured server log lines for the run.
- `transcript.txt` — the same run as a readable, timestamped transcript, one block per
  act, ending with the pass line and the two commands to reproduce it.

It prints, on success, a single line in the house style:
`11/11 acts · normal, refused, failed, recovered · evidence in docs/lab/module18/evidence/01-defense/`

### 5.2 The documents — `docs/lab/module18/build-docs.js`

Generates three files into `Module18/`, using `docs/lab/module17/build-docs.js`'s OOXML
writer and `Module17/Module17.docx` as the style template:

- **`Module18.docx`** — the report. Purpose and scope; the bounded solution synthesized
  across Modules 13–17; the course evidence map; the demonstration design (narrative,
  roles, timing, recovery); results table from `demo.json`; what this module changed;
  limitations and residual risk; conclusion. Target 8–10 pages, several tables, the
  architecture diagram and 3–4 captures.
- **`Module18-evidence.docx`** — the evidence portfolio. The full act-by-act record with
  expected vs observed, the control and the reason it exists; the evidence map with each
  claim pointing at its artifact; the seven captures with captions; the viva sheet; the
  contribution record; the reflection. Failures stay in, including the stale-build
  finding.
- **`Module 18-operational-manual.docx`** — running the demonstration (environment,
  order, timing), the recovery plan for each dependency (gateway down, database down,
  port taken, expired session, wrong origin), how to verify each handover claim, how to
  re-cut the evidence, and the release process (branch, commits, tag, release notes).

### 5.3 Supporting markdown — `docs/lab/module18/`

| File | Contents |
|---|---|
| `README.md` | What is here, the short version table, the one command, expected output |
| `EVIDENCE-MAP.md` | Requirement → control → artifact → how to reproduce, with a gaps section. Keyed to the brief's own structure: the eight Required Interface Capabilities, the five Module 18 checkpoints, and one row per module checkpoint from 13–17 |
| `DEMO-SCRIPT.md` | A timed, click-by-click runbook for the browser at `localhost:3400/app/` against `clinic_followup_m18`, with three terminal interludes (stub mode, harness run, log tail), cue lines, success criteria, per-act recovery, and the harness as the backup evidence path
| `RECOVERY-PLAN.md` | Dependency-by-dependency failure and the justified response |
| `DEFENSE.md` | The architecture and security defense brief: boundaries, data flow, trust assumptions, access control, protected exchange, failure handling, residual risk, each tied to its alternative |
| `VIVA.md` | 20–25 likely questions with answers that cite file and behavior, plus four "diagnose this failure" scenarios with a reasoning path |
| `CONTRIBUTION.md` | Individual contribution record: what was built, which artifacts prove it, what was learned, what could be modified independently |
| `REFLECTION.md` | Final reflection and the bounded handover statement — explicitly not a production authorization |

### 5.4 Captures — `docs/lab/module18/capture-screens.js`

Chrome over DevTools at exact widths, following `docs/lab/module17/capture-screens.js`.
Seven captures from the rebuilt release build against the Module 18 database:
board at 1280, nurse refusal, reminder delivered, sealed disclosure preview, the
`needs_human` failure state, the recovered record, and the board at 380.

This requires the stale build to be fixed first: `backend/public/app` was built at 22:19
on 25 November while `lib/` changed at 22:34, so four client commits — including the one
that turns a network exception into "Cannot reach the clinic server" — are missing from
what is served today. The module rebuilds it and records that it did.

### 5.5 Repository changes

- Root `README.md`: a Module 18 row in the module table, a "Module 18 at a glance" block,
  and the demo command alongside the other suites.
- `docs/lab/module14/submission/~$dule14_…html` (the one tracked Word owner file;
  the `Module14/` and `Module15/` owner files are already gone): removed as portfolio
  hygiene.
- No changes to `lib/`, `clinical.js`, `auth.js` or any product behavior.

### 5.6 Release

Branch `feature/m18-final-defense` off `main`; commits in the established style
(`test(m18): …`, `docs(m18): …`, `docs(m18): …`); annotated tag `module18`; GitHub
release **"Version: Module 18"** with results, the one command, the documents list, and
an explicit limitations paragraph — matching the shape of the Module 17 release.

Push uses the existing HTTPS remote with the Windows credential manager; there is no
`gh` CLI and no SSH key on this machine, so the push may prompt for GitHub credentials.

## 6. What is already decided

- Approach A, chosen by the user.
- The three document names and their folder, matching Modules 13–17.
- Branch, tag and release naming, matching the previous five.
- No new product feature.
- **Failure classes:** 10a uses a transient `503` to exhaust the budget; 10b uses a
  permanent `400` to prove first-attempt escalation. One mode would have proved only one.
- **Fixtures:** five records, so acts 5–9 do not collide with the queue, the sender and
  the contact rules.
- **Receiver included:** the partner receiver runs on 4444, closing the gap Module 17
  recorded rather than restating it.
- **Evidence map spine:** the brief's eight interface capabilities, its five module
  checkpoints and one row per module 13–17 — not the README summaries.
- **The live demonstration is browser-first**, as the brief requires: a person walks the
  app at `localhost:3400/app/` against `clinic_followup_m18`; the harness is both the
  timed record and the backup path if a dependency fails in the room.

## 7. What is left to the builder

- Exact wording, section order and page count of the three documents.
- Field-level shape of `demo.json` beyond the acts listed above.
- Which existing code paths the viva answers quote, and how much code to inline.
- The precise contents of the evidence map's gaps section, which depends on what the run
  actually exposes.
- Timing of the demonstration script (target 12–15 minutes total).
- Whether the captures use the seeded Module 18 data or a hand-prepared demonstration
  set.
- The learner's name in `CONTRIBUTION.md`, which defaults to the repository owner
  (`benedict003`) acting every role, as Module 17 did.

## 8. Addendum — automatic reminders (A) and the student portal (C)

Chosen by the user on 2026-12-02, after the first approval. This section is the design
for both; where it disagrees with §2 or §5, this section wins.

### 8.1 Why these two

The system today is a reminder *queue*: a nurse must press "Queue reminder" for each
follow-up, and `users.role` has no way to express a student. Neither matches the thing
the project claims to be. A clinic reminds because a date arrived, and the person being
followed up is the one with the most at stake in seeing the date. These two changes make
the product match its own description.

### 8.2 Data model

`backend/schema-18.sql` plus `backend/scripts/migrate-18.js` (idempotent, in the style of
`migrate-clinic.js`; the framework adds the constraint and index only when
`information_schema` says they are absent):

```sql
ALTER TABLE users MODIFY COLUMN role ENUM('nurse','doctor','student') NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS patient_id VARCHAR(50) NULL AFTER role;
-- fk_users_patient (ON DELETE SET NULL) and idx_users_patient, added by the script
```

- A student account is linked to exactly one `patients` row. Staff keep `NULL`.
- `seed.js` gains `student1` (patient `2026-00001`) and grows the roster to twenty
  students and employees with a spread of due dates, so the board is worth looking at on
  first open. Same `LAB_PASSWORD` for every account; no per-user secret.
- The harness schema loader reads `schema.sql`, `schema-14.sql`, `schema-clinic.sql`,
  `schema-18.sql` in that order.

### 8.3 Automatic reminders

In `backend/worker.js`, `tick()` gains one step before it claims a job:

```
sweep(): pick up to AUTO_QUEUE_BATCH (25) follow-ups where
         status = 'scheduled' AND due_date <= CURDATE() AND patient not archived
         AND no reminder_jobs row for the current (follow_up, version) key
       → enqueue({ followUpId }, { id: null, role: 'system' }) for each
       → log one line with the ids, and increment a counter
```

- Reuses `service.enqueue`, so validation, the due-date precondition, the idempotency key
  and the duplicate-insert race are already handled by tested code. A second sweep
  creates nothing, a `needs_human` job is not re-queued because its key exists, and a
  rescheduled follow-up gets a new key because the version changed.
- `AUTO_QUEUE` (default `true`) and `AUTO_QUEUE_BATCH` (default `25`) join `config.js`
  with the same numeric clamping as the other integration bounds.
- A sweep failure is logged and swallowed: a broken sweep must never stop delivery of the
  jobs already queued.
- `observability.js` gains `autoQueued` in `/api/metrics`, so "is the clinic reminding by
  itself" is answerable without reading logs.
- **Determinism:** the Module 15, 16 and 17 harnesses spawn their own API; each gets
  `AUTO_QUEUE: 'false'` in its child environment so their published numbers stay
  comparable. Module 18's harness runs with it on.

### 8.4 Student portal — API and authorization

New router `backend/portal.js`, mounted at `/api/portal` after `requireLogin` and
`csrfProtection`, in the same guarded-import style as `clinical` and `secure`.

| Operation | Role | Behaviour |
|---|---|---|
| `GET /api/portal/me` | student | The linked patient's id and name, and nothing else |
| `GET /api/portal/follow-ups` | student | Only rows where `patient_id` equals the session user's link; ordered by due date |

- The patient id is read from the session's user row, never from the query string or
  body. There is no parameter that could name another patient.
- An account with `patient_id IS NULL` answers `403 NO_PATIENT_LINK` — not an empty
  list, which would look like "you have no follow-ups" and hide a misconfiguration.
- Staff get `403 FORBIDDEN_ROLE` on portal routes; students get `403 FORBIDDEN_ROLE` on
  the staff routes they should not reach. Both directions are tested.
- Fields returned: `id`, `dueDate`, `reason`, `status`, `lastContactAt`. No staff notes,
  no event history, no other patients, no contact numbers.
- **Read-only.** A student cannot confirm, reschedule or close anything in this module.
  That keeps the write surface and the CSRF story exactly as Modules 15–17 tested them,
  and it is the honest boundary: a self-service confirmation would need its own abuse
  analysis, which is named as the next improvement rather than smuggled in.

### 8.5 Flutter changes

- `lib/api/portal_api.dart` — two reads through the existing `ClinicApi.request`.
- `lib/screens/portal_screen.dart` — one screen: the student's follow-ups with date,
  reason and state, plus loading, empty, error and session-expired states. Same widgets
  and theme as the staff screens; no new visual language.
- `home_shell.dart` chooses by role: a student gets a single "My follow-ups" page and a
  sign-out; staff keep the existing four tabs. A student never sees a staff tab, and the
  server would refuse it anyway.
- Responsive at 1280 and 380 like everything else; captured in the module.

### 8.6 What it does to earlier modules

| Artifact | Effect | Handling |
|---|---|---|
| `docs/openapi.yaml` | Two operations added (28 → 30) | Updated; Module 17's conformance check covers the addition |
| Module 15's 37-case collection | Unchanged, pinned `AUTO_QUEUE=false` | Left as the record of what was true then |
| Module 16's measurements | Unchanged, same pin | Same |
| Module 17's UAT record | Describes a system without a portal | **Not rewritten.** Module 18's documents state the delta |
| `README.md` | Role table, module row, auto-queue behaviour | Updated |

Earlier documents are records of a moment, not living documentation. Editing them to
match today's code would destroy the thing they are for.

### 8.7 Risks this creates, and how each is answered

1. **Scope expansion without instructor review.** The brief says an approved scenario must
   not grow unreviewed. Two capabilities were added on the owner's instruction at the end.
   The report declares this as a deviation, with the date and the reason, and states what
   an instructor would be entitled to reject. Hiding it would fail the module's own
   standard.
2. **Row-level authorization is now the highest-severity failure mode in the system.** A
   bug here shows one student another student's care. Answered by: identity from the
   session only, no id parameter, a cross-student test, a `403` (not an empty list) for an
   unlinked account, and a viva question that traces the path from cookie to `WHERE`
   clause.
3. **Auto-queue changes what Modules 13–17 measured.** Answered by pinning it off in
   their harnesses and saying so in the module, rather than letting the numbers drift.
4. **A portal makes "who may see this" a real question for fictional data.** The portal
   returns the minimum: their own four fields, no notes, no history, no other patients.
5. **Two capabilities invite a third.** The design says no: no student writes, no
   notifications to students, no attachments.

### 8.8 Revised Module 18 shape

- **Acts:** 12. Act 5 becomes "the reminder queues itself; asking again returns the same
  job" (`created: false`), and act 12 is the portal: `student1` sees only their own
  record, a second student sees nothing of it, `student1` is refused a staff endpoint,
  and a nurse is refused the portal.
- **Captures:** nine, adding the portal at 1280 and 380.
- **Documents:** the report gains a section on what changed at the end and why; the
  evidence portfolio gains the portal's authorization table; the manual gains how to
  create a student account, how to turn auto-queue off, and how to verify both.
- **Harness:** the m18 run is the only one with `AUTO_QUEUE=true`; it asserts the sweep
  happened on its own, with timing.

### 8.9 Added builder calls

- Batch of 25 per sweep, log only when the count is non-zero.
- `role` grows to a three-value enum rather than a separate table.
- Portal read-only; `NO_PATIENT_LINK` is a refusal, not an empty list.
