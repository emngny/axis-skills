---
name: ax-review
description: Review repository changes against their execution plan and brief criteria. Use when user asks to review, audit, or check changes before shipping.
---

# Skill: ax-review (Diff & Plan Audit)

## Locate AXIS
- Read and apply `_shared/locate.md` beside this skill's directory (`<skills-root>/_shared/locate.md`) for root selection, context/glossary reading, ADR selection, and `<work_dir>` resolution.
- Missing `_shared/locate.md` -> stop, report exact expected path, never substitute a remembered copy.

## Objective
Perform a high-signal code review of current changes against the selected plan and project constraints.

## Artifact Identity
- Resolve a selected plan path only when explicitly selected for this current job and it exists inside resolved `<work_dir>`. If an explicit selection is invalid (missing, or outside resolved `<work_dir>`), stop and report it; never fall back to listing candidates. Otherwise enumerate dated plan candidates (`02-YYYY-MM-DD-<topic>-plan.md`, `02-YYYY-MM-DD-<topic>-<subtopic>-plan.md`), offering only plans whose `**Status:**` is `READY_FOR_REVIEW` (plans in `READY`, `IN_PROGRESS`, or `DONE` are skipped unless explicitly selected). Preserve resolved absolute paths. Auto-select only one candidate; for multiple candidates ask via native question tool, show every exact path, and include `None—provide an exact path (Recommended)`. Never choose by date or mix jobs. If the native artifact-selection question is canceled, stop: select no candidate, do not treat candidates as absent, and modify no files. When enumeration finds zero reviewable plans but at least one plan exists, print each enumerated plan's exact resolved path with its `**Status:**` value and route by status — `READY`/`IN_PROGRESS` → `/ax-code`, `DRAFT` → `/ax-resolve`, `DONE` → `/ax-grill` for a new job — then stop; explicitly selecting a non-reviewable plan routes by the same mapping and stops without starting a review. When enumeration finds zero plan candidates, first check dated brief candidates; if none exist, stop and direct the user to `/ax-grill`, otherwise direct the user to `/ax-plan`. Explicitly selected LOCKED S brief with Implementation Steps is reviewable; invalid selection -> stop, report exact path.
- Use the selected plan path for all review scope and handoff references. Read the linked brief in full for the step 4 Acceptance Criteria audit; plan remains primary scope source. Do not rename or delete artifacts.

## Hard Gates
- NEVER comment on formatting, whitespace, or lintable style issues.
- NEVER modify code during review unless the user explicitly chooses to apply fixes at handoff.
- ALWAYS DELEGATE the step 3 inspection — the review itself, every change source in every affected repository — to a subagent, regardless of change size; NEVER inspect inline as a substitute and NEVER waive step 3. Instruct the subagent to return only concrete findings with `file:line` plus an inspection record listing each repository/source inspected, its result, and any failed check (exact command, exit status, error). Instruct the subagent with the brief path: audit every brief Acceptance Criterion; uncovered/failed AC -> HIGH. Follow-up read/search/verification tasks (affected call-site checks, test coverage checks) likewise go to a subagent. NEVER declare `PASSED` or set `DONE` without that subagent inspection record; if no subagent is available or returns no record, report `REVIEW INCOMPLETE`. Host without a subagent tool -> inspect inline yourself; inspection record remains mandatory; record absent -> REVIEW INCOMPLETE.
- ALWAYS ask user questions (including handoff) via the host's native question tool as multiple-choice options, with exactly one marked `(Recommended)`. Fall back to plain text only if no such tool exists.
- After `Locate AXIS`, apply `Artifact Identity`; if no plan exists, follow its prerequisite or selection blocker. Never use fixed legacy paths in place of resolved artifact paths.

## Workflow
1. **Load Inputs & Scope:** Apply `Locate AXIS` and `Artifact Identity`. Read the linked brief in full for the step 4 Acceptance Criteria audit; read only the selected plan and selected AXIS context, glossary, and ADRs. Cross-check task scope against `Repository Review Bases`; map each planned path to its Git root. S scope: File Map equivalent = target files listed in brief Implementation Steps; none listed -> REVIEW INCOMPLETE, confirm scope. If an affected repository is missing, a path maps ambiguously, or the plan has no repository rows, mark the review incomplete and ask the user to confirm scope.
2. **Choose and Verify Base Per Repository:**
   - Scope selection gate, per affected repository: compute in-scope dirty paths from the plan File Map via git diff --cached --name-only, git diff --name-only, git ls-files --others --exclude-standard, each scoped to File Map paths. Any dirty in-scope path -> ask via native question tool: Review working-tree changes only (Recommended) / Review committed changes since base. No dirty in-scope path -> continue with branch-base flow below unchanged. Record the choice as review_scope for this run; re-runs from step 2 reuse it without asking. Scope question canceled -> stop, report REVIEW INCOMPLETE, never PASS.
   - review_scope = working-tree: skip all base verification below (show-ref, cat-file, merge-base, committed comparison); inspect staged, unstaged, untracked whole tree per step 3; committed source excluded. Skipped base checks are complete under this scope, never REVIEW INCOMPLETE.
   - review_scope = committed: existing branch-base flow below applies unchanged, including ADR 0004 derivation.
   - Run Git commands inside affected repository (for example, `git -C <repo> ...`); retain exit status and error. Never pipe away status.
   - Use repository's plan entry. Accept branches only as fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>` refs.
   - **Full branch review:** When the user selects full branch review, a present `Branch:` row other than `Unknown—ask at review` is used as-is; skip derivation.
   - Treat `Unknown—ask at review` as absent; derive and offer default branch as recommended. Ask exact ref only if derivation chain fails.
   - Resolve `refs/remotes/origin/HEAD` with `git symbolic-ref -q refs/remotes/origin/HEAD` to a branch name.
   - Prefer existing `refs/heads/<branch>`; otherwise use `refs/remotes/origin/<branch>`.
   - If origin/HEAD does not resolve or derived ref fails checks below, fall back to `refs/heads/main`; if that fails, ask exact default branch ref.
   - Verify namespace first: `git show-ref --verify --quiet <ref>` must succeed; `git cat-file -t <ref>` must print exactly `commit`.
   - These checks reject tag refs and commit IDs, even when their names resolve to commits.
   - Set base to `git merge-base <ref> HEAD`; compare committed changes with `git diff <merge-base> HEAD`, using resulting merge-base commit ID.
   - Review committed `<merge-base>..HEAD` plus staged, unstaged, and untracked changes in every affected repository.
   - For `Commit: <full-object-id>`, run `git rev-parse --show-object-format`; accept only `sha1` or `sha256`.
   - Require full object ID to contain only hexadecimal digits: exactly 40 characters for sha1 or 64 for sha256.
   - Require `git cat-file -t <full-object-id>` to print exactly `commit`; compare with `git diff <full-object-id> HEAD` to keep named commit as exact base.
   - Reject abbreviations, malformed IDs, and non-commit objects; ask user for valid full commit object ID.
   - **Root-commit exception:** Use only when `git rev-parse --verify --quiet HEAD^` exits nonzero and user explicitly selects exception.
   - Compute empty tree at runtime; never hardcode it. Run shell-appropriate form in repository; it uses repository's object format:
     - PowerShell: `$null | git hash-object -t tree --stdin`
     - cmd: `git hash-object -t tree --stdin < NUL`
     - POSIX: `git hash-object -t tree --stdin < /dev/null`
   - Verify `git cat-file -t <empty-tree>` prints `tree`; compare with `git diff <empty-tree> HEAD`. Never use exception when parent exists.
   - If base is unknown, missing, invalid, or ambiguous, ask for exact branch ref or full commit object ID. Do not infer target or invent history.
   - Any failed required Git command, including ref/object verification, `merge-base`, or committed comparison, makes repository incomplete.
   - Record repository, exact command, exit status, and error; never treat failed output as empty comparison.
   - Continue reviewing other repositories and remaining available sources.
   - No Git command is optional. Treat check as optional only when explicitly labeled optional with expected result.
   - Never claim `PASSED` while any affected repository or required check is incomplete.
3. **Inspect Every Change Source Separately** in every affected repository, delegated to a subagent per Hard Gates (never inline):
    - Committed: inspect the verified base-to-`HEAD` comparison above.
    - Staged: inspect `git diff --cached`.
    - Unstaged tracked: inspect `git diff`.
    - Untracked non-ignored: list with `git ls-files --others --exclude-standard` and read each listed file directly. If an entry is a directory or cannot be read, record the repository, entry, and error; mark that repository incomplete, continue with remaining entries and repositories, and do not count that entry as inspected. Never stage files or otherwise change Git state.
    - Treat every listed collection command as required. A nonzero exit status is a failed check, not an empty source; record repository, exact command, exit status, and error, and mark that repository incomplete. Continue with other repositories and remaining sources. Keep sources separate. If all sources across scope contain no inspectable changes, report `REVIEW INCOMPLETE`, not `PASSED`, and ask the user to confirm scope or comparison base.
    - On user correction or retry, rerun all previously failed required checks. Successful completion requires every prior failure to succeed and every change source in every affected repository to be inspected. Report `PASSED` only when scope, bases, checks, and inspectable changes are complete and no findings remain.
4. **Audit 5 Dimensions:**
   - **Plan Fidelity:** Missing steps, wrong error codes, or unauthorized scope creep.
   - **Brief Acceptance Criteria:** audit every brief Acceptance Criterion against changes; uncovered or failed AC -> HIGH finding.
   - **Correctness:** Logic bugs, race conditions, null/boundary failures.
   - **Security & Perf:** Injection, auth/data leaks, N+1 queries, unnecessary allocations.
   - **Tests & Naming:** Missing edge-case assertions in unit tests; terms violating `GLOSSARY.md`.
    - **ADR & Constraints:** Violations of `<axis_root>/.axis/context.md` or `<axis_root>/docs/adr/`. Also flag stale `context.md` facts (Stack & Versions, Directory Map, Test/Lint Commands) contradicted by the changes as `LOW` `context.md drift`; never edit the file.
5. **Report:**
   - Output only actionable findings grouped by severity:
     - `CRITICAL`: bugs, security, or data loss.
     - `HIGH`: plan deviation, broken edge cases, or missing unit tests.
     - `MEDIUM`: performance, maintainability, or glossary violation.
     - `LOW`: minor cleanup.
   - Omit empty tiers. Format each finding as `- \`file:line\` — issue + 1-line fix`.
   - `PASSED` requires the subagent's completed inspection record listing each repository/source inspected and its result; if absent (including when no subagent was launched), report `REVIEW INCOMPLETE`.
   - Output `PASSED: Ready to ship.` only when scope and every base are complete, inspectable changes exist, and no findings remain.
   - On PASSED, run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> DONE` only when prior `**Status:**` is `READY_FOR_REVIEW`. Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - After setting the reviewed plan DONE, resolve its brief via `**Brief:**` and read brief `**Status:**`/`**Plan:**` metadata lines; if every `**Plan:**` line resolves in `<work_dir>` to a plan with `**Status:** DONE`, run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> DONE`; else leave brief unchanged. Rollup applies only when prior plan status was `READY_FOR_REVIEW`; a LOW-only Finish DONE transition rolls up too. Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - Archive ordering: first check every archive destination absent (collision -> stop before any status change, statuses unchanged, never overwrite); then apply DONE transitions; only after successful DONE+rollup move brief file and every `**Plan:**`-listed plan file to `<work_dir>/archive/` (applies on PASSED DONE and LOW-only Finish DONE alike). Archived artifacts are terminal records: enumeration/selection covers `<work_dir>` root only, `archive/` excluded; archived brief/plans are never offered or selected.
   - S brief PASSED: prior brief `**Status:** LOCKED` -> run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> DONE` (zero Plan lines case); archive bullet applies to brief alone.
   - If prior status is `DONE`, leave it unchanged and output `PASSED: status already DONE.` instead of `PASSED: Ready to ship.`
   - For any other prior status (`READY`, `IN_PROGRESS`, missing, or unrecognized), leave it unchanged and output `PASSED: DONE not set — prior status is not READY_FOR_REVIEW.` instead.
   - Never set `DONE` on incomplete or failed review.
   - If review is complete, has only `LOW` findings, and user chooses `Finish review` in step 6, run `set-status` DONE on the reviewed plan only if prior status is `READY_FOR_REVIEW`. Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - Otherwise leave status unchanged and apply result-line rules above; keep LOW findings in report. `MEDIUM` or higher never sets `DONE`.
   - If scope/base is incomplete, report `REVIEW INCOMPLETE` with missing information; ask via native question tool to confirm repository scope or provide exact base.
   - Do not say `PASSED` for incomplete scope/base.
6. **Handoff:**
   - If inspection flagged stale context facts, ask via native question tool showing exact proposed context.md diff lines; options `Update context.md (Recommended)`, `Leave unchanged`; approved -> edit context.md (only exception to never-edit rule), rejected -> untouched.
   - After complete review, ask via native question tool: *"Review complete. Next step?"*
   - Mark exactly one option `(Recommended)`: any CRITICAL/HIGH -> `Fix CRITICAL & HIGH issues`; else any MEDIUM (including with LOW) -> `Fix all findings`; else LOW-only or clean -> `Finish review`.
   - Offer exactly: `Fix CRITICAL & HIGH issues`, `Fix all findings`, `Finish review`.
   - On either fix option, fix covered findings in this session. Hard Gates exception: never modify code during review unless user explicitly chooses fixes at handoff.
   - Record pre-loop `**Status:**` and whether `**Implementation started from:** READY` marker is present; run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> IN_PROGRESS`, never add marker during review. Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - Apply fixes and re-run every plan verification command.
   - If all pass and pre-loop status was `READY_FOR_REVIEW` or `IN_PROGRESS` with marker, run `set-status` READY_FOR_REVIEW on the reviewed plan. Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - If pre-loop status was `READY`, run `set-status` READY on the reviewed plan; Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further. report that `/ax-code` is still required, and this loop must never set DONE.
   - If pre-loop status was `DONE`, run `set-status` DONE on the reviewed plan. Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further.
   - For any other pre-loop status, run `set-status` with the recorded value on the reviewed plan; Script missing or exit nonzero -> stop, report exact path/command/exit, edit nothing further. if missing, leave `IN_PROGRESS` and report.
   - If any verification fails, restore nothing: leave `IN_PROGRESS`, report failure, and do not re-run review for a DONE decision.
   - Restored `READY_FOR_REVIEW` -> re-run review from step 2 same run, already-selected plan, reusing stored `review_scope` without re-asking the scope question; apply step 5 DONE gate using exit status as prior status.
   - Restored status not `READY_FOR_REVIEW` -> skip re-review; report fixes applied, verification result, not re-reviewed, restored status.
   - Ask handoff again if findings remain, then STOP.
   - `Finish review` chosen and reviewed plan transitioned to `DONE` in this review: prior status was `READY_FOR_REVIEW` AND resulting status is `DONE` after step 5 (step 5 PASSED set `DONE`, or LOW-only Finish set `DONE` per below): if any affected repository has committable in-scope changes, ask via native question tool *"Plan is DONE. Commit changes?"* with exactly `Commit (Recommended)`, `Commit & Push`, `Do nothing`. No committable change in any repository -> do not ask; end. `Finish review` chosen without this transition (plan not `DONE` after step 5 because MEDIUM+ findings remain, or prior status was not `READY_FOR_REVIEW`, including prior-`DONE` re-review where status is already `DONE`) -> do not ask; end. Brief rollup already applied in step 5; never set brief DONE here.
   - In-scope paths per repository = union of `git -C <repo> diff --cached --name-only`, `git -C <repo> diff --name-only`, `git -C <repo> ls-files --others --exclude-standard`, filtered to plan File Map / reviewed paths. Plan artifact included only when `git -C <repo> ls-files --error-unmatch -- <plan-path>` exits 0.
   - `Commit` -> per affected repository with a non-empty in-scope path list; skip any repository whose in-scope path list is empty entirely (never run `git commit --` without paths), otherwise `git -C <repo> add -- <in-scope paths>` (needed for untracked; staged, unstaged, untracked plan-scope files; plan artifact only when tracked), then commit only in-scope paths with `git -C <repo> commit -m "<message>" -- <in-scope paths>` using a message drafted from plan title, so pre-staged out-of-scope files are not committed. Out-of-scope dirty files untouched, listed in report.
   - `Commit & Push` -> commit as above, then push: branch from `git -C <repo> branch --show-current` (empty = detached); remote check `git -C <repo> remote get-url origin`. No `origin` or detached -> skip push, keep commit, report reason. Else `git -C <repo> push origin <branch>`.
   - Any git failure (hook reject, non-fast-forward) -> keep `DONE` unchanged; report per repo `commit=<short-sha|none> push=<ok|skipped|failed: reason>`; continue remaining repositories.
   - `Do nothing` -> end without committing or pushing.
   - For LOW-only, set `DONE` only when prior status is `READY_FOR_REVIEW`, as defined in step 5.
   - For incomplete review, ask via native question tool for missing scope/base or required Git-check correction/retry.
   - Offer: `Provide missing scope/base or correct and rerun failed Git checks (Recommended)`, `Review working-tree changes only and keep status incomplete`, `Stop here`.
   - If user chooses working-tree-only: inspect staged, unstaged, and untracked changes; report findings; keep plan status unchanged (never DONE); STOP.
   - For either other incomplete option, STOP instead of offering complete-review options.
   - Keep review incomplete until all previously failed required checks succeed and all in-scope change sources are inspected.
