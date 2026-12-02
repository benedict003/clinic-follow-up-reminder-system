# Module 13 — Advanced Automation and Scripting

Clinic Follow-Up Reminder System · `backend/` and `lib/`
Week 13 · deadline 30 October 2026 · tag `module13` · commit under test `352582f`

A clinic staff member queues a follow-up reminder. A durable job validates the record,
calls a bounded notification service, records one auditable attempt, and either marks the
follow-up `reminded` or routes it to the doctor role for a human decision. Nothing else.

## What is here

| Path | What it contains |
| --- | --- |
| `Module13/Module13.docx` | The report: bounded workflow (§3), ADR-001 (§4), pattern comparison (§5), trigger contract (§6), data flow (§7), Flutter screen flow and UI states (§8), implementation inventory (§9), configuration evidence (§11.2) |
| `Module13/module13-evidence.docx` | Fourteen scenario captures with what each one proves |
| `Module13/module13-operational-manual.docx` | Install, database, run, and the failure drills |
| `docs/lab/module13/evidence/` | The machine-checkable record of the run |
| `docs/lab/module13/screens/` | Seventeen interface captures, including both widths |

## The week's required deliverables, and where each one is

| Required (deadline guide, Week 13) | Where it lives |
| --- | --- |
| Automation workflow boundary and trigger decision | `Module13.docx` §3 and §6; ADR-001 at §4 |
| Flutter Web screen-flow sketch and required UI states | `Module13.docx` §8; captures S1–S14 |
| Working bounded automation path with retry and recovery | `backend/service.js`, `backend/worker.js`; S4–S6 |
| Structured logs: success, recovered transient failure, routed permanent failure | `evidence/mock-gateway-20261124-0957.log`, `evidence/s4-attempts.json`, `evidence/s4-jobs.json` |
| Week 13 evidence index and individual contribution note | this file; `CONTRIBUTION.md` |

## Evidence, file by file

| File | What it shows |
| --- | --- |
| `follow-up-ids.json` | The eight seeded follow-ups and which scenario each one carries |
| `s4-jobs.json` | The job after the success path: one attempt, one correlation id |
| `s4-attempts.json` | The attempt row that makes the delivery auditable |
| `s4-gateway.json` | What the gateway received, including the idempotency key |
| `mock-gateway-20261124-0957.log` | The gateway side of every call the run made |
| `flutter-build.txt` | The web build the captures were taken from |

## The screens

`01-empty` (nothing queued), `02-client-validation`, `03-server-409` (a record that is not
due), `04-succeeded`, `05-timeline`, `06-recovered` (a transient failure that came back),
`needs-human` and `terminal-attempts` (the permanent failure), `08-forbidden` (a nurse
refused), `09-bounded` (the attempt budget), `10-network`, `11-timeout`, `13-obsolete`
(a re-queued record superseded by a reschedule), `14-version-key`, plus `1280x800` and
`narrow` for the responsive check.

## Running it

```powershell
cd backend
node scripts/mock-gateway.js          # terminal A
npm start                             # terminal B
cd ..
flutter build web --release --base-href=/app/ --no-web-resources-cdn
Copy-Item -Recurse -Force build\web\* backend\public\app\
# http://localhost:3400/app/
```

## What this module does not claim

One workflow, one trigger, one external call. No real notification provider, no
credentials, no multi-worker scaling, no production deployment. The notification service
is a loopback mock, so delivery is proven against a stand-in and not against a provider.
