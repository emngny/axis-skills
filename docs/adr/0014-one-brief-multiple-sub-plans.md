# 0014: One brief, multiple sub-plans

Status: Accepted

Context: Every brief had exactly one plan (`**Plan:**` singular, date+topic equality, crash repair on exact destination), so large jobs were split into many same-day separate briefs with duplicated context. The 1:1 pairing is baked into all five stage skills and their pinned tests.

Decision: When work is big and splittable, ax-plan proposes a split via the question tool; rejection keeps the 1:1 flow. Accepted splits are written in one run as sub-plans named `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`, one `**Plan:** <filename>` line per plan in the brief, sequential prerequisites declared as `**Depends-On:** <filename>` lines in each plan header (gated at ax-code, not ax-resolve). ax-review sets brief `**Status:** DONE` when its last sub-plan reaches DONE; DONE briefs are terminal. Existing 1:1 artifacts keep working unchanged.

Consequences:
- Large jobs track as one brief with N independently lifecycled plans instead of N same-day briefs.
- Singular-placeholder tests and pairing rules gain multi-plan branches; ax-init templates are unaffected.
- Brief gains a new terminal DONE status; reaching it requires checking every sibling plan at last-plan review.
