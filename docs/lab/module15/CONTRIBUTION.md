# Individual contribution note — Module 15

**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990
**Module:** 15 — Integration Testing and Security Hardening
**Week:** 15 · 9–13 November 2026 · tag `module15` · commit under test `e394a7e`

## What I built

| Artifact | My part | Evidence |
| --- | --- | --- |
| `backend/tests/m15-collection.js` | 37 cases across 9 topics, with its own database, its own API process and a stub gateway that can fail on demand | `evidence/01-baseline/`, `evidence/02-hardened/` |
| `backend/security.js` | Correlation ids, security headers, rate limiting keyed to the user, and one error contract | `DEFECTS.md`, `HARDENING.md` |
| `backend/clinical.js` | The workflow the tests walk: board, record, contact, reschedule, close, note | the same collection |
| `test/screen_layout_test.dart` | The layout guard that stops a screen throwing during layout and freezing every later tap | 20 tests at the time |
| `TRACEABILITY.md`, `DEFECTS.md` | Requirements to test, and eleven defects kept on the record | the two files |

## What I can explain without notes

- Why the collection owns its database and port: a suite that shares state with a
  demonstration cannot be rerun, and a suite that cannot be rerun is an anecdote.
- Why the baseline was preserved at 23/36 and not regenerated after the fixes: the failing
  run is the evidence that the hardening did something.
- Why rate limits are keyed to the user and not the address: a clinic behind one NAT would
  otherwise share a single budget, which was measured at 2,262 refused requests in one run.
- Why a missing session answers 401 and not 403, and what a 403 would confirm to an
  anonymous caller.
- Why the login path verifies against a dummy hash when the user does not exist.

## What I could not do alone

- Decide which of the eleven defects were acceptable to ship. I fixed what was fixable and
  recorded the rest in `DEFECTS.md`.
- Judge whether the 37 cases cover what a clinic would actually try.

## Declared assistance

AI tooling was used for drafting and review. Every number in the report comes from
`evidence/`, and the commands are in `RUNBOOK.md`.

## Group

Individual submission. No other member contributed.
