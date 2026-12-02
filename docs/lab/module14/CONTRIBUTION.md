# Individual contribution note — Module 14

**Learner:** WILLIAM BENEDICT R. BINWAG · 22-11990
**Module:** 14 — Secure Data Exchange and Encryption
**Week:** 14 · 2–6 November 2026 · tag `module14`

## What I built

| Artifact | My part | Evidence |
| --- | --- | --- |
| `backend/crypto/envelope.js` | Seal and open: AES-GCM payload, signature over the header and ciphertext, TTL, replay guard | `secure-tests.json` |
| `backend/secure/sender.js` | The sender path: minimise, seal, post over pinned TLS, record the outbox row and the receipt | `case-t-cases-outbox.json`, `14-run-log.txt` |
| `backend/scripts/partner-receiver.js` | The stand-in partner: TLS, verification, replay refusal, receipt | `case-t-cases-inbox.json` |
| `lib/screens/secure_exchange_screen.dart` | Preview, send, and the key fingerprints this process holds | screens 14-01 to 14-06 |
| `backend/scripts/secure-keys.js` | Key generation, so no key is ever pasted into a file by hand | `key-info.json` |

## What I can explain without notes

- Why minimisation is a design step and not a filter: `minimizedRecord()` builds four
  fields, so a new column cannot leak by being forgotten.
- Why the sender cannot open what it sealed, and why that is an architectural property
  rather than a promise — the API never loads `SECURE_RECIPIENT_PRIVATE_KEY`, and
  `keyinfo` reports it absent.
- Why replay is refused by message id before the payload is trusted.
- Why a duplicate disclosure is worse than a late one, and why the sender therefore does
  not retry automatically after a transport error.
- What breaks if the signature covered the ciphertext only: the header (recipient, expiry,
  key id) could be rewritten without detection.

## What I could not do alone

- Decide the partner's retention period or its access rules: those belong to the partner.
- Judge whether `recordRef` should be stable across sends. I made it stable and recorded
  the consequence as residual risk.

## Declared assistance

AI tooling was used for drafting and review, as the course's AI policy allows. Every
result in the report traces to a file in `evidence/`; the four contradictory-looking lines
in the original `secret-scan.txt` are explained and superseded by
`secret-scan-2026-12-02.txt`.

## Group

Individual submission. No other member contributed.
