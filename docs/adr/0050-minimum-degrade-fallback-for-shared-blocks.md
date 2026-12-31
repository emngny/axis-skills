# 0050: Narrow embedded fallbacks to minimum degrade
Status: Accepted
Context: ADR-0029/0041 prescribed a short pointer plus a 1-2 line compact fallback in each SKILL.md, but embedded Locate and Sync gate copies grew to several dense lines per skill and repeat across five skills.
Council review found token savings from returning to a minimum degrade fallback, trading away full standalone fidelity when shared.md is missing.
Decision: Locate, Sync gate, and update-notice text live once in ax-init/shared.md; each affected SKILL.md keeps only a pointer, warn strings, and a minimum degrade fallback (warn and continue, no update notice).
Test pins become structural for pointers/warns while minimum fallback lines stay byte-pinned.
Consequences:
- Per-load token cost drops in the five detail-bearing skills after ax-grill.
- Standalone single-skill installs without shared.md lose update-notice and full sync fidelity; basic locate/continue flow survives.
- ADR-0029/0041 fallback-preservation provisions are narrowed, not revoked.
