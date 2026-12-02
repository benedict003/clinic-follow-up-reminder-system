# Defense brief — architecture and security

The answer to "why is it built this way", tied to the alternatives that were rejected and
to the evidence that supports the choice. Each section ends with what remains uncertain.

## 1. Boundaries

```
browser (Flutter Web, /app/)          staff roles: doctor · nurse
        │                             student role: read-only portal
        │  cookie session · CSRF on writes
        ▼
   Express API (127.0.0.1:3400)  ──── MySQL/MariaDB (127.0.0.1:3306)
        │      │      │
        │      │      └── /api/portal     identity from the session row only
        │      └───────── /api/secure     sealed envelopes, no recipient key held
        └──────────────── /api/clinical, /api/reminder-jobs
                                   │
                                   ▼
                       partner receiver (TLS, pinned cert, 4443/4444)
```

Everything is loopback. `config.js` refuses to start if `INTEGRATION_ENDPOINT` is not a
loopback address, which makes "point it at production by accident" a startup failure
rather than a silent disclosure.

**Rejected:** a single-page app hosted separately with CORS. It works — `DEV_CORS=true` is
still there for the dev server — but it moves the session cookie into a cross-origin
conversation, and the failure it produces ("Cannot reach the clinic server") is
indistinguishable from an outage. Same-origin removes the class.

## 2. Identity, authorization, and the mistake this module made

Three roles. A student is a user linked to exactly one patient row; staff are linked to
none. The portal's patient id is read from `req.session.user.patientId` — there is no
parameter in `/api/portal/*` that could name someone else, and a request body is never
consulted for identity.

The first run of a student session read `/api/clinical/worklist` and got `200`. Nothing was
"broken" in the earlier modules: with two roles, *signed in* and *works here* were the same
question, so no gate existed. Adding a third role split the question and the gate had to be
added — `requireStaff`, mounted above every staff route and below the portal.

**Residual risk:** the gate is a mount-order decision in `server.js`. A future router
mounted above it is open to students. The defence is M18-12, which fails loudly if that
happens, and the comment above the mount that says why.

## 3. The reminder path

A follow-up is queued when it is due and still `scheduled`; the sweep runs on the worker
tick, bounded to 25 per pass. It calls the same `enqueue` the HTTP route calls, so the
idempotency key (`sha256(follow_up|id|version)`) is the only thing preventing duplicates —
and it is enough: a second sweep creates nothing, a `needs_human` job keeps its key and is
not re-queued every two seconds, and a reschedule bumps the version and therefore earns a
new key, which is exactly when it should be sent again.

Failure is classified, not guessed. `503` is transient: retry to the budget, then
`needs_human` with one alert. `400` is permanent: one attempt, then a human. M18-10a and
M18-10b prove both, and the split exists because a single mode would have proven only one.

**Rejected:** a cron job outside the process. It adds an operational unit whose failure is
invisible to readiness — the API would report healthy while nothing was ever queued.

**Residual risk:** the sweep is per process. Two instances would each sweep; duplicates
are prevented, but the batch is not coordinated. At this scale, a non-issue; stated
because "it works on one process" is not the same claim.

## 4. The disclosure path

A record is minimised before it is sealed: `recordRef`, `dueDate`, `status`, `action`.
Name, patient id, reason, creator and phone number are withheld by construction, not by a
filter applied afterwards. The API holds the sender's signing key and the recipient's
public key; it does not hold the recipient's private key, and `/api/secure/keyinfo` proves
it (`recipientDecrypt.present === false`).

**Rejected:** encrypting with a shared secret from `.env`. It would have put the decryption
capability in the same process that renders the record, which is the property the design
exists to avoid.

**Residual risk:** the partner is a stand-in on loopback. TLS pinning is exercised; the
partner's own storage, retention and access control are out of scope and unproven.

## 5. Failure handling, honestly

| Failure | Behaviour | Where |
| --- | --- | --- |
| Gateway down | retry with jittered backoff, then `needs_human` + one alert | `worker.js`, `service.js` |
| Gateway rejects | one attempt, `needs_human` immediately | same |
| Database down | readiness `503`, liveness `200`, worker logs and retries | `observability.js`, `worker.js` |
| Student with no patient link | `403 NO_PATIENT_LINK`, not an empty list | `portal.js` |
| Stale CSRF token | `403 CSRF_INVALID` with a sentence that says reload | `auth.js` |
| Unknown route | `404` in the same error shape, with a request id | `security.js` |

## 6. Residual risk, and what would change the verdict

1. One person performed every role. A real nurse, doctor and student have not used this.
2. No penetration test; the controls are reasoned and tested, not attacked.
3. No concurrency measurement of the new portal or the sweep.
4. Data is fictional; retention, consent and records-management questions are untouched.
5. The scope grew after the brief's warning about unreviewed expansion. This is declared,
   not hidden — an instructor is entitled to treat it as out of scope.

The honest sentence for the panel: **this is a defensible teaching system with a real
security model and real tests, and it is not authorised for patient data.**
