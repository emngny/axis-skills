# 0009: Close ax-plan and scan-guard holes
Status: Accepted

Context: ax-plan step 4 always rewrote the plan template, defeating crash recovery, and a dangling Plan link was silently overwritten, contradicting ADR 0006.
Several guards had blind spots: duplicate tab ids, terms split across lines, unguarded local files, an over-broad all-skills regex, and untested Locate AXIS drift.

Decision: step 4 branches (new plan writes template, resume/crash-repair edits brief only) and any different Plan value stop-and-asks, with crash-repair the sole silent repair.
Guards gain uniqueness, adjacent-line scan, stray-path coverage, claim-context gating, and Locate equality.

Consequences:
- Recovery no longer destroys the rescued plan.
- ADR 0006's never-silent rule holds for missing files too.
- Honest guide prose no longer false-fails.
