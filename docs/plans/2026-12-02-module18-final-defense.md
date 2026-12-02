# Module 18 — Final integration review and technical defense

> Implementation plan. Design: `docs/superpowers/specs/2026-12-02-module18-final-defense-design.md`.

**Goal:** Ship Module 18 — a repeatable final defense, two new capabilities (automatic reminders, read-only student portal) — plus the three documents, the evidence, and the `module18` release.

**Architecture:** One Express backend and one Flutter Web client. The worker gains a due-date sweep; a new `/api/portal` router serves a student only their own rows; the Flutter shell routes by role. Evidence comes from `tests/m18-demo.js`, which owns `clinic_followup_m18`, ports 3418/4798/4444 and writes `demo.json` + `transcript.txt`.

**Tech Stack:** Node 26 + Express 5 + MySQL/MariaDB, Flutter 3.50.1 Web, generated OOXML docx.

---

## Task 1: Branch and design record

**Files:** Create `docs/superpowers/specs/2026-12-02-module18-final-defense-design.md` (done), `docs/plans/2026-12-02-module18-final-defense.md`.

1. `git checkout -b feature/m18-final-defense`
2. Add the design + plan.
3. Commit: `docs(m18): design the final defense, automatic reminders and the student portal`

## Task 2: Schema and seed

**Files:** Create `backend/schema-18.sql`, `backend/scripts/migrate-18.js`; modify `backend/scripts/seed.js`, `package.json`.

1. `schema-18.sql`: widen `users.role` to `ENUM('nurse','doctor','student')`; add `users.patient_id VARCHAR(50) NULL`.
2. `migrate-18.js`: apply the file, then add FK `fk_users_patient` (ON DELETE SET NULL) and index `idx_users_patient` only if `information_schema` lacks them.
3. `seed.js`: `student1` → patient `2026-00001`; roster to 20 patients across students/employees with a spread of due dates; `ON DUPLICATE KEY UPDATE` includes `patient_id` and `role`.
4. Verify: `node --env-file=.env scripts/migrate-18.js` twice; `npm run seed`; `SELECT username,role,patient_id FROM users`.

## Task 3: Automatic reminders

**Files:** Modify `backend/config.js`, `backend/worker.js`, `backend/observability.js`, `backend/tests/m15-collection.js`, `m16-perf.js`, `m17-uat.js`.

1. `config.js`: `autoQueue` (`AUTO_QUEUE`, default true), `autoQueueBatch` (`AUTO_QUEUE_BATCH`, 25, clamp 1..200).
2. `worker.js`: `sweepDueFollowUps()` — one query for due, scheduled, non-archived follow-ups with no job for the current version, `LIMIT` batch; `enqueue({followUpId}, {id:null, role:'system'})`; log only when count > 0; failures swallowed and logged.
3. Call it at the top of `tick()`.
4. `observability.js`: `metrics.autoQueued`, exposed in `/api/metrics`.
5. Pin `AUTO_QUEUE: 'false'` in the three earlier harnesses' child env.
6. Verify: start server, insert a due follow-up, watch `worker.auto_queued` and `/api/metrics`.

## Task 4: Portal API

**Files:** Create `backend/portal.js`; modify `backend/server.js`, `docs/openapi.yaml`.

1. `GET /api/portal/me` and `GET /api/portal/follow-ups`, student only.
2. Identity from `req.session.user.patient_id`; never from input. `403 NO_PATIENT_LINK` when null. Staff → `403 FORBIDDEN_ROLE`.
3. Return `id, dueDate, reason, status, lastContactAt` only.
4. Mount after `requireLogin` + `csrfProtection`, guarded import like `clinical`.
5. Contract: two paths, 28 → 30 operations, roles paragraph updated.
6. Verify with curl as `student1`, `student2`, `nurse1`.

## Task 5: Flutter portal

**Files:** Create `lib/api/portal_api.dart`, `lib/screens/portal_screen.dart`; modify `lib/screens/home_shell.dart`, `lib/main.dart` if routing needs it.

1. Portal API client through `ClinicApi.request`.
2. One screen: list, loading, empty, error, session-expired.
3. `home_shell.dart`: student → single page + sign out; staff unchanged.
4. Verify: `flutter analyze`; sign in as `student1`; check 1280 and 380.

## Task 6: The demonstration harness

**Files:** Create `backend/tests/m18-demo.js`.

Twelve acts as designed (§5.1, §8.8), own DB/ports, stub gateway with `ok/503/400`, partner receiver on 4444. Writes `demo.json` and `transcript.txt`. Expected results recorded before each call.

Verify: `node --env-file=.env tests/m18-demo.js --label 01-defense` → `12/12 acts`.

## Task 7: Regression and build

1. `node --env-file=.env tests/m15-collection.js --label 10-m18` → 37/37.
2. `node --env-file=.env tests/m17-uat.js --label 10-m18` → 8/8 + spec conforms (30 ops).
3. `flutter test` → 20/20.
4. `flutter build web --release`; copy to `backend/public/app` (fixes the stale build).
5. Captures: `docs/lab/module18/capture-screens.js` → nine PNGs at 1280/380.

## Task 8: Module documents (markdown)

`docs/lab/module18/`: `README.md`, `EVIDENCE-MAP.md`, `DEMO-SCRIPT.md`, `RECOVERY-PLAN.md`, `DEFENSE.md`, `VIVA.md`, `CONTRIBUTION.md`, `REFLECTION.md`.

## Task 9: Generate the three documents

`docs/lab/module18/build-docs.js` from Module 17's OOXML writer, template `Module17/Module17.docx`; outputs `Module18/Module18.docx`, `Module18-evidence.docx`, `Module 18-operational-manual.docx`.

Verify: each opens (archive check), page/table counts recorded.

## Task 10: Release

1. Root `README.md`: module row 18, at-a-glance, demo command, roles incl. student, auto-queue.
2. Remove the tracked `module14/submission/~$dule14_…html`.
3. Commits in the established style; annotated tag `module18`; push branch and tag.
4. GitHub release "Version: Module 18" with results, command, documents, limitations.

## Definition of done

- `12/12 acts`, 37/37, 8/8, 20/20, spec 30/30.
- Nine captures from the rebuilt release build.
- Three docx in `Module18/`, valid archives.
- Branch pushed, tag `module18`, release published.
