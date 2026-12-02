# Module 18 — Final integration review and technical defense

Clinic Follow-Up Reminder System · `backend/`, `lib/`

This module closes the sequence. It adds the two things the product was missing — a
reminder that arrives because a date arrived, and a way for the person being followed up
to see their own record — and then demonstrates the whole thing in one repeatable record.

## What is here

| Path | What it contains |
| --- | --- |
| `backend/tests/m18-demo.js` | The demonstration: 13 recorded acts, its own database, API, gateway and partner receiver |
| `evidence/01-defense/demo.json` | The run as machine-readable evidence: expected vs observed for every act |
| `evidence/01-defense/transcript.txt` | The same run as a readable transcript |
| `screens/` | Nine captures at 1280 and 380, with `captures.json` |
| `capture-screens.js` | Retakes them over Chrome DevTools |
| `EVIDENCE-MAP.md` | Every claim, the control behind it, the artifact that proves it, and the gaps |
| `DEMO-SCRIPT.md` | The 12-minute runbook for the live defense, with a recovery line per act |
| `RECOVERY-PLAN.md` | What to do when a dependency is not there on the day |
| `DEFENSE.md` | The architecture and security brief: boundaries, trust, decisions, residual risk |
| `VIVA.md` | The questions a panel asks, answered from the code |
| `CONTRIBUTION.md` | What was built, and which artifact proves it |
| `REFLECTION.md` | What this is worth, and what it must not be taken to mean |
| `submission/` | The three documents, generated from this evidence |

## The short version

| | |
| --- | --- |
| Demonstration acts | **13 of 13** |
| Automatic queueing | a due record was queued in **212 ms** with no human action |
| Transient failure | 3 attempts, then `needs_human`, **one** alert |
| Permanent failure | escalates on the **first** attempt |
| Recovery | doctor retry → delivered, 4 attempts across two halves |
| Disclosure | sealed and **received by the partner**, receipt recorded |
| Row scoping | student sees their own record; the other student does not; staff refused |
| Regression | Module 15 **37/37**, Module 17 **8/8** and 30/30 operations, Flutter **22/22** |

## Run it

```powershell
cd backend
node --env-file=.env tests/m18-demo.js --label 01-defense
# expected: 13/13 acts · normal, refused, failed, recovered
```

It owns `clinic_followup_m18`, port 3418, gateway 4798 and receiver 4444, and drops the
database at the start, so a run is always from the same state. It never touches
`clinic_followup_lab`.

For the captures, point a 3400 instance at the database the run left behind — the build
bakes `localhost:3400`, and the interface is served from `/app/`:

```powershell
cd backend
$env:DB_NAME='clinic_followup_m18'; $env:AUTO_QUEUE='false'; node --env-file=.env server.js
node ..\docs\lab\module18\capture-screens.js
```

## What changed in the product

| Change | Where | Why |
| --- | --- | --- |
| A reminder queues itself when a follow-up is due | `worker.js`, `config.js` | A clinic reminds because a date arrived, not because someone pressed a button |
| `student` is a role, linked to one patient record | `schema-18.sql`, `auth.js` | The person the follow-up is about had no way in |
| `/api/portal` — two read-only endpoints | `portal.js` | Their own record, from the session, never from a parameter |
| Staff routes refuse the third role | `server.js` | Adding a role separated "signed in" from "works here". The first student session read the whole board |

Earlier modules' documents are left exactly as they were. They record what was true
when they were written; this module states the delta rather than rewriting history.

## What this module does not claim

The demonstration was run by the learner acting every role. No nurse or doctor from the
office attended, and the office acceptance block in Module 17 is still unsigned. The
student portal is read-only: a student cannot confirm, reschedule or close anything, so
"self-service" is a next step, not a delivered feature. Nothing here authorises use with
real patient data.
