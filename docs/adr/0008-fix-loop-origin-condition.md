# 0008: Fix loop restores exit status by pre-loop origin

Status: Accepted

Context:

The in-review fix loop unconditionally set `READY_FOR_REVIEW`, so an explicitly selected never-built `READY` plan could reach `DONE` without `ax-code`.
This bypasses ADR 0001's gate.

Decision:

The loop records pre-loop status/marker and restores an origin-based exit status (`READY_FOR_REVIEW` only from `READY_FOR_REVIEW` or marked `IN_PROGRESS`; `READY` and `DONE` restored verbatim). S briefs are the exception: a failed or stopped S fix loop exits to LOCKED, and a passing re-verification restores READY_FOR_REVIEW before re-review.
The loop never adds the `READY` marker.

Consequences:

- The builder step cannot be bypassed via review fixes.
- `DONE`/`READY` priors keep their status through a fix round-trip.
