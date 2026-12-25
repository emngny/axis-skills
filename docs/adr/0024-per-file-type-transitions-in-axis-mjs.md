# 0024: Per-File-Type Transitions in axis.mjs
Status: Accepted
Context: `axis.mjs` used one shared `TRANSITIONS` table for briefs and plans, so a plan could take brief-only statuses (`READY_FOR_REVIEW -> LOCKED`, vanishing from plan discovery) and a brief could take plan stages or `LOCKED -> DONE` directly, bypassing the ADR-0020 READY_FOR_REVIEW review gate; `complete` also keyed its S-brief branch on metadata alone, so a plan file missing its `**Brief:**` line was completed and archived as an S brief, orphaning its real brief in PLANNED.
Decision: Split transitions by dated filename — `BRIEF_TRANSITIONS` (`LOCKED -> PLANNED|READY_FOR_REVIEW`, `READY_FOR_REVIEW -> LOCKED|DONE`) and `PLAN_TRANSITIONS` (`DRAFT -> READY`, `READY -> IN_PROGRESS|DRAFT`, `IN_PROGRESS -> READY|READY_FOR_REVIEW|DRAFT`, `READY_FOR_REVIEW -> IN_PROGRESS|DONE`) — selected in `set-status` via `DATED_BRIEF_RE`/`DATED_PLAN_RE`, with non-dated filenames rejected exit 2. This supersedes ADR-0020's `LOCKED -> DONE` backwards-compatibility edge. `complete` branch C (S brief) additionally requires a dated brief filename, rejecting plan files without a Brief link exit 2.
Consequences:
- Plans can no longer enter brief statuses or vanish from discovery; briefs can no longer take plan stages or jump LOCKED -> DONE past review.
- Scripts and fixtures using non-dated filenames or the removed compat edges break loudly (exit 2) instead of silently corrupting workflow state.
- `discover`/`next`/`archive` behavior and all legal-path messages/exit codes stay unchanged.
