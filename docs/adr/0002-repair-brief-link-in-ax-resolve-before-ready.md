# 0002: Repair brief link in ax-resolve before READY

Status: Accepted

Context: ax-plan can crash between writing the plan and editing the brief, leaving the brief LOCKED.
ax-resolve then marked the plan READY without checking the brief, leaving a stale plan because ax-code refuses LOCKED-brief plans.

Decision: ax-resolve repairs the brief link before READY: a LOCKED brief naming itself (or no plan) and a PLANNED brief missing `**Plan:**` are rewritten to PLANNED naming the plan.
A brief naming another plan, or with any other status, keeps the plan DRAFT and is left untouched.

Consequences:
- ax-resolve now writes the brief in the repair case, accepting a small stage-boundary blur.
- Mismatched links surface as DRAFT plus a report instead of a silently stale plan.
