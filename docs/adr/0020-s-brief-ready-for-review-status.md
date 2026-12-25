# 0020: Introduce READY_FOR_REVIEW Stage for S Briefs
Status: Accepted
Context: Under ADR 0017, `S` briefs remained `LOCKED` through both `ax-code` and `ax-review`. As a result, unstarted `S` briefs and completed-but-unreviewed `S` briefs appeared in both candidate pools simultaneously.
Decision: Add `READY_FOR_REVIEW` to `TRANSITIONS.LOCKED` (`['PLANNED', 'READY_FOR_REVIEW', 'DONE']`, keeping `LOCKED -> DONE` backwards compatible). Have `ax-code` transition completed `S` briefs to `READY_FOR_REVIEW` after verification passes while discovering only `LOCKED` `S` briefs. Have `ax-review` discover and review only `READY_FOR_REVIEW` `S` briefs, routing explicitly selected `LOCKED` `S` briefs to `/ax-code`.
Consequences:
- `S` briefs without a passing verification (`LOCKED`, including pulled-back briefs) and implemented `S` briefs (`READY_FOR_REVIEW`) never collide across `ax-code` and `ax-review`.
- `LOCKED -> DONE` stays legal in `axis.mjs` for backwards compatibility with existing scripts and fixtures.
- `ax-code` adds one `axis.mjs set-status <selected brief path> READY_FOR_REVIEW` call on S completion; chat-only `Baseline:` / `Fix attempts: N/3` reporting remains unchanged. (Counter location superseded by ADR-0027: S-brief fix attempts live in the **Fix attempts:** header line; baseline reporting remains chat-only.)
