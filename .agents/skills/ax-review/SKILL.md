---
name: ax-review
description: Review changes against plan and brief. Use when asked to review, audit, or check changes. Do NOT use when plan is DRAFT (ax-resolve) or nothing else is READY_FOR_REVIEW (ax-code); a READY plan is inspection-only (ax-review).
---

# Skill: ax-review (Diff & Plan Audit)
- Stage precedence: active skill supersedes same-chat earlier-stage rules; its gates expire when the next skill loads. Safety stops of the active skill always apply.

## Locate AXIS
- Shared Locate: first need this chat -> read `../ax-init/shared.md` §Locate once; reuse in chain, never re-read; missing/unreadable -> mini-Locate below + warn `shared.md missing; using mini-Locate`; else §Locate absent -> mini-Locate below + warn `shared.md §Locate absent; using mini-Locate`.

### Mini-Locate
- Collect `.axis/context.md` matches cwd, ancestors to root, child repos; uniq; 0-> load `ax-init` (§Skill loading): host skill tool/equivalent else read installed `ax-init/SKILL.md` in project `.agents/skills/` then `~/.agents/skills/`
- 1 match -> `<axis_root>`. Multiple -> ask exact path, nearest `(Recommended)` (self, ancestors upward, children)
- In-chat reuse; cancel -> stop, modify no files
- Preferences: read `## Preferences` in `.axis/context.md`; stored applies unasked (announce); absent/unknown -> ask
- Read context+GLOSSARY; `## ADR Index`: match (uncertain:read), rebuild stale/missing, malformed->all
- In memory only here; only ax-init creates; grill/code append; no rewrite
- Brief/Plan links are filenames only in `<work_dir>` root
- `Work Dir:` preserve

## Objective
Review current changes against the selected plan and project constraints.

## Artifact Identity
- Run `node <axis_root>/.axis/axis.mjs discover --json <work_dir>` once; nonzero exit -> stop, report exact command and stderr, never fall back to human lines.
- Explicit path missing/outside `<work_dir>` -> stop, report path; never candidate-listing fallback (ADR-0006). Explicit filename matching no record -> stop, report name and `no matching entry`; `eligible:false` -> report `reason` verbatim, never offer.
- Review pool = `READY_FOR_REVIEW_PLAN`/`READY_FOR_REVIEW_S_BRIEF` `eligible:true`; present paths; one -> auto-select, announce `Auto-selected only candidate: <exact path>`; multiple -> ask (`None—provide an exact path (Recommended)`); cancel -> stop, modify no files.
- An explicit LOCKED S brief -> stop, route to `/ax-code` (record kind `LOCKED_S_BRIEF`).
- For an explicit selection: explicit READY_FOR_REVIEW S brief missing ## Implementation Steps -> stop, report exact path and missing section, route to `/ax-grill` (no status change); invalid selection -> stop, report exact path.
- Explicitly selected READY plan (`READY_PLAN`) -> inspection mode: audit diff and brief, no status change/DONE/archive/fix-loop; `READY_FOR_REVIEW` stays in pool.
- Non-reviewable explicit record -> route by kind/status to owning skill, stop.
- Zero reviewable records, other plan records exist -> blocked READY -> stop, report reason verbatim; else list exact paths with kinds and route by status (`READY`/`IN_PROGRESS` -> `/ax-code`, `DRAFT` -> `/ax-resolve`, `DONE` → `/ax-grill`).
- Zero reviewable records and zero plan records -> if dated brief records exist direct to `/ax-plan`, else `/ax-grill`.
- Linked brief read in full for step 4 AC audit (plan primary scope); never rename/delete artifacts.

## Hard Gates
- NEVER comment on formatting, whitespace, lintable style.
- NEVER modify code during review unless user explicitly chooses handoff fixes.
- ALWAYS DELEGATE step 3 inspection (when a subagent tool exists) to subagent; NEVER inspect inline or waive step 3.
- Exception: fix-loop re-reviews (Step 6, plan and S brief) run inline by the main agent.
- Subagent returns `file:line` findings + per-repo/source record (result; failed: command, exit, error).
- Subagent gets brief path; ## Test Waiver reason present -> missing-tests unreported
- Follow-up read/search/verify tasks (call-site, test coverage) -> subagent (when a subagent tool exists).
- Session reuse per ../ax-init/shared.md §Subagent sessions (missing/unreadable/§ absent -> rule unavailable; spawn fresh each time).
- No `PASSED`/`DONE` without that inspection record (subagent or inline); retry/fallback declined (`Stop here`) -> `REVIEW INCOMPLETE`.
  - Subagent error, timeout, incomplete record -> retry once; still failing/incomplete -> ask `Fall back to inline adversarial audit (Recommended)`, `Stop here`; inline fallback keeps devil's-advocate rules below mandatory.
- Host without a subagent tool -> inspect inline yourself; record mandatory; absent -> REVIEW INCOMPLETE.
  - Adversarial audit: `../ax-init/shared.md` §Adversarial audit once; reuse in chain, never re-read; missing/unreadable/§Adversarial audit absent -> fallback+warn `shared.md missing; using embedded audit core`.
  - Fallback: devil's-advocate section mandatory; counted lines file:line+outcome; >=2 challenges from >=2 categories; missing/short -> REVIEW INCOMPLETE.
- ALWAYS ask user questions per ../ax-init/shared.md §Skill loading.
- Once per chat before `axis.mjs`: `node <canonical> sync --diff <axis_root>/.axis/axis.mjs <canonical>` (`<canonical>` = first existing candidate per `../ax-init/shared.md` §Sync gate).
  Sync gate contract: `../ax-init/shared.md` §Sync gate (read once per chat, reuse in chain, never re-read); missing/unreadable/§Sync gate absent -> fallback+warn `shared.md missing; using embedded sync gate`.
- Fallback: ask -> Update axis.mjs (Recommended), Show diff, Keep existing (diff: Update axis.mjs (Recommended) / Keep existing);
  update sibling verbatim (Preference applied: axis-sync=update; error -> stop, report path/error); keep/unanswered local copy; remember only via always-wording (Preference saved: <key>=<value>).
- Script missing -> ../ax-init/shared.md §Sync gate.

## Workflow
1. **Load Inputs & Scope:** Apply `Locate AXIS` + `Artifact Identity`.
   - S scope: brief Implementation Steps files; none -> REVIEW INCOMPLETE. Repo missing/ambiguous -> ask scope.
2. **Choose and Verify Base Per Repository:**
   - Scope selection gate, per repo: `<pathspec>` = current plan File Map paths (S briefs: Implementation Steps paths) verbatim; no subtraction from it.
   - Prereq filter (plans only; S briefs: none): read transitive prereq File Maps via **Depends-On:** chain, checking **Status:** DONE, in `<work_dir>` root then `<work_dir>/archive/`;
     prereq-only paths = prereq File Map paths not in current File Map; missing/unreadable/non-DONE prereq -> no filter, normal warning, review continues.
   - Every collection and base-verification command in Steps 2-3 uses `-- <pathspec>`: git diff --cached --name-only, git diff --name-only, git ls-files --others --exclude-standard.
   | Condition | Action | Stored / Outcome |
   | :--- | :--- | :--- |
   | `Commit:` base recorded in plan | Skip scope prompt; review_scope = committed+working-tree (Commit base); stored `review-scope` never overrides this row | — |
   | Stored `review-scope` (except `Commit:` base row) | Apply unasked (`Preference applied: review-scope=<value>`), record as review_scope | — |
   | Dirty in-scope path at `ask` | `Full review (committed + working tree) (Recommended)`, `Full review and remember`, `Review working-tree changes only`, `Working-tree only and remember` (cap <4 -> drop remember). | Record review_scope; remember saves `review-scope=full|working-tree`, one-off writes nothing. |
   | Scope question canceled | Stop | -> stop, report REVIEW INCOMPLETE, never PASS. |
   | No dirty in-scope path | Skip scope prompt | Branch-base flow unchanged. |
   | review_scope = working-tree | skip all base verification below (show-ref, cat-file, merge-base, committed comparison) | Inspect step 3 sources; committed excluded (note in report); never REVIEW INCOMPLETE. |
   | review_scope = committed+working-tree (Branch/Unknown base; `Commit:` -> Commit row) | Branch-base flow (incl. ADR 0004) | Review `<merge-base>..HEAD` + working tree. |
   | Unborn HEAD (`git rev-parse --verify -q HEAD` nonzero) | Committed source empty; skip base verification regardless of base row; keep working-tree sources | PASSED reachable. |
   - General: run Git in affected repo (`git -C <repo>`); retain exit status/error; never pipe away status; branches fully qualified `refs/heads/<name>` or `refs/remotes/<remote>/<name>`; never infer target/invent history.
   - Failed required Git command -> repo incomplete (record repo/cmd/exit/error; never empty, continue others); optional only if labeled with expected result; no `PASSED` while incomplete.
   | Base Type | Required Checks | On Failure |
   | :--- | :--- | :--- |
   | Branch ≠ `Unknown—ask at review` | `git show-ref --verify --quiet <ref>` && `git cat-file -t <ref>` === `commit`; `git merge-base <ref> HEAD`; `git diff <merge-base> HEAD -- <pathspec>` | Reject tag/non-commit; ask exact ref. |
   | `Unknown—ask at review` | Derive, offer default branch recommended: `git symbolic-ref -q refs/remotes/origin/HEAD` -> prefer `refs/heads/<branch>`, else `refs/remotes/origin/<branch>`, else `refs/heads/main`; verify as `Branch:` above | Ask exact default branch ref only if chain fails. |
   | `Commit: <full-object-id>` | `git rev-parse --show-object-format` (`sha1`=40 / `sha256`=64 hex); `git cat-file -t <id>` === `commit`; `git diff <id> HEAD -- <pathspec>` | Reject abbreviations/malformed/non-commit; ask full commit ID. |
   | Root-commit exception (`git rev-parse --verify --quiet HEAD^` nonzero + user explicitly selects) | Runtime empty tree, never hardcoded (PS: `$null \| git hash-object -t tree --stdin`, cmd: `< NUL`, POSIX: `< /dev/null`); `cat-file -t` === `tree`; `git diff <empty-tree> HEAD -- <pathspec>` | Never use when parent exists. |
3. **Inspect Every Change Source Separately** per repo:
   - Committed (`git diff <base> HEAD -- <pathspec>`; unborn HEAD -> committed source empty, committed diff skipped), Staged (`git diff --cached -- <pathspec>`), Unstaged (`git diff -- <pathspec>`).
   - Untracked (`git ls-files --others --exclude-standard -- <pathspec>`; read each file; directory/unreadable -> repo incomplete; never stage).
   - Every command required (except unborn-HEAD committed diff); nonzero = failed check. No inspectable changes -> `REVIEW INCOMPLETE`.
4. **Audit 6 Dimensions:**
   - **Plan Fidelity:** Missing steps, wrong error codes, scope creep.
   - **Brief Acceptance Criteria:** audit every Acceptance Criterion; uncovered/failed AC -> HIGH finding (evidence=command+result in record -> covered).
   - **Correctness:** Logic bugs, races, null/boundary failures.
   - **Security & Perf:** Injection, auth/data leaks, N+1, wasted allocations.
   - **Tests & Naming:** Missing edge-case assertions (waived-Test-Waiver absence is not a finding); `GLOSSARY.md` violations.
   - **ADR & Constraints:** Violations of `context.md` or `docs/adr/`. Flag contradicted `context.md` facts as `LOW` `context.md drift`; never edit.
5. **Report:**
   - Output only actionable findings by severity: `CRITICAL` bugs/security/data loss; `HIGH` plan deviation/broken edge cases/missing unit tests (waived brief: missing-unit-tests HIGH suppressed); `MEDIUM` perf/maintainability/glossary; `LOW` cleanup.
   - Omit empty tiers; each finding: `- \`file:line\` — issue + 1-line fix`.
   - `PASSED: Ready to ship.` only when scope+bases complete, inspectable changes, no findings.
   - Complete on `PASSED`, LOW-only `Finish review`, or waived `Finish review (waive MEDIUM)` / `Finish review (waive HIGH)` (no CRITICAL; `CRITICAL` never DONE; waived listed in report, no plain `PASSED`) when prior `**Status:**` is `READY_FOR_REVIEW`:
     - Run `node <axis_root>/.axis/axis.mjs complete --dry-run <selected plan or S-brief path>`.
     - Then run `node <axis_root>/.axis/axis.mjs complete <selected plan or S-brief path>`.
   - Prior `DONE` -> unchanged; output `PASSED: status already DONE. Next step for new work: /ax-grill.`
   - Other status -> output `PASSED: DONE not set — prior status is not READY_FOR_REVIEW.`; route by status: READY/IN_PROGRESS -> `/ax-code`, DRAFT -> `/ax-resolve`, missing/unrecognized -> report exact status, direct to owning skill.
   - Never set `DONE` on incomplete review.
6. **Handoff:**
   - Inspection mode: skip this handoff entirely — report findings, stop; no fix options or status command.
   - Stale context facts flagged -> ask wrt diff lines: `Update context.md (Recommended)`, `Leave unchanged`; approved -> edit (only exception).
   - Ask *"Review complete. Next step?"* with `Fix CRITICAL & HIGH issues`, `Fix all findings`, `Finish review` (or `Finish review (waive MEDIUM)` when no `CRITICAL`/`HIGH` and `MEDIUM`; `Finish review (waive HIGH)` when no `CRITICAL` and any `HIGH`).
     - Plan also offers `Return plan to DRAFT and run ax-resolve` here.
   - Recommended: CRITICAL/HIGH -> first; MEDIUM -> second; else `Finish review`.
   - Fix start (plan): record pre-loop `**Status:**` + marker presence; reset and record `- Fix attempts: 0/3` in plan `## Verification`; `set-status <reviewed plan path> IN_PROGRESS` (no marker).
   - S brief from READY_FOR_REVIEW: `set-status <linked brief path> IN_PROGRESS` before fixes (no marker); reset **Fix attempts:** header 0/3; stays IN_PROGRESS through fix rounds.
   - Apply fixes, re-run verification. `set-status` below uses `node <axis_root>/.axis/axis.mjs`.
   | Work Kind | Pre-Loop Status | Pass Outcome | Fail Outcome |
   | :--- | :--- | :--- | :--- |
   | Plan | `READY_FOR_REVIEW` | `set-status READY_FOR_REVIEW` -> re-run review from step 2 inline by the main agent (no subagent; devil's-advocate record mandatory), reusing stored `review_scope` | leave IN_PROGRESS (marker present or absent; never restore READY_FOR_REVIEW), see post-loop increment once, report failure, no DONE re-review |
   | S brief | `READY_FOR_REVIEW` | pass -> `set-status <linked brief path> READY_FOR_REVIEW`, then as Plan pass row | S brief verification fails -> brief stays IN_PROGRESS, see post-loop increment once, report failure, no DONE re-review |
   - Post-loop fail: increment `- Fix attempts: N/3` first, once per failure (S: **Fix attempts:** header).
     - N<3: ask "Fix verification failed. Next step?" — `Fix again (Recommended)`, `Return plan to DRAFT and run ax-resolve` (plan), `Stop here`.
     - N=3: ask `Fix loop exhausted after 3 attempts.` — `Stop here (Recommended)`, `Try one more fix` (reset 0/3, continue), `Return plan to DRAFT and run ax-resolve` (plan).
     - Fix again / Try one more -> continue same session, pre-loop status retained (S: IN_PROGRESS).
   - Return plan to DRAFT: `set-status <reviewed plan path> IN_PROGRESS`, `set-status <reviewed plan path> DRAFT --clear-marker`, load `ax-resolve` per ../ax-init/shared.md §Skill loading; code stays.
   - Stop here -> end turn (plan/S brief IN_PROGRESS).
   | Choice | Gate | Action / Guard |
   | :--- | :--- | :--- |
   | `Finish review` (incl. waived) + `DONE` | Plan/S brief `READY_FOR_REVIEW` -> `DONE` via S PASSED, LOW-only or waived Finish | Committable in-scope changes: stored `commit` applies unasked (`Preference applied: commit=<value>`): `commit` -> commit, `commit-push` -> commit + push, `never` -> no commit, report `commit=none (preference)`. At `ask`: `Commit and remember (Recommended)`, `Commit & Push and remember`, `Do nothing and remember`, `Commit (once only)` (plain=once, remember=stored; cap <4 -> drop remember variants in order Commit&Push, Do nothing, Commit; plain `Commit (Recommended)`, `Commit & Push`, `Do nothing` remain). Else do not ask; end. |
   | `Finish review` (incl. waived) no `DONE` | Findings remain or prior not `READY_FOR_REVIEW` | do not ask; end. |
   | `Commit` | Non-empty in-scope list (skip empty; never `git commit --` without paths) | `git -C <repo> add -- <in-scope paths>` + `git -C <repo> commit -m "<message>" -- <in-scope paths>` (plan-title message; pre-staged out-of-scope stay out). |
   | `Commit & Push` / `Commit & Push and remember` | Commit above; `branch --show-current` + `remote get-url origin` | No `origin`/detached -> skip push. Default-branch guard: `main`, `master`, or matches `origin/HEAD` -> `push-default-branch=blocked` -> skip push, keep commit, `push=skipped: default branch preference`; `allowed` -> push unasked (`Preference applied: push-default-branch=allowed`); at `ask` -> `Keep local commit only (Recommended)`, `Push to <branch> anyway`, `Push anyway and remember`, `Keep local only and remember` (cap <4 -> drop remember variants first; keep/unanswered -> skip push, `push=skipped: default branch`). Else `git -C <repo> push origin <branch>`. |
   | `Do nothing` | Any | End without commit/push. |
   - In-scope paths per repo = Step 2 gate command union filtered to `<pathspec>` (File Map/reviewed paths; S brief: Implementation Steps).
   - Out-of-scope check: dirty paths outside in-scope -> ask once: `Leave them (Recommended)`, `Include out-of-scope files` (Include appends; Leave leaves + lists).
     Prereq-only paths: no ask, left uncommitted, report-listed as excluded DONE-prereq; Include (asked for other paths) appends them too.
   - Archived artifacts (`<axis_root>` repo): if `git -C <repo> ls-files --error-unmatch -- <old-path>` exits 0, include `<old-path>` (`only when tracked`).
   - Include `<archive-path>` unless `git -C <repo> check-ignore -q -- <archive-path>` exits 0 (ignored -> ask once per commit run via native question tool before commit: `Include tracked deletions, skip archive destination (Recommended)`, `Exclude old paths from this commit`).
   - Report `<old-path>`; Git fail -> keep `DONE`, report `commit=<short-sha|none> push=<ok|skipped|failed: reason>`.
   - Incomplete review -> ask: `Provide missing scope/base or correct and rerun failed Git checks (Recommended)`, `Inspect working tree without setting DONE`, `Stop here`.
   - Other options STOP.
