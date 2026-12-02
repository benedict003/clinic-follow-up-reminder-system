# Individual contribution note — Module 17

**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990
**Module:** 17 — Final Integration UAT, Documentation and Evaluation
**Week:** 17 · 23–27 November 2026 · tag `module17`

## What I built

| Artifact | My part | Evidence |
| --- | --- | --- |
| `docs/openapi.yaml` | The HTTP contract: 30 operations across Modules 13–18, the error model, the role rules, the rate-limit behaviour | Module 17's conformance check covers all 30 |
| `backend/tests/m17-uat.js` | Eight stakeholder-level scenarios as both roles, plus the conformance check | `evidence/01-uat/`, `evidence/02-uat-retest/` |
| `UAT-PLAN.md`, `UAT-RESULTS.md` | Scope, roles, acceptance criteria written before the session; both runs, the finding register, the unsigned office block | those files |
| `EVALUATION.md` | The technical evaluation matrix and the architecture recommendation | that file |
| `HANDOVER.md` | Setup, configuration, data model, API, tests, deployment, monitoring, limitations, support, change control | that file |

## The finding I would put in front of a panel

A malformed record id answered `BAD_REQUEST` from the clinical routes and
`INVALID_PARAMETER` from the exchange routes: one class of user mistake, two
machine-readable codes. Each suite had tested its own router against its own expectation,
so nothing compared them. A session walking the product did, in under a second. The first
UAT run was 7/8; the retest after the fix was 8/8, and both runs are kept.

## What I can explain without notes

- Why the UAT acceptance block is deliberately unsigned: the participant was the learner
  acting each role, not a nurse or doctor from the office. "Passed its technical acceptance
  criteria" and "accepted by the office" are different statements and only the first is true.
- Why the contract is checked against the running service rather than trusted: a
  specification that has drifted is worse than none, because it is believed.
- Why earlier module documents are not rewritten when later work changes the system: they
  record what was true then, and the delta belongs in the later module.
- What conditional handover means: five things a maintainer must verify before broader use.

## What I could not do alone

- Obtain the office's acceptance. That needs a real session with staff, which did not happen.
- Choose the deployment, which the evaluation recommends rather than performs.

## Declared assistance

AI tooling was used for drafting and review. Both UAT runs are in `evidence/`, with the
server log of each, and `node --env-file=.env tests/m17-uat.js` reproduces them.

## Group

Individual submission. No other member contributed. The office acceptance line is still
blank, and Module 18's documents say so.
