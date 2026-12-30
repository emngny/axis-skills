# 0047: Eval host token accounting
Status: Accepted
Context: ADR-0046 token estimates excluded `.axis/` and `.agents/`, so eval runs reported only a word-count estimate and never showed host-reported usage or the cost of the seeded skill environment.
The estimate also left cost truth ambiguous: a printed token number could be read as measured when it was only approximated from artifact text.
Decision: The ADR-0046 sentence "Token estimates exclude `.git/`, `.axis/`, and `.agents/`" is superseded only as the sole token accounting (the exclusion for `estTokens` itself is unchanged): rows gain `tokenSource`, `usageTokens` (from the operator wrapper's `eval-usage.json` when valid, else `null` with estimate fallback), and a separate `skillLoadTokens` for the pre-agent `.agents/skills/` snapshot, while `estTokens` formula and `.axis/.agents` exclusion stay unchanged.
Cost truth now depends on the host command honoring the `eval-usage.json` contract; the estimate fallback keeps old comparability when it does not.
Consequences:
- ADR-0046 file unchanged; only its token-estimate/exclusion sentence is superseded, and its symmetry clause (no mode is sabotaged, both modes share scoring) is retained unchanged.
- Printed estimate tokens carry a `~` marker and JSON rows carry `tokenSource: "estimate"`; host rows show `usageTokens` and `tokenSource: "host"`.
