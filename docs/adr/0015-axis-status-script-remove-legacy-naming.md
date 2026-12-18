# 0015: Status transitions via axis script

Status: Accepted

Context: Brief/plan status transitions were hand-edited markdown lines across five skills, with legacy naming (01-brief/02-plan) and basename-recovery branches carried since the first week. Skipped edits corrupt state silently and the recovery prose outweighs its current use.

Decision: Status transitions move to `<axis_root>/.axis/axis.mjs` (`status`, `set-status`), embedded and written by ax-init; skills call it instead of hand-editing status/marker lines. Legacy naming and basename recovery are deleted. Subagent delegation stays mandatory when a subagent tool exists; without one, inline inspection runs but the inspection record stays mandatory.

Consequences:
- Skill text shrinks in status-management prose; incorrect transitions fail loudly via script exit codes.
- Existing legacy artifacts in user repos stop being offered; dated naming is the only supported scheme.
- Hosts without subagents can complete the flow inline, with the record requirement replacing the delegation guarantee.
