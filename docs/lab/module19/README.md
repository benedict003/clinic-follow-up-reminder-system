# Module 19 — Clinic operations

Clinic Follow-Up Reminder System · `backend/`, `lib/`
Branch `feature/clinic-ops`

A follow-up register is not a clinic service until it can book a slot, remind someone
before it, hear back, and put the exceptions in front of a person. This module adds that
layer without touching what Modules 13–18 proved: `follow_ups`, the reminder queue, the
sealed exchange and the student portal all keep working, and the module report in the app
checks them live.

## The four stages, and where each lives

| Stage | What happens | Code | Proved by |
| --- | --- | --- | --- |
| 1. Capture | A booking is validated and linked to the patient, the provider, the channel and the time; a patient can be registered at the desk by a nurse or a doctor, with a channel and an opt-out | `clinicops.createAppointment`, `clinical.js` POST /patients, `schema-19.sql` | S1, S2, S19 |
| 2. Plan and dispatch | Windows are planned relative to the event, eligibility and dedup applied, approved copy rendered, messages sent, receipts recorded | `planFor`, `enqueueFor`, `dispatchDue`, `advanceReceipts`, `channels/index.js` | S3–S9 |
| 3. Respond | A reply is parsed into an action and written back: confirm cancels the remaining nudges, cancel frees the slot and offers it to the waitlist | `parseReply`, `receiveInbound`, `applyReply`, `offerSlot` | S10–S13 |
| 4. Route | Bounces, unconfirmed appointments and clinical replies become tasks in front of a person | `taskFor`, `escalateUnconfirmed`, `tasks` screens | S12, S14, S15 |

## The rules that make it safe to run

- **Minimisation and eligibility are decided before a send**, once, in `enqueueFor`: an
  inactive appointment, an opted-out patient and a patient with no address on the chosen
  channel all produce nothing, and the reason is returned rather than swallowed.
- **Dedup is the database's job.** `dedup_key = sha256(appointment|template|window)` with a
  unique index, so planning twice, a retry or two requests racing cannot send twice.
- **Copy is merged, not hardcoded.** Five approved templates in `message_templates`, rendered
  from the booking. The greeting uses the whole stored name because the register does not
  store a given name and guessing produced "Hello One".
- **A clinical reply is never triaged by the system.** `symptom` and `question` create a
  nurse task carrying the patient's own words and the appointment context. Nothing is
  advised, dismissed or auto-answered.
- **A cancelled slot is offered, not silently freed.** The next waitlist entry for that
  provider is marked notified and a front-desk task names them.

## Endpoints

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET | `/api/ops/overview` | staff | the counters the console opens on |
| GET | `/api/ops/appointments?from&to&status&patient` | staff | the schedule |
| POST | `/api/ops/appointments` | staff | book and plan |
| GET | `/api/ops/appointments/:id` | staff | one appointment |
| POST | `/api/ops/appointments/:id/cancel` | staff | cancel, release the slot, offer it |
| POST | `/api/ops/appointments/:id/plan` | staff | re-plan the windows |
| GET | `/api/ops/messages?status` | staff | the outbox with receipts |
| GET | `/api/ops/replies` | staff | what patients sent back |
| GET | `/api/ops/tasks?status&role` | staff | the queue a person works |
| POST | `/api/ops/tasks/:id/resolve` | staff | close a task with a note |
| POST | `/api/ops/waitlist` | staff | add someone to the waitlist |
| POST | `/api/ops/inbound` | **the provider** | a reply; mounted above the staff gate |
| POST | `/api/ops/_tick` | staff, dev only | run one dispatch pass now |
| GET | `/api/system/modules` | staff | live verification of Modules 13–19 |

## Running it

```powershell
cd backend
node --env-file=.env scripts/migrate-19.js
$env:LAB_PASSWORD = "lab-password-2026"; npm run seed
npm start
# http://localhost:3400/app/ → Today
```

The dispatcher runs inside the worker tick. In the lab the tick is two seconds, so a
message planned for "now" goes out on the next pass and its receipt lands about 1.5 s
later. `AUTO_QUEUE=false` stops the clinic tick with the follow-up sweep, which is what the
test harnesses do to stay deterministic.

## Evidence

```powershell
cd backend
node --env-file=.env tests/m19-clinicops.js --label 01-ops
# expected: 21/21 cases · capture, dispatch, reply, route
```

The run owns `clinic_followup_m19` and port 3419 and writes
`docs/lab/module19/evidence/01-ops/clinicops.json`. The console's screens are in
`docs/lab/module19/screens/`, retaken by `capture-screens.js`.

## The register, and how the module check works

Patients are seeded (twenty, each with a number and a mailbox) and can be registered by hand
from **More → Patient register → Register**: id, name, category, preferred channel, mobile,
mailbox and opt-out. Both roles may do it, because a register a clerk cannot add to is a
register that goes stale. A patient with no address can still be registered and booked; the
booking sheet says that no reminder will be queued until an address is added.

**Modules & system check** is not a checklist. Each line is a probe that runs when the screen
loads and reports what it observed — an `information_schema` query, a live HTTP call to this
server (an anonymous request must answer 401, an unknown route must answer the one error
shape, the public webhook must answer 400 while the console answers 401), a process property
(SIGTERM listeners, worker state), or a file on disk. Every check carries the probe that
produced it, so a reviewer can repeat any line by hand. The single non-probe check is the
unsigned office acceptance, and it is marked *declared* rather than passed.

## The patient portal

A student signs in and gets their own page, not a staff screen with a filter: the next
visit with **I will be there** / **Cannot make it**, what is being followed up, and the
conversation with the clinic.

- **Confirm** writes the status back and cancels the nudges that have not gone out.
- **Cancel** cancels the appointment, releases the slot and offers it to the waitlist — the
  same path an SMS reply takes.
- **Messaging is stored.** A message typed in the portal goes into `inbound_messages` with
  `channel = 'portal'`, alongside the SMS replies, and raises a `staff_tasks` row for the
  front desk (or `clinical_handoff` for the nurse when it reads like a symptom). One inbox,
  one queue.
- Everything is scoped by the session: another student asking for the same appointment gets
  `404`, and their timeline never contains the first student's words.

## Permission before the check runs

The system check reads table names, file names, process state and calls this server, so it
asks first. Nothing under `/api/system` runs until a named person allows it, and the
allowance expires after ten minutes:

- **In the console.** Opening Modules & system check shows the prompt: what the probes read,
  what they never read, how long it lasts, and how to withdraw it. Allow answers `201` and the
  screen loads; without it the API answers `403 CONSENT_REQUIRED` and runs nothing.
- **From Windows.** `powershell -ExecutionPolicy Bypass -File docs\tools\approve-system-check.ps1`
  shows a real Windows dialog on the machine hosting the server — a web page cannot raise one
  — then writes `backend\.system-consent.json`, which the API accepts for the same ten minutes.
  `-Revoke` withdraws it.

What this is: a real gate on the API, so nobody runs the check by accident. What it is not: a
boundary against a local administrator, who can edit the file. The probes are read-only, and
the claim is "nobody runs it by accident", not "nobody can".

## Proving the check is real

A panel is entitled to ask whether these are real probes. `docs/tools/prove-system-check.js` answers it in about two minutes and leaves a dated record:

```
node --env-file=backend/.env docs/tools/prove-system-check.js
```

It counts literal verdicts in `backend/system.js` (there are none), runs Module 17 so the
`readdir docs/lab` listing appears, then renames `backend/tests/m15-collection.js`, runs
Module 15, shows the check go red, restores the file and shows it go green. The transcript
lands in `docs/lab/module19/evidence/proof/proof-<timestamp>.md`.

## Channels are simulated, and say so

`backend/channels/index.js` is the only place that knows how a message leaves. Today it is
a stand-in that returns a provider id and a deterministic receipt — one message in twelve
bounces, chosen by hash so a test can pick a patient and know the answer. A real
deployment swaps that one file for Twilio, a messaging provider or SMTP; nothing else in
the system changes. There is no credential anywhere in this module, and no message leaves
the machine.

## What this module does not do

It does not talk to an EHR. It does not verify provider webhook signatures — the inbound
route is loopback-only and is the first thing to put behind a shared secret before any real
deployment. It does not offer a patient a self-service reschedule link, and it does not
make the follow-up register and the appointment schedule one object; they are linked by
`appointments.follow_up_id` only when a follow-up created the booking.
