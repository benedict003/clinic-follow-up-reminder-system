# Evidence index — Weeks 13 to 18

The deadline guide's test of a submission is simple: *the evidence index lists every
required artifact and its location*. This is that list. Every row names a requirement from
the guide, the artifact that answers it, and where a reviewer opens it.

**Repository:** https://github.com/benedict003/clinic-follow-up-reminder-system
**Submitted tag:** `module18` (commit `c11edf3`) — the sequence is tagged `module13` …
`module18`
**Releases:** one per module, https://github.com/benedict003/clinic-follow-up-reminder-system/releases
**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990 · individual submission

## Week 13 — Advanced Automation and Scripting · tag `module13`

| Required deliverable | Artifact | Location |
| --- | --- | --- |
| Automation workflow boundary and trigger decision | Report §3 and §6; ADR-001 at §4 | `Module13/Module13.docx` |
| Flutter Web screen-flow sketch and required UI states | Report §8; captures S1–S14 | `Module13/Module13.docx`, `docs/lab/module13/screens/` |
| Working bounded automation path with retry and recovery | `service.js`, `worker.js` | `backend/` |
| Structured logs: success, recovered transient, routed permanent | Gateway log and attempt records | `docs/lab/module13/evidence/` |
| Evidence index and contribution note | README, CONTRIBUTION | `docs/lab/module13/README.md`, `CONTRIBUTION.md` |

## Week 14 — Secure Data Exchange and Encryption · tag `module14`

| Required deliverable | Artifact | Location |
| --- | --- | --- |
| Data-flow and protection-requirements matrix | Report design sections; the field matrix | `Module14/Module14.docx`, `docs/lab/module14/README.md` |
| Flutter Web validation and protected API interaction | `secure_exchange_screen.dart`; captures 14-01…14-06 | `lib/screens/`, `docs/lab/module14/screens/` |
| Secure exchange implementation, approved libraries | `crypto/envelope.js`, `secure/sender.js` — Node `crypto` only | `backend/` |
| Key and secret-handling evidence, values redacted | keyinfo, partner certificate, env, scans | `docs/lab/module14/evidence/` |
| Tamper / invalid-key / expired-token adverse record | Test records, cases T1–T4 | `docs/lab/module14/evidence/secure-tests.json` |
| Residual-risk statement and contribution note | README §Residual risk; CONTRIBUTION | `docs/lab/module14/` |

## Week 15 — Integration Testing and Security Hardening · tag `module15`

| Required deliverable | Artifact | Location |
| --- | --- | --- |
| Requirements-to-test traceability matrix | `TRACEABILITY.md` | `docs/lab/module15/` |
| API and Flutter Web test collection | `tests/m15-collection.js` (37 cases), `test/screen_layout_test.dart` | `backend/tests/`, `test/` |
| Normal, invalid, boundary, unauthorized, forbidden, dependency-failure, recovery results | Baseline and hardened runs | `docs/lab/module15/evidence/01-baseline/`, `02-hardened/` |
| At least three justified hardening improvements | `HARDENING.md` | `docs/lab/module15/` |
| Regression evidence and defect record | `DEFECTS.md` (11 defects), rerun evidence | `docs/lab/module15/` |
| Hardening summary and contribution note | `README.md`, `CONTRIBUTION.md` | `docs/lab/module15/` |

## Week 16 — Performance, Reliability and Deployment Evaluation · tag `module16`

| Required deliverable | Artifact | Location |
| --- | --- | --- |
| Ordinary and peak workload models | `WORKLOAD.md` | `docs/lab/module16/` |
| Response time, throughput, error, resource use | `RESULTS.md`; `performance.json` | `docs/lab/module16/evidence/03-capacity/` |
| Flutter Web loading, error and responsive observations | `04-no-compression/`, `06-deployment/browser-transfer.json` | `docs/lab/module16/evidence/` |
| Environment and configuration comparison | `DEPLOYMENT.md`, `RESULTS.md` | `docs/lab/module16/` |
| Monitoring and health-check evidence | `MONITORING.md`; readiness and liveness runs | `docs/lab/module16/` |
| Rollback or recovery plan, conditional readiness | `ROLLBACK.md`; `rollback.json` | `docs/lab/module16/`, `evidence/05-rollback/` |

## Week 17 — Final Integration UAT and Evaluation · tag `module17`

| Required deliverable | Artifact | Location |
| --- | --- | --- |
| UAT plan, roles, scenarios, acceptance criteria | `UAT-PLAN.md` | `docs/lab/module17/` |
| Usable and responsive Flutter Web workflow | Nine captures at 1280 and 380 | `docs/lab/module17/screens/` |
| UAT observations, findings, decisions, retest | `UAT-RESULTS.md` (7/8 then 8/8) | `docs/lab/module17/`, `evidence/01-uat/`, `02-uat-retest/` |
| Final architecture comparison and recommendation | `EVALUATION.md` | `docs/lab/module17/` |
| OpenAPI documentation and repository README | `openapi.yaml` (30 operations), `README.md` | `docs/`, repository root |
| Known limitations, maintenance plan, portfolio | `HANDOVER.md`; this index | `docs/lab/module17/`, `docs/` |

## Week 18 — Final Integration Review and Technical Defense · tag `module18`

| Required deliverable | Artifact | Location |
| --- | --- | --- |
| Final Flutter Web solution and backend build | `lib/`, `backend/`, release build in `backend/public/app/` | repository |
| Demonstration script, controlled data, fallback evidence | `DEMO-SCRIPT.md`; `demo.json` + `transcript.txt` | `docs/lab/module18/`, `evidence/01-defense/` |
| Final architecture and evidence map | `DEFENSE.md`, `EVIDENCE-MAP.md` | `docs/lab/module18/` |
| Consolidated testing, security, automation, deployment, UAT evidence | This index; `Module18-evidence.docx` | `docs/`, `Module18/` |
| Individual contribution record and reflection | `CONTRIBUTION.md`, `REFLECTION.md` | `docs/lab/module18/` |
| Presentation, defense and viva materials | `VIVA.md`, `DEFENSE.md`, `DEMO-SCRIPT.md` | `docs/lab/module18/` |

## The three documents per module

| Module | Report | Evidence portfolio | Operational manual |
| --- | --- | --- | --- |
| 13 | `Module13/Module13.docx` | `Module13/module13-evidence.docx` | `Module13/module13-operational-manual.docx` |
| 14 | `Module14/Module14.docx` | `Module14/Module14-evidence.docx` | `Module14/Module 14-operational-manual.docx` |
| 15 | `Module15/Module15.docx` | `Module15/Module15-evidence.docx` | `Module15/Module 15-operational-manual.docx` |
| 16 | `Module16/Module16.docx` | `Module16/Module16-evidence.docx` | `Module16/Module 16-operational-manual.docx` |
| 17 | `Module17/Module17.docx` | `Module17/Module17-evidence.docx` | `Module17/Module 17-operational-manual.docx` |
| 18 | `Module18/Module18.docx` | `Module18/Module18-evidence.docx` | `Module18/Module 18-operational-manual.docx` |

All eighteen open as valid OOXML archives. Four of them (13, 14 report, 14 evidence, 15)
were generated from a template and carried `[[MARKER]]` placeholders on submission; they
were filled on 2 December 2026 from values measured in this repository, using
`docs/tools/fill-docx-markers.js`, which is committed so every insertion can be inspected.

## Reproducing the evidence

| Suite | Command | Expected |
| --- | --- | --- |
| Integration collection (Module 15) | `cd backend && node --env-file=.env tests/m15-collection.js --label 10-m18` | 37/37 passed |
| Workload (Module 16) | `node --env-file=.env tests/m16-perf.js --phase full` | 5 journeys at 3 concurrency levels |
| Rollback (Module 16) | `node --env-file=.env tests/m16-rollback.js` | damage detected, data restored, 179 ms |
| UAT and contract (Module 17) | `node --env-file=.env tests/m17-uat.js --label 10-m18` | 8/8 accepted · 30/30 operations |
| Final demonstration (Module 18) | `node --env-file=.env tests/m18-demo.js --label 01-defense` | 13/13 acts |
| Flutter | `flutter test` | 22/22 |

## Environment the evidence was taken on

| | |
| --- | --- |
| Operating system | Windows 11 64-bit |
| Node | v26.13.1 (Modules 15–18); earlier modules record v22.x in their own reports |
| Flutter / Dart | 3.50.1 / 3.14.0 |
| Database | MariaDB via XAMPP, 127.0.0.1:3306 |
| Browser | Chrome, headless through DevTools for the captures |
| Widths | 1280×800 and 380×800 |

## Safety statement

- No live credential, private key or token is tracked. `backend/keys/` and `backend/tls/`
  are gitignored, and `docs/lab/module14/evidence/secret-scan-2026-12-02.txt` records the
  scan that names what it searched and what it found.
- Five Netscape cookie jars and nine login-body files were tracked in `backend/` from
  earlier sessions. They were removed on 2 December 2026; the scan records their names.
- `lab-password-2026` is a published default for fictional accounts on loopback. It
  appears in the README, the test harnesses and one report by design, and it grants access
  only to seeded data.
- All patient and staff records are fictional. No real personal data was used at any point.
