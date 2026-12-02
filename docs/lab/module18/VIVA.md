# Viva preparation

Answers that point at code and behaviour, not at memory. Read the file, then say what it
does and why it is there.

## The ten most likely questions

**1. Why does a student need a role at all?**
Because the person the follow-up is about is the only party who could not see it. Without
the role, "the clinic reminds you" is a claim about a phone call the patient cannot verify.
`backend/portal.js`, `users.patient_id`.

**2. Prove a student cannot see another student's record.**
There is no patient id in the request. `ownPatientId(req)` reads `req.session.user.patientId`,
which is set in `attachSession` from the `users` row joined to `sessions`. M18-12 signs in
two students and asserts the cross-check, including `403 NO_PATIENT_LINK` for an unlinked
account.

**3. What stops a student from calling the staff API?**
`requireStaff` in `auth.js`, mounted at `/api` after the portal and before the staff
routers. It exempts only `/api/session` and `/api/logout`, because a student must be able
to ask who they are and to leave. M18-12 asserts `403`.

**4. How do you know the reminder was queued by the system and not by the test?**
Act 5 polls the job list first and only then calls `POST /api/reminder-jobs`; the manual
call answers `200` with `deduplicated: true` and the same job id. The job existed before
anyone asked for it. `demo.json` M18-5, `waitedMs: 212`.

**5. Why 503 and 400 as two failure classes?**
`classify()` in `service.js`: 408/425/429/5xx are transient; everything else is permanent.
A transient failure is worth the retry budget; a permanent one is not, and retrying it four
times wastes the clinic's time and delays the human decision. M18-10a vs M18-10b.

**6. What happens if the same reminder is queued twice?**
The idempotency key is `sha256(follow_up|<id>|<version>)`. `enqueue` looks it up before
inserting, and treats a duplicate insert as success for the same job. The sweep and the
HTTP route therefore cannot produce two reminders for one version.

**7. What does the partner actually receive?**
`minimizedRecord()`: four fields — a reference, the due date, the status and the action.
The name, patient id, reason, creator and phone number are withheld by construction.
M18-9 asserts the returned record carries no plaintext identity, and the inbox row exists
on the partner side.

**8. Where is the recipient's private key?**
Not in the API. `/api/secure/keyinfo` reports `recipientDecrypt.present: false`; the key is
loaded only by `scripts/partner-receiver.js` from `.env.receiver`. That asymmetry is the
point of the module.

**9. A student says "I never got a reminder". Where do you look?**
`follow_ups` for the record's status (still `scheduled` means it was never delivered),
`reminder_jobs` for its job (absent means the sweep has not run or the record was not due;
`needs_human` means the gateway refused it), then `reminder_attempts` for the correlation
id and HTTP status, then the gateway log by that correlation id, then `reminder_alerts`
for who was told.

**10. Why is the portal read-only?**
Because a write would need its own abuse analysis — who may confirm, what happens when the
same link is opened twice, what a confirmation means clinically. It is named as the next
improvement rather than shipped as an assumption. `portal.js` header.

## Four "diagnose this" scenarios

**A. Every request answers 500 right after a schema change.**
The session join selects a column that does not exist in one of the databases: the
harnesses rebuild from a list of schema files, and a new file must be added to every list.
This exact failure happened in this module and the Module 15 collection caught it.

**B. Sign-in fails with "Cannot reach the clinic server".**
Either the API is not running, or the app is served from an origin the backend does not
accept. The build bakes `localhost:3400`; serving it elsewhere leaves it calling the old
origin. Check `/api/health` first, then the address in the browser, then the password.

**C. A job sits in `queued` and nothing happens.**
Read `next_run_at` (in the future means backoff is doing its job), then the worker log for
`attempt.start`. No `attempt.start` at all means the worker is not running — `/api/ready`
reports `worker.running`, which is why readiness checks it.

**D. A partner says it received two identical records.**
The outbox records one row per send attempt that reached the partner; the sender does not
retry automatically after a transport error for exactly this reason. Two rows means two
sends were requested. Look at `secure_outbox.message_id` — the same id twice is a bug; two
ids means somebody pressed send twice.

## The one answer to prepare carefully

**"What did you build yourself, and what can you change without help?"**
Answer with the artifact, not adjectives: `backend/portal.js` and its test, the sweep in
`worker.js`, the `m18-demo.js` harness, and the access-control regression that found the
student read. See `CONTRIBUTION.md`.
