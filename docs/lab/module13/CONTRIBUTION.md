# Individual contribution note — Module 13

**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990
**Module:** 13 — Advanced Automation and Scripting
**Week:** 13 · 26–30 October 2026 · tag `module13`

## What I built

| Artifact | My part | Evidence |
| --- | --- | --- |
| `backend/service.js` | The bounded workflow: validation, idempotency key, attempt record, classification of transient versus permanent failure, escalation | `s4-attempts.json`, `s4-jobs.json` |
| `backend/worker.js` | The poll-and-claim loop, backoff with jitter, stuck-job reclaim, one attempt per claim | `mock-gateway-20261124-0957.log` |
| `lib/screens/reminders_screen.dart` | The screen that shows a job, its attempts and the retry control | screens S4–S9 |
| `docs/lab/module13/evidence/` | The run record I preserved rather than reconstructed | the six files in that folder |

## What I can explain without notes

- Why the idempotency key is `sha256(follow_up | id | version)` and what each of the three
  parts prevents.
- Why `503` retries and `400` does not, and what the clinic loses if the classifier is
  changed to "retry everything".
- Why the attempt row is written in the same transaction as the job transition: a job that
  moved without an attempt is a delivery nobody can audit.
- Why `needs_human` is a terminal state with an alert rather than a fifth retry.

## What I could not do alone

- Choosing the retry budget and the backoff ceiling — those are operational decisions a
  clinic owns, and I set them as documented defaults.
- Judging whether the alert wording is what a doctor needs at 8 a.m.

## Declared assistance

AI tooling was used for drafting and review, as the course's AI policy allows. Every
result in the report comes from a file in `evidence/` or from the docx capture set, and
the commands that produce them are in `module13-operational-manual.docx`.

## Group

Individual submission. No other member contributed, so there is no second contribution to
record.
