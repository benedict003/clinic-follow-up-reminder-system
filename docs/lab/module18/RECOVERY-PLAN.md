# Recovery plan — Module 18

Each dependency, what its absence looks like from the outside, the justified response, and
what the system does on its own. The principle: a failure that is visible and bounded is a
feature; a failure that is invisible is the defect.

## The four processes

| Process | Port | If it is not there |
| --- | --- | --- |
| MySQL/MariaDB | 3306 | `/api/ready` answers `503`, `/api/health` still answers `200`. Sign-in fails with "Cannot reach the clinic server". Start `C:\xampp\mysql\bin\mysqld.exe --defaults-file=C:\xampp\mysql\bin\my.ini --standalone` |
| API (`server.js`) | 3400 | The app loads and every call fails with the actionable sentence, not an exception. Start `npm start` from `backend` |
| Mock gateway | 4699 | Jobs queue, retry with backoff, and stop at `needs_human` with one doctor alert. Start `node scripts/mock-gateway.js` |
| Partner receiver | 4443 / 4444 | `POST /api/secure/send/:id` answers `failed` with a code; the outbox row keeps the reason. Start `node --env-file=.env.receiver scripts/partner-receiver.js` |

## Failure modes met during this module

| What happened | What it looked like | Cause | Fix, and what now prevents it |
| --- | --- | --- | --- |
| A student session read the whole clinic board | `200` from `/api/clinical/worklist` | Adding a third role separated "signed in" from "works here", and no gate existed because the two had been the same question | `requireStaff` mounted above every staff route; M18-12 asserts `403` |
| Every authenticated request answered `500` | 26 of 37 collection cases failed at once | The harnesses rebuild the schema from a file list, and `schema-18.sql` was not on it, so `users.patient_id` did not exist | The file was added to all four harnesses; the regression suite is what caught it |
| The partner answered `500` about its own key | M18-9 failed with `SECURE_RECIPIENT_PRIVATE_KEY is not set` | `--env-file` does not override a variable that is already in the environment, and the parent had the empty value from `.env` | The harness passes the key explicitly; the manual says so |
| The release build would not start | Blank page, `Failed to fetch` for CanvasKit on gstatic | Built without `--no-web-resources-cdn`, on a machine with no access to the CDN | Build with `--base-href=/app/ --no-web-resources-cdn`; recorded below |

## The build, exactly

```powershell
cd "C:\Users\benedict\StudioProjects\clinic-follow-up-reminder-system"
flutter build web --release --base-href=/app/ --no-web-resources-cdn
Remove-Item -Recurse -Force backend\public\app
New-Item -ItemType Directory backend\public\app | Out-Null
Copy-Item -Recurse -Force build\web\* backend\public\app\
```

Three things must be true at once, and each has failed at least once:

1. `--base-href=/app/` — otherwise every asset resolves from `/` and the app never boots.
2. `--no-web-resources-cdn` — otherwise CanvasKit and Roboto are fetched from gstatic.
3. The copy replaces the folder rather than merging into it, so a stale `index.html`
   cannot survive.

## When the database is the failure

The worker treats a database error as a `worker.error` line and tries again on the next
poll; it does not exit. Readiness flips to `503` within one check, so a monitoring probe
sees the difference between "restart me" (`/api/health` failing) and "take me out of
rotation" (`/api/ready` failing). Recovery is: restore the database, confirm `/api/ready`
returns `200`, then look at `reminder_jobs` for anything that reached `needs_human` while
it was out — the queue does not guess on the operator's behalf.

## What is not recoverable by design

- A job in `needs_human` stays there until a doctor retries or the follow-up is closed.
  That is the human-approval point, not a bug.
- A sealed envelope that failed to reach the partner is not automatically resent. The
  outbox keeps the reason and the message id; resending is a decision, because a duplicate
  disclosure is worse than a late one.
- Auto-queue does not run for archived patients or records dated in the future. Those
  need a person.
