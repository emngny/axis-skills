# 0011: Re-review from step 2 after fix loop

Status: Accepted

Context: The fix loop could re-enter step 1 for restored statuses that cannot advance through the review flow.
ADR 0003 and ADR 0008 define the review fix loop and its status origin, but not the re-entry point.

Decision: Re-run review from step 2 only when restored status is `READY_FOR_REVIEW`.
Otherwise skip re-review and report fixes, verification result, restored status, and that work was not re-reviewed.

Consequences:
- DONE and READY fixes are not verified by re-review; verification result is still reported.
- `READY` still requires `/ax-code` before review can complete.
