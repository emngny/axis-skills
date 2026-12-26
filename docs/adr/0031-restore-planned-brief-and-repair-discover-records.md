# 0031: Restore PLANNED brief and repair-plan discover records
Status: Accepted
Context: The discover --json decision records emit no record for PLANNED briefs, so ax-plan's explicit-selection gate rejects a PLANNED brief that should gain missing sub-plans (ADR-0022 promised one record per entry).
BLOCKED_READY_PLAN and STALE_READY_PLAN records are eligible:false with no ax-resolve entry, so the Depends-On and brief-link repairs ax-resolve owns are unreachable — ax-code routes users to /ax-resolve, which refuses entry.
Decision: discover emits a PLANNED_BRIEF record (eligible:true, next /ax-plan) for every PLANNED brief, JSON only (human output unchanged). BLOCKED_READY_PLAN/STALE_READY_PLAN stay eligible:false, but ax-resolve admits them on explicit selection for repair only; BLOCKED next follows the sub-reason (broken Depends-On -> /ax-resolve self, prerequisites not DONE -> /ax-code first non-DONE prereq), and STALE splits by cause (brief missing -> /ax-grill, bad brief link -> /ax-resolve fixes the plan link when a unique candidate brief exists).
Consequences:
- Explicit PLANNED brief selection and blocked/stale READY repair work again without admitting broken plans into ax-code's candidate pool.
- Skills mixing old and new axis.mjs copies see different records until synced; the sync gate remains the convergence mechanism.
- ADR-0022's one-record-per-entry rule holds again; exact-array discover test pins must be updated intentionally, not casually.
