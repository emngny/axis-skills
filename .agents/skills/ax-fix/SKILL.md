---
name: ax-fix
description: Apply a one-file, at most two-step trivial fix with verification and no brief or plan. Use when scope is one file with no security, auth, data, schema, or public API impact. Do NOT use when >1 file, >2 steps, new tests, or security, auth, data, schema, or public API (use ax-grill).
---

# Skill: ax-fix (Trivial Fast Path)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Objective
- Apply the trivial fix per Hard Gates scope (`/ax-fix`) with verification and without brief, plan, review artifact, or `axis.mjs` writes.
- No AXIS init is required.

## Hard Gates
- Trivial scope = <=1 file, <=2 edit steps, no new test needed, no security, auth, data-loss/schema, or public-API impact.
- Ambiguous, risky, out-of-scope, or new-test work -> load `ax-grill` per `../ax-init/shared.md` §Skill loading and stop without editing.
- Explicit `/ax-fix` call is consent: never ask a pre-edit approval question.
- NEVER write or modify briefs, plans, review artifacts, preferences, or `axis.mjs` state.
- NEVER auto-revert on failure.
- Read `.axis/context.md` when present for Test/Lint Commands and Preferences; otherwise detect the repo check command from manifests or README.
- Stored Preferences apply unasked (`Preference applied: <key>=<value>`); never write preferences.

## Workflow
1. Scope gate: confirm Hard Gates trivial scope and no risk category; otherwise route to `ax-grill` before editing.
2. Edit the single file with at most two discrete edit steps.
3. Verify with the targeted test/lint command; on failure retry with at most 3 fix attempts total, then stop and report error output + diff.
4. No runnable check command -> inspect the diff and report `no verification command found`.
5. Completion: summarize changed file, verification command + exit status, and commit result. Summary target: <=120 words (soft).
6. Stored `commit` preference applies only when present: `never` -> no commit; `commit` -> commit; `commit-push` -> commit and push; absent/ask -> leave working tree, no prompt.
7. Honor `push-default-branch=ask`: ask before pushing the default branch.

## Subagents
- DELEGATE token-heavy read/search/verification tasks (broad exploration, verbose test/diff analysis) to a subagent if the host supports it.
  - Instruct the subagent to return only a concise summary (file paths, symbols, findings). Caveman-style per shared §Subagent sessions.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
