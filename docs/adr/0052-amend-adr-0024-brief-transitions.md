# 0052: Amend ADR-0024 brief transitions table
Status: Accepted
Context: ADR-0024 records only LOCKED -> PLANNED|READY_FOR_REVIEW and READY_FOR_REVIEW -> LOCKED|DONE for briefs, but ADR-0027 added IN_PROGRESS brief edges and the review fix loop added READY_FOR_REVIEW -> IN_PROGRESS.
The brief table in axis.mjs has since gained those edges and lost PLANNED -> LOCKED, so ADR-0024 no longer reads as the current brief transition table.
Decision: ADR-0024's brief table is superseded as the current reading: briefs transition LOCKED -> PLANNED|READY_FOR_REVIEW|IN_PROGRESS, IN_PROGRESS -> LOCKED|READY_FOR_REVIEW, and READY_FOR_REVIEW -> LOCKED|DONE|IN_PROGRESS, with PLANNED terminal for set-status (any different target illegal; same-status no-op unchanged).
The complete rollup remains the designed exception: it writes a PLANNED brief directly to DONE when the last linked plan completes, bypassing BRIEF_TRANSITIONS; PLAN_TRANSITIONS is unchanged from ADR-0024.
Consequences:
- ADR-0024 stays unchanged as history; this ADR is the current-reading amendment for its brief table.
- No code, skill, or test behavior changes; the table above mirrors BRIEF_TRANSITIONS in axis.mjs.
- Future brief edge changes amend this reading rather than ADR-0024.
