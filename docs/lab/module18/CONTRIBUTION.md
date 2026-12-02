# Individual contribution record

**Learner:** benedict003 (repository owner)
**Module:** 18 — final integration review and technical defense
**Dates:** 2 December 2026

The work in Modules 13–17 was produced by the same learner acting each role. This module
continues that arrangement, and the limitation it creates is stated in
`REFLECTION.md` rather than papered over: no second person has used this system.

## What I built in this module

| Artifact | What it does | Evidence it is mine and works |
| --- | --- | --- |
| `backend/portal.js` | Read-only, identity-bound student view | M18-12; `screens/18-07`, `18-08` |
| `requireStaff` in `backend/auth.js` | Closes the staff area to the third role | M18-12 returns `200` before the gate and `403` after |
| `sweepDueFollowUps` in `backend/worker.js` | Queues due follow-ups without a human | M18-5: 212 ms, `deduplicated: true` on the second ask |
| `schema-18.sql`, `migrate-18.js` | Third role and the patient link | the migration run twice, second run reports `skip` |
| `tests/m18-demo.js` | The thirteen-act demonstration | `13/13`, `demo.json` |
| `lib/screens/portal_screen.dart`, `lib/api/portal_api.dart` | The student's one screen | layout test at 1280 and 380; captures |
| `docs/lab/module18/*` | The defense pack | this folder |

## What I changed in earlier work, and why

- Added `AUTO_QUEUE: 'false'` and `schema-18.sql` to the Module 15, 16 and 17 harnesses.
  The first keeps their published numbers comparable; the second is why 26 of 37 collection
  cases failed once, which is itself on the record.
- Added two portal operations to `docs/openapi.yaml` (28 → 30). Module 17's conformance
  check now covers them and still passes.
- Rebuilt and redeployed the web client: the served build was four commits behind source,
  had the wrong base path, and depended on a CDN this machine cannot reach.

## What I can explain and modify without help

- The session-to-row path in `attachSession` and why `patientId` travels in the session
  rather than in a parameter.
- The idempotency key and the three ways it can be spent: a sweep, a manual queue, a
  reschedule.
- The failure classifier and what breaks if `classification` is changed to "retry
  everything".
- How to re-cut the evidence: run the harness, then the capture script against the
  database the run leaves behind.

## What I would need help with

- The Flutter engine's canvas/semantics behaviour on a platform other than Chrome.
- MySQL replica and backup operations at any scale beyond one machine.
- A real partner integration: contact, certificate exchange, and their retention rules.

## Declared assistance

AI tooling was used for drafting and review, as the course's AI policy allows. Every
number, status code and timing in the documents comes from `demo.json` or a suite output in
this repository and can be re-run by anyone with the commands in `README.md`.
