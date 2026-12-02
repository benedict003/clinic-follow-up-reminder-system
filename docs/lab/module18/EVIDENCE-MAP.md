# Evidence map — Module 18

Every line names a requirement, the control that answers it, the artifact that proves it,
and how a reviewer reproduces it. A claim without an artifact does not belong in the
report, so the gaps section is part of the map rather than an apology at the end.

## The brief's eight interface capabilities

| # | Capability (PFEBSIT 002, Weeks 13–18) | Control | Artifact |
| --- | --- | --- | --- |
| 1 | Runs as Flutter Web, connects only to the approved API | Release build served from the same origin at `/app/`; API base `http://localhost:3400` | `screens/18-01`, `18-09`; build in `backend/public/app` |
| 2 | Clear navigation and the minimum screens for the workflow | Four staff tabs; one student page; role decides which | `screens/18-01`, `18-07` |
| 3 | Responsive at desktop, tablet, narrow | Same screens at 1280 and 380; layout tests at both | `screens/18-01` vs `18-09`; `18-07` vs `18-08`; `test/screen_layout_test.dart` |
| 4 | Validates before submission; server validation is authoritative | Client form rules + server rejection of a malformed date | `demo.json` M18-4; M18-2 (CSRF) |
| 5 | Loading, success, empty, validation, auth, authz, network, server states | Every screen has loading/error/empty views; `403` and `401` are distinct on the wire | `demo.json` M18-2, M18-8, M18-12; `screens/18-06` |
| 6 | No secret in the client | Only a session cookie and a CSRF token live in the browser; keys stay on the server | `demo.json` M18-9 (`recipientDecrypt.present = false`) |
| 7 | Keyboard, labels, contrast, focus order | Flutter semantics tree; every control has a label | `captures.json` — the capture script itself drives the app by accessible name |
| 8 | Demonstrate interface, API, outcome, one adverse case | The act record keeps request, status, timing and result | `evidence/01-defense/demo.json` |

## The five Module 18 checkpoints

| Checkpoint | Where it is answered |
| --- | --- |
| Course synthesis and evidence map | This file; `Module18.docx` §3 |
| Technical demonstration design | `DEMO-SCRIPT.md`; `RECOVERY-PLAN.md` |
| Architecture and security defense | `DEFENSE.md` |
| Independent technical viva | `VIVA.md` |
| Reflection, handover, next steps | `REFLECTION.md`; `CONTRIBUTION.md` |

## The six module checkpoints, and what proves them now

| Module | Its checkpoint | Still proven by | Re-run |
| --- | --- | --- | --- |
| 13 | Workflow boundary map and automation decision record | `docs/lab/module13/`; reminder queue behaviour in M18-5/6/10a/10b/11 | `tests/m15-collection.js` |
| 14 | Pattern comparison and trigger contract | Sealed disclosure M18-9, now with the partner actually running | `tests/m18-demo.js` |
| 15 | Integration collection, 37 cases | 37/37 after this module's changes | `node --env-file=.env tests/m15-collection.js --label 10-m18` |
| 16 | Measured workload, readiness, rollback | `docs/lab/module16/`; readiness in M18-1 (now reports the portal mount) | `tests/m16-perf.js` |
| 17 | UAT 8/8 and a 28-operation contract | 8/8 and **30/30** operations after the two portal endpoints were added | `tests/m17-uat.js` |
| 18 | Demonstration, defense, reflection | `demo.json`, `screens/`, this folder's documents | `tests/m18-demo.js` |

## Claims this module makes, and their artifacts

| Claim | Artifact | Reproduce |
| --- | --- | --- |
| The clinic queues a due reminder by itself | M18-5: job visible after 212 ms with no client call | `tests/m18-demo.js` |
| Asking again is safe | M18-5: manual POST returns the same job, `deduplicated: true` | same |
| Retries are bounded | M18-10a: 3 attempts, then `needs_human`, 1 alert | same |
| A permanent failure is not retried | M18-10b: 1 attempt | same |
| Recovery works and is recorded | M18-11: retry with reason, 4 attempts across two halves | same |
| A record can leave the clinic and arrive | M18-9: partner receipt, inbox row, no recipient key on the API | same, with `scripts/partner-receiver.js` |
| One student cannot read another's care | M18-12: student1 sees the record, student2 does not | same |
| The third role cannot reach staff areas | M18-12: `403 FORBIDDEN_ROLE` on `/api/clinical/worklist` | same |
| An unlinked account is refused, not given an empty list | M18-12: `403 NO_PATIENT_LINK` | same |

## Gaps — what is not proven

1. **No independent user.** Every act was performed by the learner. The office acceptance
   block in Module 17 remains unsigned, and nothing here changes that.
2. **No real gateway or partner.** The gateway is a stub in the harness and a mock script
   in the lab; the partner is `scripts/partner-receiver.js` on loopback.
3. **No load measurement of the new endpoints.** Module 16 measured the read paths as they
   were; the portal and the sweep are covered functionally, not under concurrency.
4. **No browser other than headless Chrome**, and no assistive-technology session. The
   semantics tree is exercised by the capture script, which is not the same as a screen
   reader user.
5. **The sweep is per-process.** Two API instances would each sweep; the idempotency key
   prevents duplicate jobs, but the batching is not coordinated between processes.
6. **Scope grew at the end.** Two capabilities were added after the brief's warning about
   unreviewed expansion. `Module18.docx` declares it as a deviation.
