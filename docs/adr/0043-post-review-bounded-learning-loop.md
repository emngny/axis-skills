# 0043: Post-review bounded learning loop
Status: Accepted
Context: Reviews surface recurring issues and decisions, but nothing feeds patterns back into glossary or ADR records; unbounded scanning would add review token cost and auto-writing would edit project memory without consent.
The alternative is leaving curation fully manual in `ax-grill` or adding a new command/skill, which misses patterns unless the user remembers to ask.
Decision: Before PASSED/Finish handoff, `ax-review` runs a bounded learning loop: scan current review-session findings (all rounds, incl. fixed/waived) plus `## Decisions & Edge Cases` rows from the last 10 archived briefs/plans, normalize text, and when a pattern appears >=2 times and is absent from `GLOSSARY.md`/ADRs propose at most 2 candidates with evidence references.
Each candidate asks `Save to GLOSSARY (Recommended)`, `Record ADR`, or `Skip`; nothing is written without approval, and the loop is controlled by `learning-loop: ask|on|off` (absent/ask/on run the bounded scan and ask only when a candidate exists; off skips the scan).
Consequences:
- No new CLI command or state field; archive reads are bounded to 10 files and Decisions rows; review reports cap at 2 candidates.
- Existing glossary terms and ADR-indexed decisions suppress duplicate candidates.
- `ax-init` preference vocabulary gains `learning-loop`; `ax-review`, README, guides, and tests document and pin the flow.
- Runtime prioritization remains agent judgment over normalized phrase/category overlap; tests pin tokens/procedure, not semantic quality.
