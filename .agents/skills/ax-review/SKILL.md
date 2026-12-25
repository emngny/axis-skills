---
name: ax-review
description: Review repository changes against their execution plan and brief criteria. Use when user asks to review, audit, or check changes before shipping.
---

# Skill: ax-review (Diff & Plan Audit)

## Locate AXIS
- Collect `.axis/context.md` matches: current folder, every ancestor to filesystem root, immediate child Git repos (`.git` file/dir); deduplicate.
- 1 match -> `<axis_root>`. Multiple -> ask exact path, mark nearest-to-current-folder `(Recommended)` (self, ancestors upward, children); wait.
- `<axis_root>` already resolved earlier in this chat and still present -> reuse it; do not re-ask.
  Question canceled or dismissed -> stop: no location selected, modify no files. Zero matches -> load `ax-init` via the `skill` tool and initialize.
- Read `<axis_root>/.axis/context.md` and `<axis_root>/.axis/GLOSSARY.md`.
- ADRs: use `## ADR Index` in `context.md` (1 line/ADR: path — title [keywords]); read matching ADRs in full (when relevance is uncertain, read it).
- Missing index -> generate it on this call in memory from `docs/adr/NNNN-*.md`. If index line count differs from file count -> refresh (add missing, drop stale) before selecting. Malformed/missing file -> fall back to reading all ADRs.
- In memory only here: only `ax-init` creates the section; `ax-grill` (when recording an ADR) and `ax-code` (when creating a planned ADR) append to it (creating if absent), never rewriting existing lines.
- `Work Dir:`: preserve value (absolute as-is, relative from `<axis_root>`, absent -> `<axis_root>/.axis/work`) as `<work_dir>`.
- Stored **Brief:**/**Plan:** links are filenames only inside `<work_dir>` root; date/topic and inside-`<work_dir>` checks unchanged.

## Objective
Review current changes against the selected plan and project constraints.

## Artifact Identity
- Run `node <axis_root>/.axis/axis.mjs discover --json <work_dir>` once; nonzero exit -> stop, report exact command and stderr, never fall back to human lines.
- Explicit path missing/outside `<work_dir>` -> stop, report path; never candidate-listing fallback (ADR-0006). Explicit filename matching no record -> stop, report name and `no matching entry`; `eligible:false` -> report `reason` verbatim, never offer.
- Review pool = records with kind `READY_FOR_REVIEW_PLAN` or `READY_FOR_REVIEW_S_BRIEF` with `eligible:true`; present exact paths, auto-select one, multiple -> question tool (`None—provide an exact path (Recommended)`); cancel -> stop, modify no files.
- An explicit LOCKED S brief -> stop, route to `/ax-code` (record kind `LOCKED_S_BRIEF`).
- For an explicit selection: explicit READY_FOR_REVIEW S brief missing ## Implementation Steps -> stop, report exact path and missing section, route to `/ax-grill` (no status change); invalid selection -> stop, report exact path.
- Explicitly selected READY plan (`READY_PLAN`) -> inspection mode: Inspection mode: skip this handoff entirely; audit diff and brief normally, no status change/DONE/archive/fix-loop; `READY_FOR_REVIEW` records stay the pool.
- Non-reviewable explicit record -> route by kind/status to owning skill, stop.
- Zero reviewable records, other plan records exist -> blocked READY plans -> stop, report discover reason verbatim; else list exact paths with kinds and route by status (`READY`/`IN_PROGRESS` -> `/ax-code`, `DRAFT` -> `/ax-resolve`, `DONE` → `/ax-grill`).
- Zero reviewable records and zero plan records -> if dated brief records exist direct to `/ax-plan`, else `/ax-grill`.
- Linked brief read in full for step 4 AC audit (plan primary scope); never rename/delete artifacts.

## Hard Gates
- NEVER comment on formatting, whitespace, lintable style.
- NEVER modify code during review unless user explicitly chooses handoff fixes.
- ALWAYS DELEGATE step 3 inspection (when a subagent tool exists) to subagent; NEVER inspect inline or waive step 3.
- Exception: fix-loop re-reviews (Step 6, plan and S brief) run inline by the main agent; the devil's-advocate record rules below apply unchanged.
- Subagent returns `file:line` findings + per-repo/source record (result; failed: command, exit, error).
- Subagent gets brief path: audit every brief Acceptance Criterion; uncovered/failed AC -> HIGH (evidence=command+result in record -> covered); ## Test Waiver reason present -> missing-tests unreported
- Follow-up read/search/verify tasks (call-site, test coverage) -> subagent (when a subagent tool exists).
- NEVER declare `PASSED` or set `DONE` without that inspection record (subagent or inline); retry/fallback declined (`Stop here`) -> `REVIEW INCOMPLETE`.
  - Subagent error, timeout, incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`; inline fallback keeps devil's-advocate rules below mandatory.
- Host without a subagent tool -> inspect inline yourself; record mandatory; absent -> REVIEW INCOMPLETE.
  - Inline inspection is adversarial: before PASSED or DONE, record must contain a devil's-advocate section.
  - Count record lines with file:line + outcome (finding/clear); headings alone don't count.
  - At least 2 counted challenges, from 2 different categories: boundary value, error path, test gap, broken assumption, scope leak, fake-green test, missed change source.
  - Adversarial section missing or short -> REVIEW INCOMPLETE.
- ALWAYS ask via host native question tool, multiple-choice, one `(Recommended)`; plain text fallback only if no tool.
- Once per chat before `axis.mjs`, run `node <sibling-path> sync --diff <axis_root>/.axis/axis.mjs <sibling-path>` (`<sibling-path>` = `../ax-init/axis.mjs` relative to skill dir; skip silently if missing/unreadable; exit `0` = `MATCH`, no prompt/write; per unchanged pair).
  - Exit `3` -> short summary + `Update axis.mjs (Recommended)`, `Show diff`, `Keep existing` (`Show diff` prints unified diff, re-asks).
    - Update -> write sibling verbatim (error -> stop, report path/error); keep/unanswered -> use local copy. Earlier chat decision (same pair, unchanged) -> reuse, no re-prompt; pair changed -> re-ask.
- `axis.mjs` missing -> load `ax-init` via the `skill` tool to create it. Exit nonzero -> stop, report exact path/command/exit, edit nothing further.

## Workflow
1. **Load Inputs & Scope:** Apply `Locate AXIS` + `Artifact Identity`.
   - S scope: target files in brief Implementation Steps; none -> REVIEW INCOMPLETE. Repo missing/ambiguous -> ask scope.
2. **Choose and Verify Base Per Repository:**
   - Scope selection gate, per affected repository: `<pathspec>` = plan File Map paths (S briefs: Implementation Steps paths) minus transitive DONE Depends-On prereq File Map paths (read prereq plans' File Maps via their **Depends-On:** chain, checking **Status:** DONE, drop their paths;
     note exclusions in report, never scope creep).
   - Every collection and base-verification command in Steps 2-3 uses `-- <pathspec>`: git diff --cached --name-only, git diff --name-only, git ls-files --others --exclude-standard.
   | Condition | Action | Stored / Outcome |
   | :--- | :--- | :--- |
   | `Commit:` base recorded in plan | Skip scope prompt; review_scope = committed+working-tree (Commit base flow) | Record review_scope without asking. |
   | Dirty in-scope path | ask via native question tool: Full review (committed + working tree) (Recommended) / Review working-tree changes only (excludes committed changes). | Record choice as review_scope; step 2 re-runs reuse it without asking. |
   | Scope question canceled | Stop | Scope question canceled -> stop, report REVIEW INCOMPLETE, never PASS. |
   | No dirty in-scope path | Skip scope prompt | Branch-base flow below unchanged. |
   | review_scope = working-tree | review_scope = working-tree: skip all base verification below (show-ref, cat-file, merge-base, committed comparison) | Inspect staged, unstaged, untracked per step 3; committed excluded (note in report); never REVIEW INCOMPLETE. |
   | review_scope = committed+working-tree (Branch/Unknown base only; `Commit:` base -> Commit row below) | Branch-base flow below (incl. ADR 0004 derivation) | Review `<merge-base>..HEAD` + working tree. |
   | Unborn HEAD (`git rev-parse --verify -q HEAD` nonzero) | Committed source empty; skip base verification regardless of base row; keep working-tree sources | PASSED reachable. |
   - General: run Git in affected repo (`git -C <repo>`); retain exit status/error; never pipe away status; branches fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>`.
   - Failed required Git command -> repo incomplete (record repo/cmd/exit/error, never treat as empty, continue others); optional only when labeled with expected result; never claim `PASSED` while incomplete.
   | Base Type | Required Checks | On Failure |
   | :--- | :--- | :--- |
   | `Branch:` ≠ `Unknown—ask at review` (skip derivation) | `git show-ref --verify --quiet <ref>` && `git cat-file -t <ref>` === `commit`; `git merge-base <ref> HEAD`; `git diff <merge-base> HEAD -- <pathspec>` | Reject tag/non-commit; ask exact ref; never infer target/invent history. |
   | `Unknown—ask at review` (absent) | Derive + offer default branch recommended: `git symbolic-ref -q refs/remotes/origin/HEAD` -> prefer `refs/heads/<branch>`, else `refs/remotes/origin/<branch>`, else `refs/heads/main`; verify as `Branch:` above | Ask exact default branch ref only if chain fails; never infer target/invent history. |
   | `Commit: <full-object-id>` | `git rev-parse --show-object-format` (`sha1`=40 / `sha256`=64 hex); `git cat-file -t <id>` === `commit`; `git diff <id> HEAD -- <pathspec>` | Reject abbreviations/malformed/non-commit; ask full commit ID; never infer target/invent history. |
   | Root-commit exception (`git rev-parse --verify --quiet HEAD^` nonzero + user explicitly selects) | Empty tree at runtime, never hardcoded (PS: `$null \| git hash-object -t tree --stdin`, cmd: `< NUL`, POSIX: `< /dev/null`); `cat-file -t` === `tree`; `git diff <empty-tree> HEAD -- <pathspec>` | Never use when parent exists. |
3. **Inspect Every Change Source Separately** in every affected repo (never inline, except fix-loop re-reviews per the Hard Gates exception):
   - Committed (`git diff <base> HEAD -- <pathspec>`; unborn HEAD -> committed source empty, committed diff skipped), Staged (`git diff --cached -- <pathspec>`), Unstaged (`git diff -- <pathspec>`).
   - Untracked (`git ls-files --others --exclude-standard -- <pathspec>`; read each file; directory/unreadable -> repo incomplete; never stage).
   - Every command required (except unborn-HEAD committed diff); nonzero = failed check (per Step 2 general rule). No inspectable changes -> `REVIEW INCOMPLETE`; ask scope/base.
4. **Audit 6 Dimensions:**
   - **Plan Fidelity:** Missing steps, wrong error codes, scope creep.
   - **Brief Acceptance Criteria:** audit every brief Acceptance Criterion; uncovered or failed AC -> HIGH finding (evidence=command+result in record -> covered).
   - **Correctness:** Logic bugs, races, null/boundary failures.
   - **Security & Perf:** Injection, auth/data leaks, N+1, wasted allocations.
   - **Tests & Naming:** Missing edge-case assertions (waived-Test-Waiver absence is not a finding); `GLOSSARY.md` violations.
   - **ADR & Constraints:** Violations of `context.md` or `docs/adr/`. Flag contradicted `context.md` facts as `LOW` `context.md drift`; never edit.
5. **Report:**
   - Output only actionable findings by severity: `CRITICAL` bugs/security/data loss; `HIGH` plan deviation/broken edge cases/missing unit tests (waived brief: missing-unit-tests HIGH suppressed); `MEDIUM` performance/maintainability/glossary violation; `LOW` minor cleanup.
   - Omit empty tiers. Each finding: `- \`file:line\` — issue + 1-line fix`.
   - `PASSED: Ready to ship.` only when scope+bases complete, inspectable changes, no findings remain (waived-Test-Waiver absence is not a finding).
   - Complete on `PASSED`, LOW-only `Finish review`, or waived `Finish review (waive MEDIUM)` / `Finish review (waive HIGH)` (no CRITICAL; `CRITICAL` never DONE; waived listed in report, no plain `PASSED`) when prior `**Status:**` is `READY_FOR_REVIEW`:
     - Run `node <axis_root>/.axis/axis.mjs complete --dry-run <selected plan or S-brief path>`.
     - Then run `node <axis_root>/.axis/axis.mjs complete <selected plan or S-brief path>`.
   - Prior `DONE` -> unchanged; output `PASSED: status already DONE. Next step for new work: /ax-grill.`
   - Other status -> output `PASSED: DONE not set — prior status is not READY_FOR_REVIEW.`; route by status: READY/IN_PROGRESS -> `/ax-code`, DRAFT -> `/ax-resolve`, missing/unrecognized -> report exact status, direct to owning skill.
   - Never set `DONE` on incomplete/failed review; scope/base incomplete -> `REVIEW INCOMPLETE`, ask via native question tool.
6. **Handoff:**
   - Inspection mode: skip this handoff entirely — report findings, stop; no fix options or status command.
   - Stale context facts flagged -> ask wrt proposed diff lines; options `Update context.md (Recommended)`, `Leave unchanged`; approved -> edit (only exception), rejected -> untouched.
   - Complete review -> ask *"Review complete. Next step?"* with `Fix CRITICAL & HIGH issues`, `Fix all findings`, `Finish review` (or `Finish review (waive MEDIUM)` when no `CRITICAL`/`HIGH` and any `MEDIUM`; or `Finish review (waive HIGH)` when no `CRITICAL` and any `HIGH`).
     - Plan work also offers `Return plan to DRAFT and run ax-resolve` here and at every post-loop question.
   - Recommended: CRITICAL/HIGH -> first; else any MEDIUM -> second; else `Finish review`.
   - Fix start (plan): record pre-loop `**Status:**` + marker presence; reset and record `- Fix attempts: 0/3` in plan `## Verification`; run `node <axis_root>/.axis/axis.mjs set-status <reviewed plan path> IN_PROGRESS` (never add marker).
   - For an S brief: from READY_FOR_REVIEW, run `node <axis_root>/.axis/axis.mjs set-status <linked brief path> IN_PROGRESS` before fixes (no marker); reset **Fix attempts:** header line to 0/3; brief stays IN_PROGRESS through S fix rounds.
   - Apply fixes; re-run every verification command. All `set-status` calls below use `node <axis_root>/.axis/axis.mjs`.
   | Work Kind | Pre-Loop Status | Pass Outcome | Fail Outcome |
   | :--- | :--- | :--- | :--- |
   | Plan | `READY_FOR_REVIEW` | `set-status READY_FOR_REVIEW` -> re-run review from step 2 inline by the main agent (no subagent; devil's-advocate record mandatory), reusing stored `review_scope` without re-asking the scope question | leave IN_PROGRESS (marker present or absent; never restore READY_FOR_REVIEW), increment and record Fix attempts, report failure, no re-review for DONE decision |
   | S brief | `READY_FOR_REVIEW` | S brief verification passes -> run set-status <linked brief path> READY_FOR_REVIEW, then as Plan pass row | S brief verification fails -> brief stays IN_PROGRESS, increment and record Fix attempts in the **Fix attempts:** header line, report failure, no re-review for DONE decision |
   - Post-loop fail: increment and record `- Fix attempts: N/3` first (S brief: **Fix attempts:** header line).
     - N<3: ask "Fix verification failed. Next step?" — `Fix again (Recommended)`, `Return plan to DRAFT and run ax-resolve` (plan only), `Stop here`.
     - N=3: ask `Fix loop exhausted after 3 attempts.` — `Stop here (Recommended)`, `Try one more fix` (record reset 0/3, continue), `Return plan to DRAFT and run ax-resolve` (plan only).
     - Fix again / Try one more -> continue same session, original pre-loop retained (S brief: brief stays IN_PROGRESS).
   - Return plan to DRAFT (plan work, any round): `set-status <reviewed plan path> IN_PROGRESS`, `set-status <reviewed plan path> DRAFT --clear-marker`, load `ax-resolve`; code stays.
   - Stop here -> end turn (plan IN_PROGRESS; S brief IN_PROGRESS).
   | Choice | Gate | Action / Guard |
   | :--- | :--- | :--- |
   | `Finish review` or waived `Finish review` chosen + transitioned to `DONE` | Plan `READY_FOR_REVIEW` -> `DONE` or S brief `READY_FOR_REVIEW` -> `DONE` via the S PASSED branch or LOW-only Finish or waived Finish | If committable in-scope changes exist, ask *"Plan is DONE. Commit changes?"* with `Commit (Recommended)`, `Commit & Push`, `Do nothing`. Else do not ask; end. |
   | `Finish review` (incl. waived) without `DONE` transition | Findings remain or prior not `READY_FOR_REVIEW` | do not ask; end. |
   | `Commit` | Per repo with non-empty in-scope list (skip empty; never `git commit --` without paths) | `git -C <repo> add -- <in-scope paths>` then `git -C <repo> commit -m "<message>" -- <in-scope paths>`, message from plan title so pre-staged out-of-scope files stay out. |
   | `Commit & Push` | Commit above, then `branch --show-current` + `remote get-url origin` | No `origin`/detached -> skip push. Default-branch guard: `main`, `master`, or matches `origin/HEAD` -> ask `Keep local commit only (Recommended)`, `Push to <branch> anyway` (keep/unanswered -> skip push, keep commit, `push=skipped: default branch`). Else `git -C <repo> push origin <branch>`. |
   | `Do nothing` | Any | End without commit/push. |
   - In-scope paths per repo = Step 2 gate command union filtered to `<pathspec>` (File Map/reviewed paths; S brief: Implementation Steps).
   - Out-of-scope check before commit: dirty paths outside in-scope list -> ask once: `Leave them (Recommended)`, `Include out-of-scope files`; Include appends paths, Leave leaves + lists. Excluded DONE-prereq paths stay excluded even on `Include out-of-scope files`.
   - Archived artifacts (`<axis_root>` repo): if `git -C <repo> ls-files --error-unmatch -- <old-path>` exits 0, include `<old-path>` (`only when tracked`).
   - Include `<archive-path>` unless `git -C <repo> check-ignore -q -- <archive-path>` exits 0 (ignored -> ask once per commit run via native question tool before commit: `Include tracked deletions, skip archive destination (Recommended)`, `Exclude old paths from this commit`).
   - Report answer for `<old-path>`. Git fail -> keep `DONE`, report `commit=<short-sha|none> push=<ok|skipped|failed: reason>`.
   - Incomplete review -> ask: `Provide missing scope/base or correct and rerun failed Git checks (Recommended)`, `Inspect working tree without setting DONE (keep status incomplete)`, `Stop here`.
   - Working-tree inspection leaves status unchanged (never DONE); other options STOP.
