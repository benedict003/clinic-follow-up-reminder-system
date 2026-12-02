# Module 17 UAT — 10-m18

Ran 2026-12-02T05:45:42.121Z against clinic_followup_m17.

Spec conformance: 30/30 documented operations exist.

**8/8 scenarios accepted, 0 defects.**

| ID | Scenario | Role | Verdict | Time | Disposition |
| --- | --- | --- | --- | --- | --- |
| UAT-1 | A clinician can see today's work on arrival | doctor | Pass | 13 ms | Accepted |
| UAT-2 | A nurse records a contact attempt and the record shows who and what | nurse | Pass | 16 ms | Accepted |
| UAT-3 | An unanswered call leaves the record scheduled with the attempt counted | nurse | Pass | 6 ms | Accepted |
| UAT-4 | Rescheduling supersedes the queued reminder | doctor | Pass | 20 ms | Accepted |
| UAT-5 | A closed record cannot be disclosed, and the refusal is explained | doctor | Pass | 9 ms | Accepted |
| UAT-6 | Only a doctor can close a follow-up | nurse | Pass | 3 ms | Accepted |
| UAT-7 | The disclosure shows the exact bytes that would leave, and what stays | doctor | Pass | 4 ms | Accepted |
| UAT-8 | Bad input and unknown routes answer safely and traceably | both | Pass | 3 ms | Accepted |
