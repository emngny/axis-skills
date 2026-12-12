# 0001: Gate DONE on READY_FOR_REVIEW

Status: Accepted

Context: ax-review could be run on an explicitly selected READY plan that was never implemented. If unrelated working-tree changes happened to pass review, the plan was marked DONE without ax-code ever running.

Decision: ax-review may set DONE only when the plan's prior `**Status:**` is `READY_FOR_REVIEW`. Every other status (including missing/unrecognized) keeps its status, with the reason reported.

Consequences:
- A plan can no longer be marked finished without passing through ax-code's `READY_FOR_REVIEW` handoff.
- Reviewing a READY, IN_PROGRESS, or already-DONE plan still reports a verdict, but writes no DONE transition for non-READY_FOR_REVIEW plans.
- FAIL / NEEDS_CHANGES reviews never change status.
