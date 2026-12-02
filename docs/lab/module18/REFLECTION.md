# Final reflection and bounded handover

## What this sequence produced

A working clinic follow-up register: a board that says who is late, a durable reminder
queue that retries and escalates instead of disappearing, a sealed disclosure path that
cannot show what it does not hold, a portal that lets the person being followed up see
their own record, and enough tests that a change to any of those can be challenged.

The number I trust most is not 13/13. It is that Module 15's 37 cases and Module 17's 8
scenarios still pass after a new role, a new router and a scheduler were added. A change
that breaks nothing elsewhere is the closest thing to evidence that the earlier work was
soundly built rather than merely working once.

## The decisions that mattered

1. **Same-origin serving.** It made the session cookie uninteresting and turned a class of
   cross-origin failures into a startup configuration choice.
2. **The idempotency key.** One hash — follow-up, version — carries the queue's whole
   safety story: accidental duplicates, a second sweep, a reschedule, a retry. Almost
   every question about the reminder path ends at that key.
3. **The role gate, belatedly.** The most valuable thing this module produced was a
   failure: a student read the clinic board. It was not a bug in any earlier module — it
   was a question none of them could ask, because none of them had a third role.

## What I would do differently

- Add the staff gate at the same time as the role, not after the first run exposes it. The
  rule I would carry forward: **a new role is a new authorization boundary**, and it needs
  its negative tests before its positive ones.
- Pin the schema file list in one place instead of four. The 26-case failure was caused by
  a list that lived in three harnesses and was updated in none.
- Treat "which build is actually being served" as a first-class check. Four client commits
  were missing from what the demo showed, and the first capture attempt proved it.

## What this is worth, and what it is not

It is worth what a teaching system is worth: it shows a defensible security model, a real
evidence trail, and an honest account of failure. It is **not** authorised for patient
data. One person performed every role; no nurse, doctor or student from the office has
used it; no penetration test has been run; retention and consent were never in scope.

## Bounded handover statement

An authorised maintainer may take this repository and run it as documented, with fictional
data, on loopback. Before any broader use they must, in this order:

1. Have a nurse, a doctor and a student use it, and record what they could not do.
2. Replace the mock gateway and the stand-in partner with real integrations, and agree
   transport, retention and failure ownership with the partner.
3. Decide, in writing, what a patient-visible record may contain, and who approves that
   wording.
4. Measure the portal and the sweep under concurrency; neither has been.
5. Obtain a security review of the authorization model, starting with the mount order in
   `server.js`.

Until those are done, the correct description is: **a tested teaching system with a
conditional handover**, not a clinic service.

## Next improvement, if there is one

Let a student confirm they will attend — with a single-use link, an expiry, and an audit
entry, so that a confirmation is a recorded decision rather than a click. It is the
smallest change that would make the portal useful to the clinic rather than only to the
student, and it needs the abuse analysis that this module deliberately did not attempt.
