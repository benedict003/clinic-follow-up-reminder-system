# Final portfolio — the twelve sections

The deadline guide fixes the structure of the Week 18 portfolio: twelve numbered sections.
This document is the door to each one. Every row says what the section must contain, where
it is, and what state it is in — including the two places where the honest answer is
"partial".

**Submitted tag:** `module18` · commit `c11edf3` · frozen 2 December 2026
**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990 · individual submission

| # | Section | Where it is | State |
| --- | --- | --- | --- |
| 01 | Executive overview and bounded problem statement | this page; `Module18/Module18.docx` §1–2 | complete |
| 02 | Requirements, roles, workflow, acceptance criteria | `README.md` (roles), `docs/lab/module17/UAT-PLAN.md` (acceptance), `docs/lab/module18/EVIDENCE-MAP.md` (requirements) | complete |
| 03 | Final architecture, data flow, interfaces, decision records | `docs/lab/module18/DEFENSE.md`, `docs/openapi.yaml`, `Module13/Module13.docx` §4 (ADR-001), `Module14/Module14.docx` (design) | complete |
| 04 | Flutter Web source, responsive evidence, validation, state handling | `lib/`, `docs/lab/module18/screens/`, `docs/lab/module17/screens/`, `test/screen_layout_test.dart` | complete |
| 05 | Backend source, API documentation, example configuration, data model | `backend/`, `docs/openapi.yaml`, `backend/.env.example`, `backend/schema*.sql` | complete |
| 06 | Automation, security, encryption, protected configuration | `Module13/`, `Module14/`, `backend/security.js`, `docs/lab/module14/evidence/secret-scan-2026-12-02.txt` | complete |
| 07 | Functional, adverse, interoperability, reliability, security and regression testing | `tests/m15-collection.js` 37/37, `tests/m17-uat.js` 8/8, `tests/m18-demo.js` 13/13, `flutter test` 22/22 | complete |
| 08 | Performance, deployment, monitoring, rollback and recovery evaluation | `Module16/`, `docs/lab/module16/` (WORKLOAD, RESULTS, MONITORING, DEPLOYMENT, ROLLBACK) | complete |
| 09 | UAT plan, results, findings, dispositions and retest | `docs/lab/module17/` (UAT-PLAN, UAT-RESULTS), `evidence/01-uat/`, `02-uat-retest/` | complete, **office acceptance unsigned** |
| 10 | Known limitations, residual risks, maintenance plan and next work | `docs/lab/module17/HANDOVER.md`, `docs/lab/module18/EVIDENCE-MAP.md` §gaps, `REFLECTION.md` | complete |
| 11 | Demonstration script, fallback evidence and presentation | `docs/lab/module18/DEMO-SCRIPT.md`, `evidence/01-defense/demo.json` | complete |
| 12 | Individual contribution records, reflections and viva preparation | `docs/lab/module1*/CONTRIBUTION.md` (six), `docs/lab/module18/REFLECTION.md`, `VIVA.md` | complete |

## 01 — The bounded problem, in one paragraph

A university clinic schedules follow-ups and then loses track of them. The system keeps a
register of fictional patients, a daily board of who is late and who is due, a durable
reminder queue that retries and escalates instead of disappearing, a sealed disclosure path
to one partner, and — from Module 18 — a reminder that queues itself and a read-only portal
where a student sees their own record. It is one Express process, one Flutter Web client
and one database, all on loopback. It is not connected to any real clinic, provider or
patient.

## 02 — Roles and the workflow they own

| Role | Can do | Cannot |
| --- | --- | --- |
| `nurse` | read the board and records, record a contact attempt, reschedule, queue reminders | close a follow-up, retry a failed job, read the disclosure history |
| `doctor` | everything a nurse can do, plus close, retry with a reason, acknowledge alerts, send a disclosure | — |
| `student` | read their own follow-ups through the portal | reach any staff route, change anything |

The gate is on the server. The interface hides controls as well, but hiding a control is
not a control, and Module 18 found what happens when a new role arrives without one.

## 05 — Data model

Ten tables: seven from Module 13 (`users`, `sessions`, `patients`, `follow_ups`,
`reminder_jobs`, `reminder_attempts`, `reminder_alerts`), two from Module 14
(`secure_outbox`, `secure_inbox`) and one from Module 15 (`follow_up_events`). Module 18
adds `users.patient_id` and widens `users.role`. The files are `backend/schema.sql`,
`schema-14.sql`, `schema-clinic.sql`, `schema-18.sql`, applied in that order.

## 07 — The four suites, and what each one is for

| Suite | Question it answers | Result on the frozen build |
| --- | --- | --- |
| `m15-collection.js` | Does the API behave under normal, invalid, unauthorized and dependency-failure conditions? | 37/37 |
| `m16-perf.js` | How does it behave as concurrency rises, and how does the build travel? | 5 journeys, 3 levels; saturation reported as a failed criterion |
| `m17-uat.js` | Can someone walk the product as a stakeholder, and does the contract still describe it? | 8/8 · 30/30 operations |
| `m18-demo.js` | Does the whole path hold together, including a failure and its recovery? | 13/13 |

## 09 — The one thing this portfolio does not have

An office signature. The UAT participant was the learner acting each role. The acceptance
block is deliberately blank, and every document that mentions acceptance says so. Presenting
this as accepted by the university would be false.

## Freeze record

| | |
| --- | --- |
| Tag | `module18`, commit `c11edf3` |
| Build | `flutter build web --release --base-href=/app/ --no-web-resources-cdn` |
| Build date | 2 December 2026 |
| Evidence verified | 2 December 2026 — all suites rerun, all documents opened, markers filled |
| Correction rule | if an instructor authorises a change, the original artifact is kept, the corrected version is identified, the change described, and affected tests rerun |
