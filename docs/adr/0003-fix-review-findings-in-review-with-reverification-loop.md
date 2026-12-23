# 0003: Fix review findings in review with reverification loop
Status: Accepted

Context: Review fix choices had no defined handler, and ax-code's fix loop skipped status reset/re-verification,
so unverified code could reach or pass review.

Decision: Review fixes findings in place (line 23 exception) via IN_PROGRESS -> full plan verification -> READY_FOR_REVIEW -> full re-review in the same run;
ax-code's "Fix something first" mirrors it (IN_PROGRESS reset + full re-run + repeat handoff). S briefs exit this loop to LOCKED on verification failure or stop (pull-back rule), not to READY_FOR_REVIEW.

Consequences:
- Review/implementation boundary blurs by design, bounded by mandatory re-verification and DONE gate on re-review.
- Guides unchanged.
