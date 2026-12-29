# 0044: Fan-out inspection and capability-based host portability
Status: Accepted
Context: Resolve step-2 audit and round-1 plan review delegate one monolithic inspection, serializing independent checks and hiding host capability assumptions; parallel subagents and model overrides exist only on some hosts.
The alternative is keeping single-subagent inspection, which is simpler but slower and ties skill behavior to whatever one host supports today.
Decision: Split `ax-resolve` step-2 audit into 2 fresh subagents (zero-context+scope/AC vs codebase reality+tests/ADR/review bases) and `ax-review` round-1 plan inspection into 3 fresh subagents (plan fidelity+AC, correctness+security/perf, tests/naming+ADR/constraints); every spawn is fresh per brief, findings and per-repo/source records merge into one mandatory inspection record, and only a failed group retries.
Hosts without parallel subagents run the same groups sequentially; `shared.md` adds a capability-based host note (subagent, parallel subagents, model override, native question tool, slash commands are optional and degrade gracefully), and model routing stays out of scope.
Consequences:
- Inspection records become merged records with per-group source results; missing or short group records keep existing incomplete/fallback flow.
- Round-1 plan review and resolve audit remain mandatory; inline exceptions (Audit again, other fix-loop inline re-reviews) are unchanged.
- Host capability logic stays prose-capability based; no new flags, CLI commands, or state fields.
- Tests pin fan-out grouping, merged-record/retry/sequential rules, and capability-note wording; README/EN-TR guides describe degradation.
