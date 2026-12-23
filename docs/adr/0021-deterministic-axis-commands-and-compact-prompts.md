# 0021: Deterministic axis.mjs Commands and Compact Skill Prompts
Status: Accepted
Context: `ax-review` has grown to ~23 KB with deeply nested branching in Step 2 and Step 6, and skills repeat deterministic `Depends-On` cycle checks, candidate discovery, and `axis.mjs` sync comparisons in prompt prose. `Locate AXIS` must run before `.axis/axis.mjs` is known and is pinned verbatim by tests across five skills.
Decision: Add plain-text `discover`, `check-deps`, and `sync` subcommands to `axis.mjs` so deterministic checks move out of prompt prose while keeping zero external dependencies. Compress `Locate AXIS` prose identically across the five skills without introducing a script/shared-file dependency, convert `ax-review` Step 2 and Step 6 into compact decision tables preserving test-pinned phrases, and keep `S (approved exception)` unchanged for backwards compatibility.
Consequences:
- Candidate discovery, `Depends-On` validation/cycle detection, and normalized `axis.mjs` sync comparisons become deterministic, testable Node.js code instead of fragile LLM prose.
- `Locate AXIS` remains self-contained and works before any workspace `.axis/axis.mjs` exists, while staying smaller per skill load.
- `S (approved exception)` continues to work with existing archives, guides, and tests without a breaking metadata migration.
- Sub-plans can ship `axis.mjs` commands, `ax-review` decision tables, and `Locate AXIS` compression independently in `Depends-On` order.
