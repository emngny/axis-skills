---
name: ax-fix
description: Apply a trivial fix (<=3 files, <=4 steps) with verification and no brief or plan. Use when trivial and risk-free. Do NOT use when >3 files, >4 steps, new tests, or security, auth, data, schema, or public API (use ax-grill).
---

# Skill: ax-fix (Trivial Fast Path)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Objective
- Apply the trivial fix per Hard Gates scope (`/ax-fix`) with verification and without brief, plan, review artifact, or `axis.mjs` writes.
- No AXIS init is required.

## Hard Gates
- Two-tier trivial scope: files>=1 required; Tier A iff files<=1 AND steps<=2; Tier B iff (files<=3 AND steps<=4) AND NOT Tier A; Else (files>3 OR steps>4) -> `ax-grill`; 0 files -> `ax-grill`.
- "Edit steps" = discrete edit operations in workflow step 2; verification retries (step 3, at most 3 fix attempts) do NOT count toward the step ceiling.
- Both tiers: no new test needed, no security, auth, data-loss/schema, or public-API impact.
- Tier B requires a runnable verification command; no command found -> load `ax-grill` per `../ax-init/shared.md` §Skill loading and stop without editing.
- Ambiguous, risky, out-of-scope, or new-test work -> load `ax-grill` per `../ax-init/shared.md` §Skill loading and stop without editing.
- Any stop path (mid-edit growth — extra file, new-test need, risk category, or exceeding tier ceilings — or verification exhausted in step 3 after 3 attempts) -> stop, leave working tree as-is, and NEVER auto-revert.
- Every stop path: make no commit and no push on stop (stored commit preferences do not apply to a stopped tier); commit preferences apply only after successful verification.
- Mid-edit stop handoff: report changed files + blocker, load `ax-grill` in this same chat per `../ax-init/shared.md` §Skill loading with the stop report as context, then end the ax-fix turn.
- Explicit `/ax-fix` call is consent: never ask a pre-edit approval question.
- NEVER write or modify briefs, plans, review artifacts, preferences, or `axis.mjs` state.
- NEVER auto-revert on failure.
- Read `.axis/context.md` when present for Test/Lint Commands and Preferences; otherwise detect the repo check command from manifests or README.
- Stored Preferences apply unasked (`Preference applied: <key>=<value>`); never write preferences.

## Workflow
1. Scope gate: confirm Hard Gates tier (Tier A or Tier B) and no risk category; Tier B with no runnable verification command or any out-of-scope/risky/ambiguous work -> route to `ax-grill` before editing.
2. Edit within tier ceilings: Tier A one file and at most two discrete edit steps; Tier B at most three files and at most four discrete edit steps.
3. Verify with the targeted test/lint command; on failure retry with at most 3 fix attempts total, then stop (make no commit and no push) and report error output + diff.
4. Tier A no runnable check command -> inspect the diff and report `no verification command found`; Tier B never reaches this step (no command -> ax-grill at scope gate).
5. Completion: summarize changed files, verification command + exit status, commit result, and `push=<ok|skipped|failed: reason>` when a push was attempted or guard-skipped. Tier B summary also states the diff was self-reviewed (checked against intent). Summary target: <=120 words (soft).
6. Stored `commit` preference applies only after successful verification and when present: `never` -> no commit; `commit` -> commit; `commit-push` -> commit and push; absent/ask -> leave working tree, no prompt.
7. Only when a push would otherwise occur (commit-push): default-branch guard precedes stored `push-default-branch`: default branch = `main`, `master`, or matches `origin/HEAD`.
   Stored `blocked` -> skip push on default branch, keep commit, report `push=skipped: default branch preference`.
   Absent/`ask` (`push-default-branch=ask`)/unknown/legacy `allowed` on default branch -> ask `Keep local commit only (Recommended)` / `Push to <branch> anyway (this once)`; keep/unanswered -> skip push, report `push=skipped: default branch`.
   No question tool -> plain-text options; unanswered -> keep local, report `push=skipped: default branch`.
   No `origin` or detached HEAD -> skip push, keep commit, report `push=skipped: no origin/detached`.

## Subagents
- DELEGATE token-heavy read/search/verification tasks (broad exploration, verbose test/diff analysis) to a subagent if the host supports it.
  - Instruct the subagent to return only a concise summary (file paths, symbols, findings). Caveman-style per shared §Subagent sessions.
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
