# 0025: Return to Calling Skill After Auto ax-init
Status: Accepted
Context: ADR-0019 lets workflow skills auto-load `ax-init` when `.axis/context.md` or `.axis/axis.mjs` is missing, but ax-init's Step 10 handoff always offered `ax-grill`, even mid-flow in `ax-plan`/`ax-resolve`/`ax-code`/`ax-review` — accepting the recommended option silently diverted the user into a fresh grill job and dropped the calling skill's in-flight selection.
Decision: Step 10 becomes caller-aware: when ax-init was auto-invoked by a known calling skill, offer `Continue with <caller> in this chat (Recommended)` first (reload that skill via the `skill` tool so it re-runs Locate/selection with now-present files), plus `Continue with ax-grill in this chat` and `Stop here`; when the caller is not determinable, ask which workflow skill to continue with before reloading. Direct user invocation of ax-init keeps the ax-grill default. This amends ADR-0019's routing implication only; its auto-invocation and confirmation-gate behavior is unchanged.
Consequences:
- Auto-init recovery returns the user to the workflow they were already in; explicit selections already given in the chat survive the reload.
- Fresh-workspace zero-match init still works: the reloaded caller proceeds and stops by its own rules if no artifacts exist yet.
- Worst case (caller lost to compaction) costs one clarifying question instead of a silent wrong-skill diversion.
