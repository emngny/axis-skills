# 0027: S briefs get IN_PROGRESS, fix attempts move to header
Status: Accepted
Context: S-brief execution kept the brief LOCKED, so a crash mid-coding left half-written code invisible until the next `/ax-code` re-offered the brief as fresh; switching to full flow mid-flight also left the disposition of already-written code undefined.
The fix-attempt counter was persisted as a trailing line at the end of the brief file, inside the final `## ADR Needed` section, and ADR-0020 still described S reporting as chat-only.
Decision: Briefs gain an `IN_PROGRESS` status (`LOCKED -> IN_PROGRESS -> READY_FOR_REVIEW`, or back to `LOCKED`); ax-code sets it when S execution starts, with no provenance marker, and crash re-entry uses a recovery prompt (resume / reset to LOCKED / stop). Switching to full flow returns the brief to LOCKED and records already-written files in a `**Partial code:**` header line for ax-plan to account for.
The fix-attempt counter becomes `**Fix attempts:** N/3` header metadata on S briefs only, replacing the trailing-line persistence in ax-code and ax-review.
Consequences:
- Half-written S code is visible in `discover` after a crash instead of masquerading as a fresh LOCKED brief.
- The brief status machine grows one state; routing stays in `axis.mjs` decision records.
- ADR-0020's chat-only reporting sentence is superseded for the counter's location; S baseline reporting stays in chat.
