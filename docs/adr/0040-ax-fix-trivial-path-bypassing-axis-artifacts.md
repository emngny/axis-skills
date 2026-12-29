# 0040: Add ax-fix trivial path bypassing AXIS artifacts
Status: Accepted
Context: Every AXIS job creates a dated brief and walks five stages, so a one-file two-step edit pays interrogation, planning, resolution, review, and test-pin maintenance; users who want the pipeline to flow skip the skill set entirely for small work.
The risk is that a silent bypass would skip verification or let security, data, schema, and public-API changes slip through without the normal gates.
Decision: Add a standalone `ax-fix` skill invoked as `/ax-fix` for work limited to one file and at most two edit steps with no security, auth, data, schema, or public-API impact and no new test requirement; it applies the change, runs a targeted verification command up to three attempts, reports evidence, and routes anything larger or riskier to `ax-grill` before editing.
`ax-fix` needs no AXIS init and writes no brief, plan, or review artifact; it reads `.axis/context.md` when present, uses stored `commit` preferences only when present, and init defaults become `axis-sync: update` and `auto-continue: on` for new workspaces.
Consequences:
- The set gains a seventh skill directory and a documented trivial path; README, EN/TR guides, and tests pinning six skills must be updated.
- Trivial edits no longer leave an AXIS artifact trail; audit relies on Git history and the fix summary.
- Risk or scope overflow routes to `ax-grill` with no partial edit, preserving the quality gates for non-trivial work.
- Defaults-first init removes recurring sync and continuation prompts for new workspaces while existing preferences stay untouched.
