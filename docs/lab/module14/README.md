# Module 14 — Secure Data Exchange and Encryption

Clinic Follow-Up Reminder System · `backend/secure/`, `backend/crypto/`, `lib/`
Week 14 · deadline 6 November 2026 · tag `module14` · commit under test `c6cc5c3`

A follow-up record has to leave the clinic for one partner. It must be unreadable to
anything that intercepts it, detectably altered if it is tampered with, and provably
produced by this clinic. Minimisation comes before encryption: the smallest defensible
payload is decided first, because encryption protects what you send and nothing about what
you should not have collected.

## What is here

| Path | What it contains |
| --- | --- |
| `Module14/Module14.docx` | The report: design, envelope, key lifecycle, twelve adverse cases (§11), the difficulties met (§12) |
| `Module14/Module14-evidence.docx` | The capture set and the test record |
| `Module14/Module 14-operational-manual.docx` | Keys, certificates, running the partner, the drills |
| `docs/lab/module14/evidence/` | Sixteen tracked artifacts from the run |
| `docs/lab/module14/screens/` | Six interface captures |
| `docs/lab/module14/submission/` | The HTML build of the report, as submitted |

## The week's required deliverables, and where each one is

| Required (deadline guide, Week 14) | Where it lives |
| --- | --- |
| Data-flow and protection-requirements matrix | `Module14.docx` design sections; the matrix below |
| Flutter Web validation and protected API interaction | `lib/screens/secure_exchange_screen.dart`; screens 14-01 to 14-06 |
| Secure data-exchange implementation using approved libraries | `backend/crypto/envelope.js`, `backend/secure/sender.js` — Node `crypto` only, no third-party crypto |
| Key and secret-handling evidence, sensitive values redacted | `evidence/key-info.json`, `evidence/partner-cert.txt`, `evidence/secure-env.txt`, `evidence/secret-scan-2026-12-02.txt` |
| Tamper, invalid-key, expired-token adverse-test record | `evidence/secure-tests.json`, `evidence/secure-api-tests.json`, `evidence/case-t-cases-*.json` |
| Residual-risk statement and individual contribution note | the section below; `CONTRIBUTION.md` |

## What leaves, and what does not

| Field | Leaves | Why |
| --- | --- | --- |
| `recordRef` | yes | A reference the partner can quote back, derived from the id and a salt |
| `dueDate` | yes | The partner needs the date to act |
| `status` | yes | Whether the record is still open |
| `action` | yes | What the partner is being asked to do |
| `patient_name` | **no** | Not needed to act; identifying |
| `patient_id` | **no** | Not needed to act; identifying |
| `reason` | **no** | Clinical detail; out of scope for the partner |
| `created_by` | **no** | Staff identity; not the partner's business |
| `contact_number` | **no** | A telephone number in an envelope is a disclosure waiting to happen |

The list is not a filter applied afterwards: `minimizedRecord()` builds the object from
four fields, and `WITHHELD` in `secure/sender.js` names what was left out so a reviewer can
check the claim against the code.

## The two processes cannot do each other's job

| Process | Can seal | Can open | Evidence |
| --- | --- | --- | --- |
| Clinic API | yes | **no** | `evidence/key-info.json` — `recipientDecrypt.present: false` |
| Partner receiver | **no** | yes | it loads the recipient key from `.env.receiver` only |

## Evidence, file by file

| File | What it shows |
| --- | --- |
| `14-run-log.txt` | The console record of the full run |
| `baseline.json` | The state before the exchange path was exercised |
| `case-t-cases-inbox.json`, `case-t-cases-outbox.json` | Case T: what the partner stored, and what the clinic recorded sending |
| `key-info.json` | Key fingerprints present in each process, and the recipient private key absent from the API |
| `partner-cert.txt` | The certificate the receiver presents, so pinning is checkable |
| `schema-inbox.json`, `schema-outbox.json` | The two tables, so the stored envelope shape is inspectable |
| `secure-api-tests.json`, `secure-tests.json` | The automated suites and their outcomes |
| `secret-scan.txt` | The original scan. It records two runs and does not name what the second matched — hence the new scan below |
| `secret-scan-2026-12-02.txt` | A re-scan that names every file it matched and why each is acceptable |
| `secure-env.txt` | The environment, with values redacted |
| `secure-key` | A console transcript of the keyinfo and login checks. It contained the published lab password and was redacted on 2026-12-02; the filename is retained so the report's references still resolve |
| `flutter-analyze-14.txt`, `flutter-build-14.txt` | The client build the captures were taken from |

## Residual risk

1. The partner is a stand-in on loopback. Its storage, retention and access control are
   unproven, and no real partner has received anything.
2. Key custody is file-based with no rotation or revocation exercise beyond the TTL.
3. Forward secrecy is absent: a compromise of the recipient key opens past envelopes.
4. TLS pinning is exercised against a self-signed certificate, not a public CA.
5. `recordRef` is stable across sends, so the partner can correlate two disclosures of the
   same record. That is a decision, not an oversight, and it is worth re-examining.

## What this module does not claim

No production key management, no multi-recipient fan-out, no message queue, no transport
security for the clinic API itself. The lab password used throughout is a published
default for fictional accounts, not a credential to any real system.
