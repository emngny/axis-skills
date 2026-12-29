# 0041: Compact self-sufficient skills with shared single source and soft token budgets
Status: Accepted
Context: Skills hard-stop when `references/detail.md` is missing and repeat 36% of their SKILL.md lines (Locate/Mini-Locate, sync gate, precedence, session reuse), so hosts that preload or copy only SKILL.md break while every load pays duplicated prompt tokens.
The alternative is keeping lazy detail-only loading and literal dedup pins, which keeps per-file size small but couples reliability to one verified host and leaves no signal when artifacts grow unbounded.
Decision: Every detail-bearing SKILL.md carries a compact core-rules summary so a missing/unreadable `detail.md` warns (`detail.md missing; using compact rules`) and continues instead of stopping; `detail.md` stays optional depth.
Shared rules live once in `shared.md`; each SKILL.md keeps only a short pointer plus a 1-2 line compact fallback when `shared.md` is unavailable, and `axis.mjs status` appends per root brief/plan `[N words, ~M tok]` (words * 1.3, rounded) with `over brief target` above 700 words and `over plan target` above 1800 words.
Consequences:
- Hosts that load only SKILL.md complete the flow with compact rules; detail.md and shared.md remain depth, so full prose is not guaranteed in a prompt.
- Soft budgets warn only: briefs >700 words and plans >1800 words are flagged in `status`, reviews target <=500 words and fix summaries <=120 words in skill prose; nothing is blocked.
- Tests that pinned the missing-detail stop clause and verbatim duplicated shared blocks must be rewritten to pin compact fallback behavior and token budgets.
- README, EN/TR guides, glossary, and the six detail-bearing skills need matching updates; `ax-fix` stays self-contained and only gains the fix-summary budget line.
