# Individual contribution note — Module 16

**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990
**Module:** 16 — Performance, Reliability and Deployment Evaluation
**Week:** 16 · 16–20 November 2026 · tag `module16`

## What I built

| Artifact | My part | Evidence |
| --- | --- | --- |
| `backend/observability.js` | Liveness, readiness and metrics as three separate questions, plus graceful shutdown | `evidence/06-deployment/` |
| `backend/delivery.js` | Compression and honest caching for the web build | `evidence/04-no-compression/` |
| `backend/tests/m16-perf.js` | Five read journeys at concurrency 1, 8 and 32, plus a 20-second soak | `evidence/03-capacity/performance.json` |
| `backend/tests/m16-rollback.js` | Backup, damage, restore, verify — on 400 follow-ups | `evidence/05-rollback/rollback.json` |
| `WORKLOAD.md`, `RESULTS.md`, `MONITORING.md`, `ROLLBACK.md`, `DEPLOYMENT.md` | The measurements, the monitoring map and the conditions | those files |

## What I can explain without notes

- Why readiness checks the database while liveness deliberately does not, and what happens
  to a deployment that conflates them.
- Why the first load fell from 8.7 MB to 2.65 MB on the wire, and what compression does
  *not* fix (the payload is still the payload).
- Why the saturation result is reported as a **failed criterion**: throughput rose only
  1.19x from 8 to 32 clients, and calling that "scaling" would be false.
- Why the rollback rehearsal destroys data on purpose before restoring it: a backup nobody
  has restored is a hope.
- Why the readiness probe is exempt from rate limiting — a 429 to a probe reads as an
  outage, which was measured before the fix.

## What I could not do alone

- Say what production capacity would be. This is one machine on loopback; every conclusion
  names its workload, environment and duration.
- Choose the deployment target. The module evaluates and recommends; it does not deploy.

## Declared assistance

AI tooling was used for drafting and review. Every figure is in `evidence/`, produced by
the two harnesses, and both are rerunnable from the commands in `RESULTS.md`.

## Group

Individual submission. No other member contributed.
