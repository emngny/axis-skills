# 0022: Routing Truth in axis.mjs Decision Record
Status: Accepted
Context: `axis.mjs` `discover`/`next` already classify entries (`READY_PLAN`, `BLOCKED_READY_PLAN`, `STALE_READY_PLAN`, `LOCKED_S_BRIEF`, `MARKERLESS_IN_PROGRESS`, `IN_PROGRESS_PLAN`) and bucket the next pick, yet `ax-code`, `ax-review`, `ax-plan`, and `ax-resolve` restate the same selection/routing rules in prose, so one workflow-state change fans out across script and four skills.
Decision: Make `axis.mjs` the sole routing truth: `discover --json` returns one decision record per entry and `next --json` returns the single picked decision, each carrying kind, eligibility, reason, and recommended next command, with all per-skill exceptions (invalid explicit selection, IN_PROGRESS resume marker, LOCKED S-brief eligibility, stale-plan warning) encoded in eligibility/reason. Keep default human-readable `discover`/`next` output unchanged, delete prose routing from the four skills, and replace prose-routing test pins with JSON contract assertions in the CLI tests.
Consequences:
- Routing/status changes land in one module; skills run the command and follow the decision, giving locality for maintainers and leverage across four call sites.
- Existing human output and ADR-0021 deterministic-command direction stay intact; reversal remains possible by dropping `--json` and restoring prose.
- `DISCOVER` prose pins in `tests/skills.test.mjs` are replaced by black-box JSON contract tests in `tests/axis.test.mjs`, so test upkeep concentrates at one interface.
