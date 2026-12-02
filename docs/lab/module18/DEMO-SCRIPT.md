# Demonstration script — 12 minutes, live

The panel watches a running system, not slides. This is the runbook: what to say, what to
click, and what to do when a dependency is not there.

## Before the room (T-10 minutes)

| Check | Command / action | Expected |
| --- | --- | --- |
| Database up | `netstat -ano \| findstr :3306` | a LISTENING line |
| Gateway up | `node backend/scripts/mock-gateway.js` | `mock gateway on http://127.0.0.1:4699/notify (mode=ok)` |
| API up, on the demo database | `cd backend; $env:DB_NAME='clinic_followup_m18'; $env:AUTO_QUEUE='true'; node --env-file=.env server.js` | `listening on 127.0.0.1:3400` and `worker.started` |
| App up | open `http://localhost:3400/app/` | the sign-in card |
| Evidence ready | `docs/lab/module18/evidence/01-defense/demo.json` open in an editor | if the live run dies, this is the record you show |

If the app is served from any port other than 3400, sign-in fails at the origin check and
looks like a login bug. That is the first thing to check, not the password.

## The run

| # | Time | Say | Do | Success looks like |
| --- | --- | --- | --- | --- |
| 1 | 0:00 | "A clinic opens a board, not a database." | Sign in `doctor1` | The worklist names who is late and who is due today |
| 2 | 1:00 | "Three operational questions, answered separately." | Open `/api/ready` and `/api/metrics` in a tab | `ready: true`, worker running, `autoQueued` visible |
| 3 | 2:00 | "The reminder is not a button. It is a date." | Create a follow-up due today in the app | It appears on the board for today |
| 4 | 3:00 | "Within one sweep it queued itself." | Open Reminders | A new job, queued, attempts 0 |
| 5 | 4:00 | "The partner took it." | Watch the job reach Succeeded | One attempt, no error |
| 6 | 5:00 | "A nurse records what happened." | Follow-ups → the record → Log contact → Patient reached | Status Reminded, audit row naming the nurse |
| 7 | 6:00 | "Closing is a clinical decision." | Sign in `nurse1` → open the same record | No close control; the record says why |
| 8 | 7:00 | "The disclosure is minimised before it is sealed." | Sign in `doctor1` → More → Server & session → Secure exchange | Withheld fields, key fingerprints, no recipient key held |
| 9 | 8:00 | "Now break it." | Stop the mock gateway, or `POST /_/mode {"mode":"503"}` | Jobs fail, retry, then `needs_human` with one alert |
| 10 | 9:30 | "It stopped itself." | Open the failed job | Attempt timeline showing the budget spent; Retry with a reason |
| 11 | 10:30 | "A doctor decides, with a reason on the record." | Retry with a reason, gateway back to `ok` | Succeeded; the timeline keeps both halves |
| 12 | 11:30 | "And the person it is about can see their own." | Sign in `student1` | Their two follow-ups, nothing else; no staff controls |

## If it goes wrong in the room

| Symptom | Most likely cause | Say this, do that |
| --- | --- | --- |
| Sign-in says "Cannot reach the clinic server" | API not running, or wrong origin | Check `:3400`; restart the API; reload |
| Sign-in says "Invalid username or password" | Wrong database, or the lab DB was reseeded | `SELECT username FROM users` — the demo DB is `clinic_followup_m18` |
| Reminders stay Queued | Gateway not running | Start `scripts/mock-gateway.js`; the worker retries on its own |
| A student sees an empty list | Account not linked to a patient | That is a finding, not a demo: show `403 NO_PATIENT_LINK` instead |
| Everything is 403 | A stale cookie from another role | Sign out, sign in again |
| The build will not load | Served from a path other than `/app/` | Use `http://localhost:3400/app/` |

**Backup path.** If the live system cannot be made to work, open
`evidence/01-defense/demo.json` and walk the same thirteen acts from the record: each has
its expected result, its observed result, its status code and its timing. Say plainly
that this is the recorded run, name its timestamp, and do not describe it as live.
