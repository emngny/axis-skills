# 0028: Persistent approval preferences in context.md
Status: Accepted
Context: Every AXIS skill re-asked the same approval decisions (sync updates, review scope, commit/push, handoffs, size triage) on every chat and run, because the only reuse (axis_root, sync pair, review_scope) lived in-chat or in-run; a small hotfix still hit six mandatory gates.
Init additionally asked for roughly six separate diff/location approvals, and no low-friction path existed for urgent small fixes.
Decision: Store durable user decisions in a `## Preferences` section of `.axis/context.md` (core set: axis.mjs sync update, review scope, commit, push-to-default-branch, auto-continue chain, grill size-triage default), written when the user picks a remember-variant answer or says to always do something; one-off answers never overwrite stored preferences.
Handoffs auto-continue only when the auto-continue preference says so; single-candidate selections auto-select with a chat notice (multi-match location choice still asks); ax-init bundles its writes into one diff approval.
Consequences:
- Repeated decisions are asked once, then honored across chats; users can reverse any preference by saying so.
- Gate count drops most on the S/hotfix path, which keeps its safety stops (boundary exceeded, blockers, recovery prompts).
- Preference lines are prose read by skills at Locate time, not routing truth; `axis.mjs` discover remains the sole routing source (ADR-0022).
