# 0036: Remove byte budgets, superseding byte-budget provisions of ADR-0029/0034
Status: Accepted
Context: ADR-0029 introduced per-skill byte budgets and ADR-0034 kept them unchanged. Skills sat within bytes of their caps,
forcing telegraphic compression, while verbatim test pins tied to those budgets made every wording-only edit repin dozens of test lines without any behavior change.
Decision: Remove all byte budgets (`SKILL_BYTE_LIMITS`, `DEFAULT_SKILL_BYTE_LIMIT`, `findOversizedFileBytes`, and the per-test size caps) and the 800-character paragraph rule from `tests/lint-lines.mjs`. The 300-character line limit remains the only size rule.
This supersedes the byte-budget and shrink-only funding clauses of ADR-0029 and ADR-0034; every other provision of both records stands.
Consequences:
- Wording-only prose edits no longer break tests: skill and guide pins now assert structural tokens, headings, and CLI-contract strings, with behavior covered by `tests/axis.test.mjs`.
- Size growth is bounded by the 300-character line lint plus review, instead of per-file byte counts.
- Freed headroom removes the incentive for telegraphic compression; future decompression needs no cap repinning.
