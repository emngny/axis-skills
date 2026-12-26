# 0032: Split next tiers by record owner; resume before new READY
Status: Accepted
Context: Human `next` printed one tier label per bucket, so STALE_READY_PLAN and broken-Depends-On plans sat under `/ax-code (blocked READY plans)` although their records route to /ax-grill or /ax-resolve, and ax-code rejects them.
IN_PROGRESS briefs shared the markerless-plan tier, so S briefs (which never carry a provenance marker) were labelled "recover markerless IN_PROGRESS"; readyToCode also outranked resume-IN_PROGRESS with no recorded rationale.
Decision: nextBuckets split by record `next` owner — BLOCKED-broken and STALE bad-link join a `/ax-resolve` repair tier, BLOCKED prerequisites-not-DONE join owner tiers derived from the first non-DONE prereq status (DRAFT `/ax-resolve`, READY_FOR_REVIEW `/ax-review`, LOCKED/PLANNED `/ax-plan`, else `/ax-code`), STALE missing/DONE join a `/ax-grill` tier; IN_PROGRESS briefs get their own recovery tier before the markerless-plan tier. Tier order becomes: brief recovery, markerless plan recovery, readyForReview, resume IN_PROGRESS, readyToCode, repair tiers, draftPlans, lockedBriefs. Human discover prints STALE_READY_PLAN with its reason, like BLOCKED_READY_PLAN.
Consequences:
- Human `next` tier labels always match the picked record's `next` owner; JSON `tier` strings change (consumers must not string-match old labels).
- A user returning mid-plan is routed to resume before starting a new READY plan; repair/stale tiers stay below new work, as before.
- ADR-0022's one-record-per-entry rule is unchanged; only bucketing/labelling/priority of `next` tiers changed.
