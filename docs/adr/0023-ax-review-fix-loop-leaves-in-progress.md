# 0023: Ax-review fix loop leaves IN_PROGRESS on failure
Status: Accepted
Context: `ax-review` Step 6 previously restored pre-loop `READY_FOR_REVIEW` for markerless plans over unverified edits, and defined no second round or attempt cap.
ADR-0008 and ADR-0011 encoded that restore; repeated fix rounds and a plan-fault exit were left undefined.
Decision: On fix-loop verification failure, `ax-review` leaves the plan `IN_PROGRESS` in both marker states (never restoring `READY_FOR_REVIEW`), with a recorded 3-attempt cap and same-session continuing rounds.
A plan-fault exit returns via `IN_PROGRESS` -> `DRAFT --clear-marker` + `ax-resolve`; supersedes ADR-0008/0011 for `ax-review` Step 6 only, leaving `ax-code` origin restore unchanged.
Consequences:
- Unverified edits never re-enter the review pool as `READY_FOR_REVIEW`.
- Rounds have a circuit breaker via the 3-attempt cap and `Fix loop exhausted after 3 attempts.` question.
- Reviewers must not re-suggest marker-absent pre-loop `READY_FOR_REVIEW` restore.
