# 0039: ax-plan ask names-only selection
Status: Accepted
Context: ADR-0034 made `axis.mjs` the single home of selection semantics, but shipped skill prose diverges on `ask` option text — `ax-plan` has asked `pool` paths names-only (cancel -> stop) since the 2026-12-25 DONE collapse plan,
while `ax-resolve`, `ax-code` and `ax-review` include `None—provide an exact path (Recommended)`; a generalized names-only statement in a 2026-12-26 DONE plan contradicts that shipped form.
Decision: `ask` option text stays skill-owned per skill — `ax-plan` asks `pool` paths names-only (cancel -> stop), the other three include the None option, ADR-0017's None rule remains scoped to `ax-code`/`ax-review`.
ADR-0034 CLI decision records (`action`, `pool`) and selection semantics are unchanged.
Consequences:
- Any future move to one uniform ask form supersedes this ADR.
- The asymmetry is now pinned in tests so drift fails loudly.
- No skill behavior changes in this decision.
