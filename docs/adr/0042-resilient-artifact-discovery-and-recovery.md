# 0042: Resilient artifact discovery and recovery with adr-refresh
Status: Accepted
Context: Strict dated-name regexes hide broken or suffix-less work files (for example `02-2026-12-27-topic-freshplan.md`), `next --json` returns only one record, invalid explicit selections offer no candidates, and stale ADR indexes require manual context edits.
The alternative is keeping strict-only discovery and silent-stops, which is simpler but leaves real artifacts invisible and makes recovery depend on lucky re-runs or hand edits.
Decision: Treat `01-YYYY-MM-DD-*.md` as a brief and `02-YYYY-MM-DD-*.md` as a plan with any suffix (no rename), keep strict-only `01-`/`02-` files without a date rejected, and have `next --json` emit all winning-tier `records[]` alongside `next`.
Invalid explicit selection still stops per ADR-0006 but returns `candidates[]` closest matches plus `route`; add `adr-refresh <axis_root>` to rebuild the `## ADR Index` section atomically from `docs/adr/NNNN-*.md` with `shared.md` running it when stale.
Consequences:
- Loose dated files remain visible and state-read by status/discover/select/next/archive; date checks still parse the date segment. Dated entries whose Status lines are unreadable (duplicate Status) are skipped during discover scan and surfaced as `UNREADABLE_ENTRY` records instead of aborting discovery.
- `select` gains `candidates[]`; `next --json` gains `records[]`; existing fields remain compatible.
- `adr-refresh` preserves all bytes outside the `## ADR Index` section and creates the section at file end if absent.
- Tests move from positional/literal pins to structural tokens and CLI behavior where practical while keeping safety and negative pins.
